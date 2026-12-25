"""Durable counter semantics using the real encryption/locking code and a fake DB."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json

from cryptography.fernet import Fernet
import pytest

import account_usage
import server
from majsoul_client import GameError
from service_account import AccountPool, ServiceAccount, SlotVault
from test_postgres_vault import database, vault
from test_service_account import session


def owners(key):
    return [ServiceAccount(f'account{i}@example.com','kr',server.Session,
                           SlotVault(vault(key),i,'kr')) for i in range(1,10)]


def enrolled():
    key = Fernet.generate_key().decode()
    accounts = owners(key)
    for a in accounts:
        a.enroll(session(a.email))
    return key, accounts


def test_counts_survive_restart_token_refresh_and_failed_account_retry(database):
    key, accounts = enrolled()
    pool = AccountPool(accounts, clock=lambda: 1792710000)
    tried = set()
    with pytest.raises(GameError):
        pool.fetch('replay', lambda *args: (_ for _ in ()).throw(GameError('fetch_record',540)), tried=tried)
    pool.fetch('replay', lambda *args: 'ok', tried=tried)
    # Primary enrollment and a region switch must preserve the shared usage.
    accounts[0].enroll(session(accounts[0].email))
    jp = ServiceAccount(accounts[0].email,'jp',server.Session,SlotVault(vault(key),1,'jp'))
    s = session(jp.email); s.region='jp'; jp.enroll(s)
    accounts[0].enroll(session(accounts[0].email))
    reboot = AccountPool(owners(key), clock=lambda:1792710001)
    status = reboot.operator_status()
    assert status['usage_persistent'] and status['usage_timezone']=='Asia/Seoul'
    assert status['usage_started_at']==1792710000
    assert status['accounts'][0]['usage']['total']=={'attempts':1,'successes':0,'failures':0,'limited':1}
    assert status['usage_summary']['today']=={'attempts':2,'successes':1,'failures':0,'limited':1}
    assert status['daily_usage']['days'][-1]['limited']==1
    assert status['accounts'][0]['usage']['last_error_code']==540
    assert status['accounts'][1]['usage']['total']=={'attempts':1,'successes':1,'failures':0}
    assert status['accounts'][2]['usage']['total']=={'attempts':0,'successes':0,'failures':0}
    assert all(a['usage']['unfinished']==0 for a in status['accounts'])
    assert 'private-token' not in json.dumps(status) and 'private-uid' not in json.dumps(status)
    assert not any('usage' in a for a in reboot.flags()['shared_accounts'])
    assert len(database.ciphertext)<16384


def test_sdk_failures_keep_each_stage_separate_after_restart_without_counting_mail(database):
    import sdk_diagnostics
    from regional_auth import YostarResponseError
    key, accounts = enrolled()
    pool = AccountPool(accounts,clock=lambda:1792710000)
    def denied(*_):
        raise YostarResponseError('sdk_refresh','http_status',http_status=403,message='private')
    with pytest.raises(YostarResponseError) as incident:
        pool.fetch('replay',denied)
    assert not getattr(incident.value,'can_retry',False)
    mail = YostarResponseError('send_code','http_status',http_status=503)
    pool.note_enrollment_failure(3,sdk_diagnostics.failure(mail))
    accounts[0].enroll(session(accounts[0].email))
    restored = AccountPool(owners(key),clock=lambda:1792710001)
    report = restored.operator_status()
    assert {(i['stage'],i['slot'],i['upstream_status']) for i in report['sdk_failures']} == {('sdk_refresh',1,403),('send_code',3,503)}
    assert sum(a['usage']['total']['attempts'] for a in report['accounts']) == 1
    assert 'sdk_failures' not in restored.flags()


def test_kst_day_rollover_including_in_flight_attempt(database):
    key, accounts = enrolled()
    before = datetime(2026,10,23,23,59,59,tzinfo=account_usage.KST).timestamp()
    now=[before]
    pool=AccountPool(accounts,clock=lambda:now[0])
    def crossing_midnight(*args):
        now[0]+=2
        return 'ok'
    pool.fetch('replay',crossing_midnight)
    status=AccountPool(owners(key),clock=lambda:now[0]).operator_status()
    assert status['usage_day']=='2026-10-24'
    assert status['accounts'][0]['usage']['today']=={'attempts':0,'successes':1,'failures':0}
    assert status['accounts'][0]['usage']['total']=={'attempts':1,'successes':1,'failures':0}
    tomorrow=AccountPool(owners(key),clock=lambda:now[0]+86400).operator_status()
    assert tomorrow['accounts'][0]['usage']['today']=={'attempts':0,'successes':0,'failures':0}
    assert tomorrow['accounts'][0]['usage']['total']['attempts']==1


def test_overlapping_deployments_do_not_lose_increments(database):
    key, accounts = enrolled()
    first=AccountPool(accounts)
    second=AccountPool(owners(key))
    def retrieve(i):
        return [first,second][i%2].fetch('replay',lambda *args:'ok')
    with ThreadPoolExecutor(max_workers=2) as executor:
        assert list(executor.map(retrieve,range(36)))==['ok']*36
    stats=AccountPool(owners(key)).operator_status()['accounts']
    assert all(a['usage']['total']=={'attempts':4,'successes':4,'failures':0} for a in stats)


def test_interrupted_attempt_is_not_reported_as_success_or_failure(database):
    key, accounts=enrolled()
    root=accounts[0].vault.vault
    with root.locked():
        saved=root.load()
        account_usage.record(saved,1,'attempt',1792710000)
        root.save(saved)
    usage=AccountPool(owners(key)).operator_status()['accounts'][0]['usage']
    assert usage['unfinished']==1
    assert usage['total']=={'attempts':1,'successes':0,'failures':0}


def test_no_authentication_or_status_polling_counted_and_bounded_payload(database):
    key, accounts=enrolled()
    pool=AccountPool(accounts)
    assert pool.operator_status()['usage_started_at'] is None
    for _ in range(3):
        pool.operator_status();pool.flags()
    saved=accounts[0].vault.vault.load()
    for day in range(1000):
        for slot in range(1,10):
            now=1792710000+day*86400
            account_usage.record(saved,slot,'attempt',now)
            account_usage.record(saved,slot,'failure',now,540)
    root=accounts[0].vault.vault
    root.save(saved)
    assert len(database.ciphertext)<16384
    assert len(saved['usage']['accounts'])==9
    assert saved['usage']['accounts']['9']['total']==[1000,0,1000]
    assert 'private-token' not in database.ciphertext


def test_daily_migration_preserves_today_without_inventing_old_days():
    now=datetime(2026,10,26,2,5,tzinfo=account_usage.KST).timestamp()
    saved={'version':1,'usage':{'version':1,'started_at':now-3*86400,'accounts':{
        '1':{'total':[13,7,6],'day':'2026-10-26','today':[1,1,0]},
        '2':{'total':[15,13,2],'day':'2026-10-25','today':[3,3,0]},
        '3':{'total':[17,17,0],'day':'2026-10-26','today':[2,2,0]},
    }}}
    original=json.loads(json.dumps(saved['usage']['accounts']))
    assert account_usage.ensure_daily(saved,now)
    assert not account_usage.ensure_daily(saved,now)
    result=account_usage.daily_snapshot(saved,now)
    assert result['started_day']=='2026-10-26' and len(result['days'])==30
    assert result['days'][-1]==dict(day='2026-10-26',known=True,attempts=3,successes=3,failures=0)
    assert all(not d['known'] and d['attempts'] is None for d in result['days'][:-1])
    account_usage.record(saved,1,'attempt',now)
    assert account_usage.daily_snapshot(saved,now)['days'][-1]['attempts']==4
    assert original['2']==saved['usage']['accounts']['2']


def test_daily_cross_midnight_idle_days_retention_and_no_double_count():
    start=datetime(2026,10,26,23,59,59,tzinfo=account_usage.KST).timestamp()
    saved={}
    account_usage.record(saved,1,'attempt',start)
    account_usage.record(saved,1,'success',start+2)
    rows=account_usage.daily_snapshot(saved,start+2)['days']
    assert rows[-2]['attempts']==1 and rows[-2]['successes']==0
    assert rows[-1]['attempts']==0 and rows[-1]['successes']==1
    idle=account_usage.daily_snapshot(saved,start+3*86400)['days'][-1]
    assert idle['known'] and idle['attempts']==idle['successes']==idle['failures']==0
    for day in range(100):
        account_usage.record(saved,1,'attempt',start+day*86400)
    assert len(saved['usage']['daily']['days'])<=30
    assert account_usage.daily_snapshot(saved,start+99*86400)['days'][-1]['attempts']==1
    assert saved['usage']['accounts']['1']['total']==[101,1,0]


def test_daily_history_persists_restart_enrollment_and_status_has_no_provider_work(database):
    key,accounts=enrolled()
    now=datetime(2026,10,26,1,tzinfo=account_usage.KST).timestamp()
    pool=AccountPool(accounts,clock=lambda:now)
    # First authenticated status seeds history only once and does not count a query.
    status=pool.operator_status()
    before=database.ciphertext
    assert status['usage_started_at'] is None
    assert pool.operator_status()['daily_usage']==status['daily_usage']
    assert database.ciphertext==before
    pool.fetch('replay',lambda *_:'ok')
    accounts[0].enroll(session(accounts[0].email))
    restored=AccountPool(owners(key),clock=lambda:now+86400).operator_status()
    assert restored['daily_usage']['days'][-2]['attempts']==1
    assert restored['daily_usage']['days'][-2]['successes']==1
    assert restored['daily_usage']['days'][-1]['attempts']==0
    assert not any('daily_usage' in a for a in pool.flags()['shared_accounts'])
