import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

from cryptography.fernet import Fernet
import pytest

import regional_auth
import replay_policy
import server
from operator_config import AccountChanged, AccountRegistry, MaintenanceMode, ServiceMode
from paipu_vendor.mahjong_url_parser.sources.yostar import YostarSession
from postgres_vault import MAINTENANCE_KEY
from replay_admission import ReplayAdmission, ReplayLimited, ReplayQueue
from service_account import AccountPool
from test_postgres_vault import database, vault
from test_replay_store import storage
from test_security import endpoint, request, KEY, FRONTEND
from test_operator_enrollment import sender
from test_service_account import session, URL


def pool(store, *, paused=True, cap=20):
    registry = AccountRegistry(store, {1: ('first@example.com', 'jp'),
        3: ('third@example.com', 'en')}, server.Session, cap)
    return AccountPool(registry.accounts(None), registry=registry, load_control=True,
                       maintenance_default=paused)


def test_mode_write_does_not_wait_for_auth_and_survives_a_stale_token_write(database):
    key = Fernet.generate_key().decode()
    first, second = vault(key), vault(key)
    first.save({'version': 1, 'token': 'previous'})
    with first.locked():
        old = first.load()
        with ThreadPoolExecutor(max_workers=1) as worker:
            worker.submit(second.set_maintenance, False).result(timeout=1)
        first.save(dict(old, token='rotated-before-advisory-unlock'))
    assert second.load() == {'version': 1, 'token': 'rotated-before-advisory-unlock', MAINTENANCE_KEY: False}


def test_operator_http_switch_updates_home_queue_and_persists(endpoint, storage):
    db, make = storage
    first = make().vault
    first.save({'version': 1})
    accounts = pool(first)
    provider = Mock(side_effect=AssertionError('mode changes may not call Yostar'))
    clock = Mock(return_value=100)
    mode = ServiceMode(first, True, clock=clock)
    admission = ReplayAdmission(durable=make())
    queue = ReplayQueue(admission, server.public_fetch_error)
    with patch.multiple(server, service_pool=accounts, service_mode=mode, OPERATOR_KEY=KEY,
                        fetch_from_mahjongsoul=provider, replay_queue=queue, replay_admission=admission,
                        public_service_status=server.PublicServiceStatus()):
        auth = {'X-Paipu-Operator-Key': KEY}
        status, _headers, _page = request(endpoint, '/api/operator/mode', {'maintenance': False})
        assert status == 403
        assert request(endpoint, '/api/operator/mode', {'maintenance': 'false'}, auth)[0] == 400
        assert request(endpoint, '/api/operator/mode', {'maintenance': False}, {
            **auth, 'Origin': FRONTEND, 'Sec-Fetch-Site': 'cross-site'})[0] == 400
        assert b'maintenance-mascot' in request(endpoint, '/')[2]
        assert request(endpoint, '/api/convert', {'url': URL})[0] == 503
        status, _, raw = request(endpoint, '/api/operator/mode', {'maintenance': False}, auth)
        assert status == 200 and json.loads(raw) == {'ok': True, 'maintenance': False}
        assert b'id="convertUrlBtn"' in request(endpoint, '/')[2]
        assert not json.loads(request(endpoint, '/api/health')[2])['maintenance']
        with patch.object(server, 'service_mode', ServiceMode(make().vault, True)):
            before = len(db.connections)
            request(endpoint, '/api/health')
            assert len(db.connections) == before
            assert not json.loads(request(endpoint, '/api/service/status')[2]).get('maintenance', False)
            assert request(endpoint, '/api/operator/mode', {'maintenance': True}, auth)[0] == 200
            assert json.loads(request(endpoint, '/api/service/status')[2]) == {
                'maintenance': True, 'paused': True, 'retry_after': 0}
        with pytest.raises(MaintenanceMode):
            accounts.fetch(URL, provider)
        clock.return_value += 3
        assert json.loads(request(endpoint, '/api/convert', {'url': URL})[2])['code'] == 'SERVICE_MAINTENANCE'
        assert b'id="operatorModeBtn"' in request(endpoint, '/?setup=1')[2]
        provider.assert_not_called()
        db.fail = True
        with patch.object(server, 'service_mode', ServiceMode(make().vault, False)):
            assert json.loads(request(endpoint, '/api/service/status')[2])['maintenance']
            assert request(endpoint, '/api/operator/mode', {'maintenance': False}, auth)[0] == 503


