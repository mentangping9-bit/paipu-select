"""Server-only service account and optional encrypted durable session file.

An explicitly configured email can enroll through the existing Yostar OTP flow.
Other accounts cannot replace it. Public visitors only receive readiness flags.
"""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import tempfile
import threading
import time
import account_usage
import load_scheduler
import sdk_diagnostics
from contextlib import contextmanager, nullcontext

from postgres_vault import VaultUnavailable, VaultCorrupt, VaultBusy, MAX_CIPHERTEXT_BYTES
from operator_config import AccountChanged, MaintenanceMode, PRIMARY_FIELDS, maintenance_from, removals

_UNSET = object()
MAX_ACCOUNTS = 20

def _restrict_windows_file(path):
    """Protected DACL granting file access only to the owner (OWNER RIGHTS)."""
    import ctypes
    from ctypes import wintypes
    api = ctypes.WinDLL('advapi32', use_last_error=True)
    descriptor = ctypes.c_void_p()
    convert = api.ConvertStringSecurityDescriptorToSecurityDescriptorW
    convert.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p]
    if not convert('D:P(A;;FA;;;OW)', 1, ctypes.byref(descriptor), None):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        set_security = api.SetFileSecurityW
        set_security.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, ctypes.c_void_p]
        if not set_security(str(path), 0x80000004, descriptor):  # protected DACL
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        ctypes.windll.kernel32.LocalFree(descriptor)


class SessionVault:
    storage = 'encrypted_file'
    def __init__(self, path: str, key: str, public_dir: Path):
        from cryptography.fernet import Fernet
        self.path = Path(path).resolve()
        if self.path.is_relative_to(public_dir.resolve()):
            raise ValueError('계정 저장 경로는 공개 폴더 외부여야 합니다.')
        self.cipher = Fernet(key.encode('ascii'))

    def load(self):
        if not self.path.exists():
            return None
        try:
            raw = self.path.read_bytes()
            if len(raw) > MAX_CIPHERTEXT_BYTES:
                raise ValueError()
            value = json.loads(self.cipher.decrypt(raw))
            if not isinstance(value, dict) or value.get('version') != 1:
                raise ValueError()
            return value
        except Exception:
            raise RuntimeError('공용 계정 저장 파일을 복원하지 못했습니다.') from None

    def save(self, value):
        raw = self.cipher.encrypt(json.dumps(value, ensure_ascii=False).encode())
        if len(raw) > MAX_CIPHERTEXT_BYTES:
            raise VaultUnavailable('인증 정보가 저장소 크기 한도를 초과했습니다.')
        try:
            self._write_atomic(raw)
        except OSError:
            raise VaultUnavailable('Unable to commit encrypted account storage.') from None

    def _write_atomic(self, raw):
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(prefix='.session-', dir=self.path.parent)
        try:
            with os.fdopen(descriptor, 'wb') as output:
                if os.name == 'nt':
                    _restrict_windows_file(temporary)
                output.write(raw)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)


