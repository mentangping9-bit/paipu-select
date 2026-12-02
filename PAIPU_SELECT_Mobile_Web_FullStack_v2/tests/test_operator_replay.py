from contextlib import contextmanager
from dataclasses import replace
import json
from pathlib import Path
from unittest.mock import Mock, patch

import server
from majsoul_client import GameError
from operator_config import ServiceMode
from paipu_vendor.mahjong_url_parser.urls import parse_replay_url
from regional_auth import YostarResponseError
from replay_admission import ReplayAdmission
from test_operator_controls import pool
from test_replay_store import storage
from test_security import endpoint, request, KEY, FRONTEND
from test_service_account import session, URL


PATH = '/api/operator/replay-test'
AUTH = {'X-Paipu-Operator-Key': KEY}
FIXTURE = json.loads(Path(__file__).with_name('fixture.json').read_text())


@contextmanager
def configured_case(storage, provider):
    db, make = storage
    store = make()
    accounts = pool(store.vault)
    for slot in (1, 3):
        account = accounts.registration_account(slot)
        assert account.enroll(replace(session(account.email), region=account.region))
    with patch.multiple(server, service_pool=accounts, service_mode=ServiceMode(store.vault, True),
                        OPERATOR_KEY=KEY, fetch_from_mahjongsoul=provider,
                        replay_admission=ReplayAdmission(durable=store)):
        yield db, store, accounts


def test_operator_test_is_private_uncached_and_keeps_public_maintenance(endpoint, storage):
    provider = Mock(return_value=FIXTURE)
    with configured_case(storage, provider) as (db, store, accounts):
        url = server.extract_share_url(URL)
        store.put(('international', parse_replay_url(url).replay_id), {'log': [['cached marker']]})
        cached_before = dict(db.cache)
        for headers, expected in (({}, 403), ({'X-Paipu-Operator-Key': 'wrong'}, 403),
                ({**AUTH, 'Origin':FRONTEND,'Sec-Fetch-Site':'cross-site'}, 400)):
            assert request(endpoint, PATH, {'url':URL}, headers)[0] == expected
        status, headers, _ = request(endpoint, PATH, method='OPTIONS', headers={
            'Origin':FRONTEND, 'Access-Control-Request-Method':'POST'})
        assert status == 403 and 'Access-Control-Allow-Origin' not in headers
        with server.operator_replay_lock:
            assert request(endpoint, PATH, {'url':URL}, AUTH)[0] == 409
        assert request(endpoint, PATH, {'url':'https://example.com/?paipu=example'}, AUTH)[0] == 400
        assert request(endpoint, '/api/convert', {'url':URL})[0] == 503
        provider.assert_not_called()
        status, headers, raw = request(endpoint, PATH, {'url':'작혼 패보: '+URL}, AUTH)
        data = json.loads(raw)
        assert status == 200 and data['ok'] and data['rounds'] == len(FIXTURE['log'])
        assert data['replay'] == FIXTURE and data['account_slot'] == 1
        assert headers['Cache-Control'] == 'no-store, private'
        assert 'private-token' not in str(data) and 'first@example.com' not in str(data)
        provider.assert_called_once()
        assert provider.call_args.args[0] == url
        assert db.cache == cached_before and not server.replay_admission.cache
        assert json.loads(request(endpoint, '/api/service/status')[2])['maintenance'] is True
        assert b'id="operatorReplayPanel"' in request(endpoint, '/?setup=1')[2]
        assert b'id="operatorReplayPanel"' not in request(endpoint, '/')[2]
        assert request(endpoint, PATH, {'url':URL}, AUTH)[0] == 429
        provider.assert_called_once()  # The private test also consumes the shared quota.
        assert accounts.operator_status()['usage_summary']['total']['attempts'] == 1


def test_reports_sdk_403_and_never_tries_a_second_account(endpoint, storage):
    provider = Mock(side_effect=YostarResponseError('sdk_refresh','http_status',http_status=403,
                                                  message='test-secret-provider-body'))
    with configured_case(storage, provider):
        status, _, raw = request(endpoint, PATH, {'url':URL}, AUTH)
        data = json.loads(raw)
        assert status == 502 and data['stage'] == 'sdk_refresh'
        assert data['upstream_status'] == 403 and data['account_slot'] == 1 and not data['ok']
        assert 'test-secret-provider-body' not in str(data)
        provider.assert_called_once()


def test_test_respects_service_pause_and_preserves_a_real_540_hold(endpoint, storage):
    provider = Mock(side_effect=GameError('fetch_record', 540))
    with configured_case(storage, provider) as (db, store, accounts):
        with store.vault.locked():
            data = store.vault.load()
            data['usage'] = {'version':1, 'accounts':{}, 'admission':{'circuit_until':db.now+123}}
            store.vault.save(data)
        status, headers, raw = request(endpoint, PATH, {'url':URL}, AUTH)
        result = json.loads(raw)
        assert status == 503 and result['code'] == 'SERVER_CONGESTED' and result['account_slot'] is None
        assert int(headers['Retry-After']) == 123
        provider.assert_not_called()
        db.now+=124
        status, headers, raw = request(endpoint, PATH, {'url':URL}, AUTH)
        result = json.loads(raw)
        assert status == 429 and result['server_code'] == 540 and result['account_slot'] == 1
        assert int(headers['Retry-After']) >= 60
        assert accounts.registration_account(1).rate_limit_until >= accounts.clock()+17900
        provider.assert_called_once()