def test_registry_reuses_an_empty_slot_without_renumbering_or_restoring_deleted_tokens(database):
    store = vault()
    current = pool(store, paused=False)
    first = current.registration_account(1)
    previous = replace(session(first.email), region='jp')
    assert first.enroll(previous)
    third = current.registration_account(3)
    assert third.enroll(replace(session(third.email), region='en'))
    revision = first.vault.spec.revision
    current.fetch(URL, lambda text, token, owner: {'log': []}, preferred_slot=1)
    current.edit_registry('delete', slot=1, revision=revision)
    with pytest.raises(AccountChanged):
        first.save(previous)
    with pytest.raises(ValueError, match='보호 시간'):
        current.edit_registry('add', email=first.email, region='jp')
    with pytest.raises(ValueError, match='이미 등록'):
        current.edit_registry('add', email=third.email.upper(), region='kr')
    assert current.edit_registry('add', email=' new@example.com ', region='kr') == 1
    assert current.registration_account(1).ready_session() is None
    with pytest.raises(AccountChanged):
        current.edit_registry('delete', slot=1, revision=revision)
    other = pool(store, paused=False)
    status = other.operator_status()
    assert [(a['slot'], a['email'], a['authenticated']) for a in status['accounts']] == [
        (1, 'new@example.com', False), (3, 'third@example.com', True)]
    assert status['usage_summary']['total']['attempts'] == 1
    assert status['accounts'][0]['usage']['total']['attempts'] == 0
    assert status['daily_usage']['days'][-1]['attempts'] == 1
    assert first.email not in json.dumps(store.load())


def test_removing_a_limited_account_cannot_clear_its_540_hold(database):
    store = vault()
    current = pool(store)
    a = current.registration_account(1)
    assert a.enroll(replace(session(a.email), region='jp'))
    a.rate_limit_count = 1
    a.rate_limit_until = time.time() + 18000
    a.save(a.session)
    current.edit_registry('delete', slot=1, revision=a.vault.spec.revision)
    assert replay_policy.locked_accounts(store.load(), time.time()) == 1
    assert current.edit_registry('add', email='new@example.com', region='jp') == 1
    replacement = current.registration_account(1)
    assert replacement.enroll(replace(session(replacement.email), region='jp'))
    assert pool(store).registration_account(1).cooldown_until == a.rate_limit_until


def test_managed_enrollment_does_not_send_or_verify_for_a_reused_slot(endpoint, storage):
    _, make = storage
    store = make().vault
    current = pool(store)
    sdk = Mock(device_id='test-device', send_email_code=AsyncMock(), exchange_email_code=AsyncMock(
        return_value=YostarSession('test-uid', 'test-token', 'test-device')))
    post = sender(endpoint)
    with patch.multiple(server, service_pool=current, service_mode=ServiceMode(store, True),
                        OPERATOR_KEY=KEY), patch.object(regional_auth, 'regional_client', return_value=sdk):
        assert post('/api/operator/accounts/add', {'email':'nope', 'region':'jp'})[0] == 400
        assert post('/api/operator/accounts/add', {'email':'new@example.com', 'region':'jp'}, key='wrong')[0] == 403
        status, result = post('/api/operator/accounts/add', {'email':'new@example.com', 'region':'jp'})
        assert status == 200 and result['slot'] == 2
        sdk.send_email_code.assert_not_awaited()
        public = request(endpoint, '/api/auth/status')[2]
        assert b'new@example.com' not in public and json.loads(public)['shared_accounts'] == []
        old = current.registration_account(2)
        proof = {'account_slot': 2, 'revision': old.vault.spec.revision}
        assert post('/api/auth/send-code', {'service_account': True, **proof})[0] == 200
        sdk.send_email_code.assert_awaited_once_with('new@example.com')
        assert post('/api/operator/accounts/delete', {'slot':2, 'revision':proof['revision']})[0] == 200
        assert post('/api/operator/accounts/add', {'email':'new@example.com', 'region':'jp'})[0] == 200
        assert post('/api/auth/verify', {'code':'123456', **proof})[0] == 409
        sdk.exchange_email_code.assert_not_awaited()
        assert current.registration_account(2).ready_session() is None
        proof['revision'] = current.registration_account(2).vault.spec.revision
        assert post('/api/auth/send-code', {'service_account': True, **proof})[0] == 200
        assert post('/api/auth/verify', {'code':'123456', **proof})[0] == 200
        assert pool(store).registration_account(2).ready_session().token == 'test-token'
        assert [a['slot'] for a in current.operator_status()['accounts']] == [1, 2, 3]


def test_cancelling_queue_drops_waiting_items_and_does_not_retry_inflight():
    queue = ReplayQueue(ReplayAdmission(), server.public_fetch_error)
    started, done = threading.Event(), threading.Event()

    def active():
        started.set()
        assert done.wait(2)
        raise ReplayLimited('SERVICE_RATE_LIMITED', 1)

    waiting = Mock()
    _, first, _ = queue.submit('one', 'first', active)
    assert started.wait(1)
    _, second, _ = queue.submit('two', 'second', waiting)
    worker = queue.thread
    queue.cancel_pending(503, server.MAINTENANCE_ERROR)
    done.set()
    worker.join(2)
    assert not worker.is_alive()
    assert queue.status(first['job'], 'first') == (503, server.MAINTENANCE_ERROR)
    assert queue.status(second['job'], 'second') == (503, server.MAINTENANCE_ERROR)
    waiting.assert_not_called()