class ServiceAccount:
    def __init__(self, email, region, session_factory, vault=None, *, eager=True):
        self.email = email.strip().lower()
        self.region = region
        self.vault = vault
        self.session_factory = session_factory
        self.session = None
        self.lock = threading.RLock()
        self.operation = threading.Lock()
        self.storage_error = False
        self.cooldown_until = 0
        self.rate_limit_count = 0
        self.rate_limit_until = 0
        self.last_success_at = 0
        self.unavailable_reason = ''
        if self.email and vault and eager:
            try:
                self.restore()
            except (VaultUnavailable, VaultCorrupt, VaultBusy):
                # Keep the JSON-upload/UI path available during a DB outage.
                # Authenticated retrieval fails closed; never fall back to an
                # independent in-memory copy which could rotate stale tokens.
                self.storage_error = True

    def vault_lock(self):
        return self.vault.locked() if hasattr(self.vault, 'locked') else nullcontext()

    def restore(self, saved=_UNSET):
        """Caller serializes mutation. Re-read under the cross-process lock."""
        if not self.vault:
            return
        saved = self.vault.load() if saved is _UNSET else saved
        with self.lock:
            if not saved:
                self.session = None
                self.cooldown_until = 0
                self.rate_limit_count, self.last_success_at, self.unavailable_reason = 0, 0, ''
                self.rate_limit_until = 0
            else:
                if saved.get('email') != self.email or saved.get('region') != self.region:
                    raise VaultCorrupt('저장된 계정과 서버의 공용 계정 설정이 다릅니다.')
                cooldown = saved.get('cooldown_until', 0)
                if not isinstance(cooldown, (int, float)) or not 0 <= cooldown < 100000000000:
                    raise VaultCorrupt('계정 대기 정보 형식이 올바르지 않습니다.')
                self.cooldown_until = cooldown
                count = saved.get('rate_limit_count', 1 if cooldown else 0)
                success = saved.get('last_success_at', 0)
                reason = saved.get('unavailable_reason', '')
                if not isinstance(count, int) or not 0 <= count <= 1000 or not isinstance(success, (int,float)) or not 0 <= success < 100000000000 or reason not in ('', 'account_unbound', 'oauth_auth', 'oauth_check', 'oauth_login', 'session_auth'):
                    raise VaultCorrupt('계정 상태 정보 형식이 올바르지 않습니다.')
                self.rate_limit_count, self.last_success_at, self.unavailable_reason = count, success, reason
                from replay_policy import account_hold
                self.rate_limit_until=account_hold(saved)
                self.cooldown_until=max(self.cooldown_until,self.rate_limit_until)
                fields = {k: saved.get(k, '') for k in ('uid', 'token', 'device_id')}
                if not all(isinstance(v, str) for v in fields.values()) or (
                        bool(fields['uid']) != bool(fields['token'])) or (
                        fields['uid'] and not fields['device_id']):
                    raise VaultCorrupt('저장된 계정 정보 형식이 올바르지 않습니다.')
                s = self.session
                if s is None:
                    s = self.session_factory(time.monotonic(), time.monotonic(),
                                             email=self.email, region=self.region)
                    s.operation = self.operation
                if any(getattr(s, k) != value for k, value in fields.items()):
                    s.fresh_token_at, s.game_verified = 0, False
                for k, value in fields.items():
                    setattr(s, k, value)
                self.session = s
            self.storage_error = False

    @property
    def configured(self):
        return bool(self.email)

    def ready_session(self):
        # A second deployment may have enrolled the account since startup.
        # This is on a real user request, never a scheduled wake-up job.
        if self.vault and (self.session is None or not self.session.token or self.storage_error):
            if not self.operation.acquire(timeout=5):
                raise ValueError('공용 계정 연결 처리가 진행 중입니다. 잠시 후 다시 시도해 주세요.')
            try:
                with self.vault_lock():
                    self.restore()
            finally:
                self.operation.release()
        with self.lock:
            s = self.session
            return s if s and s.uid and s.token else None

    @contextmanager
    def registration(self, session):
        matches = self.configured and session.email == self.email and session.region == self.region
        if not matches:
            yield False
            return
        if not self.operation.acquire(timeout=5):
            raise ValueError('공용 계정 조회가 끝난 후 다시 인증해 주세요.')
        try:
            with self.vault_lock():
                # Validate storage BEFORE exchanging the OTP/rotating tokens.
                self.restore()
                yield True
        finally:
            self.operation.release()

    def enroll(self, session, registered=False):
        if not registered:
            with self.registration(session) as matches:
                return self.enroll(session, registered=True) if matches else False
        # Separate from the operator's browser session: logout and TTL cleanup
        # must never clear the service account used by other visitors.
        s = self.session_factory(time.monotonic(), time.monotonic(), email=self.email,
                                 region=self.region, uid=session.uid, token=session.token,
                                 device_id=session.device_id,
                                 fresh_token_at=session.fresh_token_at)
        s.operation = self.operation
        # Email authentication must not erase a provider's existing 540 hold.
        self.unavailable_reason = ''
        self.save(s)
        with self.lock:
            self.session = s
        return True

    def owns(self, session):
        with self.lock:
            return session is not None and session is self.session

    def save(self, session):
        if self.vault:
            self.vault.save({'version': 1, 'email': self.email, 'region': self.region,
                             'uid': session.uid, 'token': session.token,
                             'device_id': session.device_id, 'cooldown_until': self.cooldown_until,
                             'rate_limit_count': self.rate_limit_count, 'last_success_at':self.last_success_at,
                             'rate_limit_until':self.rate_limit_until,
                             'unavailable_reason': self.unavailable_reason})

    def invalidate(self, session):
        with self.lock:
            if session is self.session:
                session.uid, session.token, session.game_verified = '', '', False
                self.save(session)

    def status(self):
        # Reporting status must not connect to the game/rotate credentials.
        with self.lock:
            s = self.session
            s = s if s and s.uid and s.token and not self.storage_error else None
        return {'shared_configured': self.configured, 'shared_ready': s is not None,
                'shared_game_authenticated': bool(s and s.game_verified),
                'shared_session_storage': self.vault.storage if self.vault else 'memory',
                'shared_storage_available': not self.storage_error}


