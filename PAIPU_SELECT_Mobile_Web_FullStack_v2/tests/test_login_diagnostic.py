from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import AsyncMock
import threading
import pytest

from login_diagnostic import diagnose_account, REVISION
from majsoul_client import GameError
from replay_diagnostic import diagnose_replay


def test_diagnostic_persists_rotated_token_and_does_not_repeat(monkeypatch, capsys):
    class Vault:
        def __init__(self): self.data = {'token':'secret-old'}
        def load(self): return dict(self.data)
        def save(self, value): self.data = dict(value)
    vault = Vault()
    session = SimpleNamespace(uid='private-id', token='secret-old', device_id='private-device')
    def save(s): vault.save({'token':s.token})
    account = SimpleNamespace(region='jp', vault=vault, operation=threading.Lock(),
        vault_lock=lambda:nullcontext(), restore=lambda:None, unavailable_reason='oauth_auth',
        session=session, save=save)
    refresh = AsyncMock(return_value=SimpleNamespace(uid=session.uid, token='secret-new',device_id=session.device_id))
    monkeypatch.setattr('regional_auth.regional_client', lambda *args:SimpleNamespace(refresh=refresh))
    probe = AsyncMock(side_effect=GameError('oauth_auth',110))
    diagnose_account(account,2,probe)
    diagnose_account(account,2,probe)
    assert refresh.call_count == probe.call_count == 1
    assert vault.data == {'token':'secret-new', 'login_diagnostic_revision':REVISION}
    assert account.unavailable_reason == 'oauth_auth'
    output = capsys.readouterr().out
    assert 'oauth_auth 110' in output
    assert 'secret' not in output and 'private' not in output


@pytest.mark.parametrize('provider_limited', [False, True])
def test_private_release_requires_a_real_success(provider_limited):
    saved = {}
    requests = []
    enabled = []
    vault = SimpleNamespace(locked=nullcontext, load=lambda: saved, save=saved.update)

    def fetch(url, convert, *, diagnostic_slot, operator_check):
        requests.append((url, diagnostic_slot, operator_check))
        if provider_limited:
            raise GameError('fetch_record', 540)
        return {'log': [[]]}

    def admit(key, visitor, operation, **options):
        assert options == dict(charge=False, read_cache=False, write_cache=False)
        return operation(), 'miss'

    pool = SimpleNamespace(vault=vault, lock=nullcontext(), clock=lambda:1,
        _restore_rotation=lambda record:None,
        eligible=lambda:[(0, SimpleNamespace(cooldown_until=0))], fetch=fetch)
    for _ in range(2):
        diagnose_replay(pool, SimpleNamespace(run=admit), lambda value:value, None,
            revision='private-release-check', url='game-replay', resume_private=lambda:enabled.append(True))
    assert requests == [('game-replay', 1, True)]
    assert enabled == ([] if provider_limited else [True])
