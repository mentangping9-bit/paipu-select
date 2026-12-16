"""No external network. Exercise real routing, vault and admission boundaries."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import threading
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import aiohttp
from cryptography.fernet import Fernet
import pytest

import majsoul_client
import regional_auth as auth
import sdk_diagnostics
import server
import verify_direct
from replay_admission import ReplayAdmission
from replay_provider import direct_replay, provider_name
from service_account import ServiceAccount, SessionVault


@pytest.mark.asyncio
@pytest.mark.parametrize('region', ['jp', 'kr', 'en'])
@pytest.mark.parametrize('status', [403, 429, 503, 'connect', 'timeout'])
async def test_backup_policy(region, status):
    base = auth.REGIONS[region][-1]
    calls = []

    @asynccontextmanager
    async def post(url, **kwargs):
        calls.append(url)
        assert kwargs['allow_redirects'] is False
        if len(calls) == 1 and status == 'connect':
            raise aiohttp.ClientConnectorError(None, OSError())
        if len(calls) == 1 and status == 'timeout':
            raise TimeoutError()
        async def chunks(_):
            yield b'{"Code":200}'
        yield SimpleNamespace(status=status if len(calls) == 1 else 200,
                              content_type='application/json', content=SimpleNamespace(iter_chunked=chunks))

    http = SimpleNamespace(post=post)
    async def send(endpoint):
        return await auth.sdk_request(http, base, endpoint, b'{}', {}, 'sdk_refresh')

    if status in (403, 429):
        with pytest.raises(auth.YostarResponseError) as err:
            await send('common/config')
        assert sdk_diagnostics.failure(err.value)['response_format'] == 'json'
        assert calls == [base + '/common/config']
    else:
        assert (await send('common/config'))[1] == 200
        assert calls == [base + '/common/config', auth.SDK_BACKUPS[base] + '/common/config']
    if status != 'connect':
        for endpoint in auth.SDK_STAGES.keys() - {'common/config'}:
            calls.clear()
            with pytest.raises(TimeoutError if status == 'timeout' else auth.YostarResponseError):
                await send(endpoint)
            assert calls == [base + '/' + endpoint]


@pytest.mark.asyncio
@pytest.mark.parametrize('uid, expected', [
    (None, 'local@example.org'),
    ('', 'local@example.org'),
    (0, 'local@example.org'),
    (123, '123'),
    ('123', '123'),
])
async def test_uid_from_exchange(uid, expected):
    sdk = auth.regional_client('jp')
    sdk._post = AsyncMock(side_effect=[
        {'Data': {'UID': uid, 'Token': 'sample'}},
        {'Data': {'UserInfo': {'ID': 10, 'Token': 'sample'}}}])
    await sdk.exchange_email_code('  local@example.org  ', '000000')
    assert sdk._post.call_args.args[1]['OpenID'] == expected


def test_direct_coalesces_without_report_provider():
    with pytest.raises(ValueError):
        provider_name('unknown')
    started, release = threading.Event(), threading.Event()
    def fetch(url, fn):
        started.set()
        assert release.wait(4)
        return {'log': [1]}
    pool = SimpleNamespace(registry=True, fetch=Mock(side_effect=fetch))
    admission = ReplayAdmission()
    def submit(visitor):
        return direct_replay(verify_direct.TARGET, None, lambda: visitor, pool=pool,
                             queue=None, service_account=None, admission=admission, fetch=None)
    with ThreadPoolExecutor(2) as workers:
        first = workers.submit(submit, 'one')
        assert started.wait(4)
        second = workers.submit(submit, 'two')
        release.set()
        assert first.result()[1] == second.result()[1] == {'log': [1]}
        pool.fetch.assert_called_once()


@pytest.mark.parametrize('denied', [403, 429])
def test_local_enrollment_restart_refresh_and_denial(tmp_path, monkeypatch, denied):
    vault = SessionVault(str(tmp_path/'local.enc'), Fernet.generate_key().decode(), server.PUBLIC)
    def restore():
        return ServiceAccount('test@example.org', 'jp', server.Session, vault)
    def session():
        return SimpleNamespace(uid='1', token=Fernet.generate_key().decode(), device_id='unit')
    sdk = SimpleNamespace(public_config=AsyncMock(), send_email_code=AsyncMock(), exchange_email_code=AsyncMock(return_value=session()),
                          refresh=AsyncMock(return_value=session()))
    monkeypatch.setattr(verify_direct, 'regional_client', lambda *_: sdk)
    monkeypatch.setattr(auth, 'regional_client', lambda *_: sdk)
    game = AsyncMock(return_value={'log': [[[0, 0, 0]] + [[]]*16]})
    monkeypatch.setattr(majsoul_client, 'fetch_record', game)
    def check(register=False):
        return verify_direct.verify(server, restore(), register=register, prompt=lambda _: '000000')
    assert check(True) == 1
    sdk.refresh.assert_not_awaited()
    with pytest.raises(FileExistsError):
        check(True)
    assert check() == 1
    assert restore().ready_session().token == sdk.refresh.return_value.token
    before = vault.path.read_bytes()
    sdk.refresh.side_effect = auth.YostarResponseError('sdk_refresh', 'http_status', http_status=denied)
    with pytest.raises(auth.YostarResponseError):
        check()
    assert vault.path.read_bytes() == before
    assert sdk.send_email_code.await_count == 1 and sdk.refresh.await_count == 2
    assert game.await_count == 2
    assert game.call_args.args[0] == '261216-7acdc3f9-f2ea-4c46-960d-daa35fe68263'


def test_closed_socket_is_not_reused():
    pool = majsoul_client.GameConnections()
    ch = SimpleNamespace(_ws=SimpleNamespace(close_code=1000))
    assert not pool._alive({'channel': ch, 'created': pool.clock()})