class SlotVault:
    """Keep up to twenty encrypted profiles in the existing restricted DB row.

    Primary fields retain their legacy representation. Every merge occurs under
    the same advisory lock; replacing primary tokens preserves secondary slots.
    """
    def __init__(self, vault, slot, region=None, *, registry=None, spec=None):
        self.vault, self.slot, self.region = vault, str(slot), region
        self.registry, self.spec = registry, spec
        self.storage = vault.storage

    def locked(self):
        return self.vault.locked()

    def _slot(self, saved):
        if not saved:
            return None
        if self.slot == '1':
            return saved if 'email' in saved else None
        slots = saved.get('accounts', {})
        if not isinstance(slots, dict) or any(key not in {str(i) for i in range(2, MAX_ACCOUNTS+1)} for key in slots):
            raise VaultCorrupt('저장된 조회 계정 슬롯이 올바르지 않습니다.')
        value = slots.get(self.slot)
        if value is not None and not isinstance(value, dict):
            raise VaultCorrupt('저장된 조회 계정 정보가 올바르지 않습니다.')
        return value

    def load(self):
        return self.load_from(self.vault.load())

    def load_from(self, saved):
        """Read one profile from an already locked, shared snapshot."""
        self.check_current(saved)
        value = self._slot(saved)
        if value is not None and self.region is not None and value.get('region') != self.region:
            profiles = value.get('regional_profiles', {})
            if not isinstance(profiles, dict) or any(r not in ('kr','jp','en') for r in profiles):
                raise VaultCorrupt('저장된 인증 지역 정보가 올바르지 않습니다.')
            value=profiles.get(self.region)
            if value is not None and not isinstance(value,dict):
                raise VaultCorrupt('저장된 인증 지역 정보가 올바르지 않습니다.')
        if value is None:return None
        from replay_policy import account_hold
        usage=(saved or {}).get('usage',{}).get('accounts',{}).get(self.slot,{})
        hold=account_hold(value,usage)
        # A replacement must not clear an active 540 hold for that slot.
        retained = max((stamp for slot, _, stamp in removals(saved).values() if str(slot) == self.slot), default=0)
        if retained > time.time() and retained > hold:
            value = {**value, 'rate_limit_count': max(1, value.get('rate_limit_count', 0))}
            hold = retained
        return {**value,'rate_limit_until':hold,'cooldown_until':max(value.get('cooldown_until',0),hold)}

    def check_current(self, saved):
        if self.registry and self.registry.specs(saved).get(self.slot) != self.spec:
            raise AccountChanged('조회 계정이 삭제되거나 변경되었습니다. 계정 목록을 새로고침해 주세요.')

    def save(self, value):
        with self.vault.locked():
            previous = self.vault.load() or {'version':1}
            self.check_current(previous)
            prior_slot = self._slot(previous)
            merged_slot = dict(value)
            if prior_slot:
                profiles = dict(prior_slot.get('regional_profiles', {}))
                if prior_slot.get('region') != value.get('region'):
                    profiles[prior_slot['region']] = {k: prior_slot[k] for k in PRIMARY_FIELDS
                        if k in prior_slot and k != 'regional_profiles'}
                profiles.pop(value.get('region'), None)
                if profiles:
                    merged_slot['regional_profiles'] = profiles
            if self.slot == '1':
                merged = {k: v for k, v in previous.items() if k not in PRIMARY_FIELDS}
                merged.update(merged_slot)
            else:
                merged = dict(previous)
                slots = dict(merged.get('accounts', {}))
                slots[self.slot] = merged_slot
                merged['accounts'] = slots
            self.vault.save(merged)


class AccountsCooling(RuntimeError):
    def __init__(self, seconds):
        self.retry_after = max(1, int(seconds)+1)
        super().__init__('조회 계정이 쉬는 중입니다.')


