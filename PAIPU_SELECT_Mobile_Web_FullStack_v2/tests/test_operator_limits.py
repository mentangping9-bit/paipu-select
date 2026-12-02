from concurrent.futures import ThreadPoolExecutor
import json
import time
from unittest.mock import Mock, patch

import pytest

import replay_policy
import server
from operator_config import ServiceMode
from postgres_vault import REPLAY_CONTROLS_KEY
from replay_admission import ReplayAdmission, ReplayLimited, ReplayQueue
from test_circuit_protection import seed
from test_operator_controls import pool
from test_replay_store import storage
from test_security import endpoint, request, FRONTEND, KEY
from test_service_account import URL


PATH = '/api/operator/replay-limits'
AUTH = {'X-Paipu-Operator-Key': KEY}


def test_manual_pause_leaves_cache_available_and_expires_across_instances(storage):
    db, make = storage
    store = make()
    store.put('cached', {'log': [[1]]})
    assert store.edit_controls('pause', 456)['manual_retry_after'] == 456
    db.now += 100
    assert make().public_status() == {'paused':True, 'retry_after':356, 'pause_reason':'operator'}
    replay = ReplayAdmission(durable=make())
    provider = Mock(return_value={'log': [[2]]})
    assert replay.run('cached','one',provider)[1] == 'DURABLE_HIT'
    with pytest.raises(ReplayLimited) as caught:
        replay.run('new','two',provider)
    assert caught.value.code == 'OPERATOR_REPLAY_PAUSED' and caught.value.retry_after == 356
    provider.assert_not_called()
    db.now += 357
    assert make().public_status() == {'paused':False,'retry_after':0}
    assert replay.run('new','two',provider)[0] == {'log': [[2]]}
    provider.assert_called_once()


def test_resume_does_not_clear_provider_rest_or_account_holds(storage):
    db, make, _ = seed(storage,17)
    assert make().policy()['paused'] is True
    make().outcome()  # Record the provider's ordinary short pause as well.
    make().edit_controls('pause', 180)
    before = make().vault.load()
    status = make().edit_controls('resume')
    after = make().vault.load()
    assert status['manual_retry_after'] == 0 and status['provider_retry_after'] == 18000
    assert {k:v for k,v in after.items() if k != REPLAY_CONTROLS_KEY} == {
        k:v for k,v in before.items() if k != REPLAY_CONTROLS_KEY}
    assert replay_policy.locked_accounts(after, db.now) == 17
    with pytest.raises(ReplayLimited) as caught:
        make().claim()
    assert caught.value.code == 'SERVER_CONGESTED'


def test_interval_extension_reset_and_floor_share_the_existing_budget(storage):
    db, make = storage
    make().edit_controls('interval', 90)
    make().claim()
    db.now += 19
    with pytest.raises(ReplayLimited) as caught:
        make().claim()
    assert caught.value.code == 'SERVICE_RATE_LIMITED'
    db.now += 1
    with pytest.raises(ReplayLimited) as caught:
        make().claim()
    assert caught.value.code == 'OPERATOR_REPLAY_INTERVAL' and caught.value.retry_after == 70
    with pytest.raises(ValueError):
        make().edit_controls('interval', 19)
    assert make().edit_controls('interval', 20)['interval_seconds'] == 20
    make().claim()
    assert len(make().vault.load()['usage']['admission']['marks']) == 2


def test_operator_changes_do_not_wait_for_provider_lock_or_get_overwritten(storage):
    _, make = storage
    vault = make().vault
    vault.save({'version': 1, 'key':'before'})
    with vault.locked():
        older = vault.load()
        with ThreadPoolExecutor(max_workers=1) as worker:
            assert worker.submit(make().edit_controls, 'pause', 600).result(timeout=1)['manual_retry_after'] == 600
        vault.save({**older, 'key':'after'})
    assert make().public_status()['retry_after'] == 600 and make().vault.load()['key'] == 'after'


def test_operator_http_limits_are_private_and_resume_updates_public_status(endpoint, storage):
    _, make = storage
    vault = make().vault
    admission = ReplayAdmission(durable=make())
    queue = ReplayQueue(admission, server.public_fetch_error)
    quiet = Mock(side_effect=AssertionError('Unexpected provider request'))
    with patch.multiple(server, service_pool=pool(vault,paused=False), service_mode=ServiceMode(vault,False),
                        OPERATOR_KEY=KEY, replay_admission=admission, replay_queue=queue,
                        fetch_from_mahjongsoul=quiet, public_service_status=server.PublicServiceStatus()):
        def post(path, value, headers=AUTH):
            s, _, raw = request(endpoint, path, value, headers)
            return s, json.loads(raw)
        assert b'id="operatorLimitPanel"' in request(endpoint, '/?setup=1')[2]
        for value in ({'action':'pause','seconds':True}, {'action':'pause','seconds':18001},
                      {'action':'interval','seconds':601}, {'action':'interval','seconds':0},
                      {'action':'resume_provider'}):
            assert post(PATH, value)[0] == 400
        assert post(PATH, {'action':'resume'}, {})[0] == 403
        assert post(PATH, {'action':'resume'}, {**AUTH,'Origin':FRONTEND,'Sec-Fetch-Site':'cross-site'})[0] == 400
        assert json.loads(request(endpoint,'/api/service/status')[2])['paused'] is False
        assert post(PATH, {'action':'pause','seconds':300})[1]['operator_limits']['manual_retry_after'] == 300
        assert json.loads(request(endpoint,'/api/service/status')[2]) == {
            'paused':True, 'retry_after':300, 'pause_reason':'operator'}
        assert post('/api/operator/replay-test', {'url':URL})[1]['code'] == 'OPERATOR_REPLAY_PAUSED'
        assert post('/api/convert', {'url':URL}, {})[1]['code'] == 'OPERATOR_REPLAY_PAUSED'
        assert post(PATH, {'action':'resume'})[1]['operator_limits']['manual_retry_after'] == 0
        assert json.loads(request(endpoint,'/api/service/status')[2])['paused'] is False
        quiet.assert_not_called()


def test_queue_recalculates_only_operator_wait_when_interval_changes(storage):
    db, make = storage
    store = make()
    store.edit_controls('interval', 90)
    store.claim()
    db.now += 30
    clock = Mock(return_value=100.0)
    admission = ReplayAdmission(durable=make(), clock=clock)
    queue = ReplayQueue(admission, server.public_fetch_error, spacing=0)
    provider = Mock(return_value={'log': [[1]]})
    status, result, _ = queue.submit('new','one',provider)
    assert status == 202
    deadline = time.monotonic()+2
    while queue.operator_interval_until == 0 and time.monotonic() < deadline:
        time.sleep(.01)
    assert queue.operator_interval_until > admission.clock()
    provider.assert_not_called()
    with queue.condition:
        queue.provider_pause_until = queue.pause_until = admission.clock()+300
    store.edit_controls('interval', 20)
    queue.reset_operator_interval()
    assert queue.operator_interval_until == 0 and queue.pause_until == queue.provider_pause_until
    assert queue.status(result['job'],'one')[0] == 202
    provider.assert_not_called()
    clock.return_value += 300
    db.now += 300
    with queue.condition:
        queue.condition.notify_all()
    deadline = time.monotonic()+2
    while status == 202 and time.monotonic() < deadline:
        status, body = queue.status(result['job'],'one')
        time.sleep(.01)
    assert status == 200 and body == {'log': [[1]]}
    provider.assert_called_once()