class AccountPool:
    def __init__(self, accounts, clock=time.time, cooldown=18000, *, load_control=False,
                 registry=None, maintenance_default=False):
        self.accounts, self.clock, self.cooldown = accounts, clock, cooldown
        self.load_control = load_control
        self.cursor = 0
        self.lock = threading.RLock()
        self.active_slot = self.last_slot = self.last_success_slot = None
        self.memory_usage = {}
        self.registry, self.maintenance_default = registry, maintenance_default
        # Every SlotVault points at the same encrypted singleton row, even
        # when each account has its own PostgresVault connection factory.
        self.vault = registry.vault if registry else accounts[0].vault.vault if accounts and all(
            isinstance(a.vault, SlotVault) for a in accounts) else None
        if self.vault:
            try:
                with self.vault.locked():
                    saved = self.vault.load()
                    self._restore_rotation(saved)
                    if self.load_control:
                        restored = load_scheduler.reconcile_recovered(saved,self.accounts,self.clock())
                        if restored:
                            self.vault.save(saved)
                            print('Recovered replay account priorities:', restored, flush=True)
            except (VaultUnavailable, VaultCorrupt, VaultBusy):
                # The UI and JSON uploads still work. A real retrieval must
                # reload durable state successfully before claiming any slot.
                pass

    def _restore_rotation(self, saved):
        if self.registry:
            self.accounts = self.registry.accounts(saved, self.accounts)
        for account in self.accounts:
            if account.vault:
                account.restore(account.vault.load_from(saved))
        state = (saved or {}).get('rotation')
        if state is None:
            # Upgrade the legacy row using actual successful retrieval times.
            # Prefer never-used slots; don't send the rotation back to slot 1.
            latest = max(range(len(self.accounts)), key=lambda i:self.accounts[i].last_success_at)
            used = self.accounts[latest].last_success_at > 0
            self.last_slot = self.last_success_slot = latest+1 if used else None
            self.cursor = (latest+1)%len(self.accounts) if used else 0
            return
        if (not isinstance(state, dict) or state.get('version') != 1 or
            any(isinstance(state.get(k), bool) or not isinstance(state.get(k), int)
                or not 1 <= state[k] <= MAX_ACCOUNTS for k in ('next_slot',)) or
            any(state.get(k) is not None and (isinstance(state[k], bool)
                or not isinstance(state[k], int) or not 1 <= state[k] <= MAX_ACCOUNTS)
                for k in ('last_used_slot','last_success_slot'))):
            raise VaultCorrupt('계정 순환 정보 형식이 올바르지 않습니다.')
        self.cursor = (state['next_slot']-1)%len(self.accounts)
        self.last_slot = state.get('last_used_slot')
        self.last_success_slot = state.get('last_success_slot')

    def _save_rotation(self, saved):
        value = dict(saved or {'version':1})
        value['rotation'] = {'version':1, 'next_slot':self.cursor+1,
                            'last_used_slot':self.last_slot,
                            'last_success_slot':self.last_success_slot}
        self.vault.save(value)

    def registration_account(self, slot, *, refresh=False):
        if refresh and self.registry:
            with self.lock, self.vault.locked():
                self._restore_rotation(self.vault.load())
                return self.registration_account(slot)
        if (type(slot) is not int or not 1 <= slot <= len(self.accounts) or
                (self.registry and not self.accounts[slot-1].configured)):
            raise ValueError('등록할 조회 계정을 선택해 주세요.')
        return self.accounts[slot-1]

    def edit_registry(self, action, *, email=None, region=None, slot=None, revision=None):
        with self.lock, self.vault.locked():
            saved = self.vault.load() or {'version': 1}
            self._restore_rotation(saved)
            if action == 'add':
                slot = self.registry.add(saved, email, region, self.clock())
            else:
                self.registration_account(slot)
                if slot == self.active_slot:
                    raise AccountChanged('이 계정의 패보 조회가 진행 중입니다. 처리 후 다시 시도해 주세요.')
                self.registry.delete(saved, slot, revision, self.clock())
            self.vault.save(saved)
            self._restore_rotation(saved)
            return slot

    def owner(self, session):
        return next((account for account in self.accounts if account.owns(session)), None)

    def note_enrollment_failure(self, slot, item):
        """The caller has already verified the operator and the configured slot."""
        if item is None or slot is None:
            return
        try:
            with self.lock, self.vault.locked() if self.vault else nullcontext():
                saved = (self.vault.load() or {'version': 1}) if self.vault else self.memory_usage
                sdk_diagnostics.remember(saved, item, slot, self.clock())
                if self.vault:
                    self.vault.save(saved)
        except (VaultUnavailable, VaultCorrupt, VaultBusy):
            print('Could not save Yostar failure classification.', flush=True)

    def eligible(self, exclude=()):
        return [(i,a) for i,a in enumerate(self.accounts)
                    if i not in exclude and a.status()['shared_ready'] and a.cooldown_until <= self.clock()
                    and not a.unavailable_reason]

    def flags(self):
        active = [(i+1, account, account.status()) for i, account in enumerate(self.accounts)
                  if not self.registry or account.configured]
        states = [state for _, _, state in active]
        return {'shared_ready':any(s['shared_ready'] for s in states),
                'shared_game_authenticated':any(s['shared_game_authenticated'] for s in states),
                'shared_accounts':[{'slot':slot, 'region':account.region, 'ready':s['shared_ready'],
                    'cooling':account.cooldown_until > self.clock()} for slot, account, s in active]}

    def read_usage_snapshot(self):
        """Non-mutating read of stored account usage for unified operator analytics."""
        if self.vault is None:
            with self.lock:
                return self.memory_usage, self.clock()
        if hasattr(self.vault, 'protection_snapshot'):
            try:
                return self.vault.protection_snapshot()
            except (VaultUnavailable, VaultCorrupt, VaultBusy):
                return None, self.clock()
        try:
            with self.lock, self.vault.locked():
                return self.vault.load(), self.clock()
        except (VaultUnavailable, VaultCorrupt, VaultBusy):
            return None, self.clock()

    def operator_status(self):
        with self.lock, self.vault.locked() if self.vault else nullcontext():
            saved = (self.vault.load() or {'version':1}) if self.vault else self.memory_usage
            if self.vault:
                self._restore_rotation(saved)
            if account_usage.ensure_daily(saved, self.clock()) and self.vault:
                self.vault.save(saved)
            eligible = self.eligible()
            next_item = min(eligible, key=lambda item:(item[0]-self.cursor)%len(self.accounts)) if eligible else None
            schedule = None
            if self.load_control:
                next_item, wait, interval, views = load_scheduler.plan(saved,self.accounts,eligible,self.clock(),self.cursor)
                schedule = {'enabled':True,'started_at':load_scheduler.state(saved).get('started_at'),'retry_after':max(0,math.ceil(wait)),
                    'interval_seconds':round(interval,2),'global_slowdown_level':load_scheduler.state(saved)['level'],
                    'accounts':{str(i+1):{'short_attempts':view['short'],'long_attempts':len(view['history']),
                        'retry_after':max(0,math.ceil(max(a.cooldown_until,view['available_at'])-self.clock())),
                        'refill_seconds':view['refill_seconds'],
                        'slowdown_level':load_scheduler.state(saved)['accounts'][str(i+1)]['level'],
                        'probation':load_scheduler.state(saved)['accounts'][str(i+1)]['probation']} for i,a in enumerate(self.accounts) for view in [views[i]]}}

            return {'scheduler':schedule,'daily_usage':account_usage.daily_snapshot(saved, self.clock()),
                    'usage_summary':account_usage.summary(saved, self.clock()),
                    'controls': {'capacity': self.registry.capacity,
                                 'maintenance': maintenance_from(saved, self.maintenance_default)} if self.registry else None,
                    'sdk_failures':list((saved or {}).get('usage', {}).get('sdk_failures', {}).values()),
                    'usage_started_at':(saved or {}).get('usage', {}).get('started_at'),
                    'usage_timezone':'Asia/Seoul', 'usage_day':account_usage.day_at(self.clock()),
                    'usage_persistent':bool(self.vault),
                    'active_slot':self.active_slot, 'last_used_slot':self.last_slot,
                    'last_success_slot':self.last_success_slot,
                    'next_slot':next_item[0]+1 if next_item else None,
                    'accounts':[{'slot':i+1, 'email':a.email, 'region':a.region,
                        'revision': a.vault.spec.revision if self.registry else None,
                        'authenticated':a.status()['shared_ready'],
                        'cooldown_seconds':max(0,int(a.cooldown_until-self.clock())+1),
                        'rate_limit_count':a.rate_limit_count,
                        'rate_limit_seconds':max(0,int(a.rate_limit_until-self.clock())),
                        'last_success_at':a.last_success_at,
                        'usage':account_usage.snapshot(saved, i+1, self.clock()),
                        'unavailable_reason':a.unavailable_reason}
                        for i,a in enumerate(self.accounts) if not self.registry or a.configured]}

    def queued_fetch(self, text, fetch):
        # Each queued replay gets its own bounded set. A failed slot is never
        # tried twice for that replay, even if its short cooldown expires.
        tried = set()
        return lambda: self.fetch(text, fetch, tried=tried)

    def fetch(self, text, fetch, *, tried=None, diagnostic_slot=None, preferred_slot=None, check_revision=None,
              operator_check=False):
        tried = tried if tried is not None else set()
        with self.lock, self.vault.locked() if self.vault else nullcontext():
            saved = (self.vault.load() or {'version':1}) if self.vault else self.memory_usage
            if self.vault:
                self._restore_rotation(saved)
            if self.registry and not operator_check and maintenance_from(saved, self.maintenance_default):
                raise MaintenanceMode()
            eligible = self.eligible(tried)
            if preferred_slot is not None:
                # Validation can reuse one healthy connection; it cannot bypass
                # a provider hold or choose a slot through a public request.
                self.registration_account(preferred_slot)
                eligible = [(i,a) for i,a in eligible if i==preferred_slot-1]
            if diagnostic_slot is not None:
                # Internal one-shot diagnostic only. HTTP callers cannot set
                # this argument. Keep the persisted hold and normal outcome
                # handling; never clear all account cooldowns to run a probe.
                self.registration_account(diagnostic_slot)
                eligible = [(i,a) for i,a in eligible if i==diagnostic_slot-1]
            if not eligible:
                ready = [a for i, a in enumerate(self.accounts) if i not in tried
                         and a.status()['shared_ready'] and not a.unavailable_reason]
                if ready:
                    raise AccountsCooling(min(a.cooldown_until for a in ready)-self.clock())
                from paipu_vendor.mahjong_url_parser.models import AuthenticationRequired
                raise AuthenticationRequired(self.accounts[0].region)
            if self.load_control:
                selected, wait, _, _ = load_scheduler.plan(saved,self.accounts,eligible,self.clock(),self.cursor)
                if selected is None:
                    from replay_admission import ReplayLimited
                    raise ReplayLimited('ACCOUNT_LOAD_LIMITED',wait)
                index, account = selected
                load_scheduler.claim(saved,index+1,self.clock())
            else:
                index, account = min(eligible, key=lambda item:(item[0]-self.cursor)%len(self.accounts))
            if check_revision is not None:
                if diagnostic_slot != index+1:raise ValueError('Account check requires a private selected slot')
                from replay_checks import claim
                claim(saved,check_revision,index+1,self.clock())
            tried.add(index)
            self.cursor = (index+1)%len(self.accounts)
            self.last_slot = index+1
            saved = dict(saved or {'version':1}) if self.vault else self.memory_usage
            account_usage.record(saved, index+1, 'attempt', self.clock())
            if self.vault:
                # Commit before upstream I/O: failures and process restarts
                # advance the cursor too. Never hold this lock during fetch.
                self._save_rotation(saved)
            self.active_slot = index+1
        print('Replay account slot selected:', index+1, flush=True)
        succeeded, failure_code, sdk_failure, safe_stage = False, None, None, 'unclassified'
        try:
            session = account.ready_session()
            if session is None:
                from paipu_vendor.mahjong_url_parser.models import AuthenticationRequired
                raise AuthenticationRequired(account.region)
            result = fetch(text, session, account)
            with account.operation, account.vault_lock():
                account.restore()
                account.last_success_at = self.clock()
                account.rate_limit_count, account.cooldown_until, account.unavailable_reason = 0, 0, ''
                account.rate_limit_until=0
                if account.session:
                    account.session.game_verified = True
                    account.save(account.session)
            with self.lock, self.vault.locked() if self.vault else nullcontext():
                if self.vault:
                    saved = self.vault.load()
                    if self.registry:
                        account.vault.check_current(saved)
                    self._restore_rotation(saved)
                self.last_success_slot = index+1
                if self.load_control:
                    load_scheduler.outcome(saved if self.vault else self.memory_usage,index+1,self.clock(),success=True)
                account_usage.record(saved if self.vault else self.memory_usage,
                                     index+1, 'success', self.clock())
                if self.vault:
                    self._save_rotation(saved)
                succeeded = True
            print('Replay account slot succeeded:', index+1, flush=True)
            return result
        except Exception as exc:
            stage, code = getattr(exc, 'stage', None), getattr(exc, 'code', None)
            sdk_failure = sdk_diagnostics.failure(exc)
            failure_code = code
            # Never log exception strings or provider payloads: both can contain
            # credentials. A numeric code and a known stage are enough to
            # distinguish replay throttling from login/network/storage errors.
            safe_stage = stage if stage in ('fetch_record', 'oauth_auth', 'oauth_check',
                'oauth_login', 'account_unbound', 'sdk_login', 'sdk_refresh',
                'client_version', 'gateway', 'connection', 'connection_result',
                'conversion', 'record_shape', 'record_download', 'record_size') else 'unclassified'
            print('Replay account failure:', index+1, type(exc).__name__, safe_stage,
                  code if type(code) is int else 0, flush=True)
            if stage == 'fetch_record' and code == 540:
                exc.account_slot=index+1
                with account.operation, account.vault_lock():
                    account.restore()
                    account.rate_limit_count = min(1000, account.rate_limit_count+1)
                    pause = max(18000,self.cooldown)
                    account.rate_limit_until=self.clock()+pause
                    account.cooldown_until = max(account.cooldown_until, self.clock()+pause)
                    if account.session:
                        account.save(account.session)
                exc.locked_accounts=sum(a.rate_limit_until>self.clock() for a in self.accounts)
                ready = [a for a in self.accounts if a.status()['shared_ready'] and not a.unavailable_reason]
                exc.retry_after = max(60, int(min(a.cooldown_until for a in ready)-self.clock())+1) if ready else 60
            elif stage in ('account_unbound','oauth_auth','oauth_check','oauth_login') and code != 151:
                with account.operation, account.vault_lock():
                    account.restore()
                    account.unavailable_reason = stage
                    if account.session:
                        account.save(account.session)
            elif type(exc).__name__ in ('VerificationCodeRequired','AuthenticationRequired'):
                with account.operation, account.vault_lock():
                    account.restore()
                    account.unavailable_reason = 'session_auth'
                    if account.session:
                        account.save(account.session)
            elif (type(exc).__name__ == 'YostarApiError' or
                  isinstance(exc, (TimeoutError, ConnectionError, OSError)) or
                  stage in ('gateway', 'connection', 'connection_result') or
                  _network_error(exc)):
                # An SDK rejection is not proof that the saved token expired.
                # Preserve it and temporarily rest this account; don't re-send OTP.
                with account.operation, account.vault_lock():
                    account.restore()
                    pause = 300 if type(exc).__name__ == 'YostarApiError' else 60
                    account.cooldown_until = max(account.cooldown_until, self.clock()+pause)
                    if account.session:
                        account.save(account.session)
            else:
                # Invalid replay, shared protocol/version or storage failure:
                # switching accounts cannot repair these errors.
                raise
            exc.can_retry = any(i not in tried and a.status()['shared_ready']
                                and not a.unavailable_reason
                                for i, a in enumerate(self.accounts))
            exc.retry_kind = 'account'
            raise
        finally:
            self.active_slot = None
            if not succeeded:
                try:
                    with self.lock, self.vault.locked() if self.vault else nullcontext():
                        saved = (self.vault.load() or {'version':1}) if self.vault else self.memory_usage
                        if self.registry:
                            account.vault.check_current(saved)
                        if self.load_control:
                            load_scheduler.outcome(saved,index+1,self.clock(),limited=(safe_stage=='fetch_record' and failure_code==540))
                        account_usage.record(saved, index+1, 'failure', self.clock(), failure_code)
                        if sdk_failure:
                            sdk_diagnostics.remember(saved, sdk_failure, index+1, self.clock())
                        if self.vault:
                            # Preserve the latest rotation written by other processes.
                            self.vault.save(saved)
                except (VaultUnavailable, VaultCorrupt, VaultBusy, AccountChanged):
                    # Keep the original retrieval error; the durable attempt is
                    # reported as unfinished when its outcome cannot be saved.
                    print('Replay account outcome could not be stored:', index+1, flush=True)


def _network_error(error):
    import aiohttp
    return isinstance(error, aiohttp.ClientError)
