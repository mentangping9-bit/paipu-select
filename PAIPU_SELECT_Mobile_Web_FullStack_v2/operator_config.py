"""Persist operator settings without keeping the service awake or calling Yostar."""
from dataclasses import dataclass
import hashlib
import re
import secrets
import threading
import time

import account_usage
import load_scheduler
from postgres_vault import MAINTENANCE_KEY, VaultBusy, VaultCorrupt, VaultUnavailable


REGISTRY_KEY = 'operator_accounts'
REMOVED_KEY = 'recent_account_removals'
REGIONS = ('kr', 'jp', 'en')
PRIMARY_FIELDS = ('email', 'region', 'uid', 'token', 'device_id', 'regional_profiles',
                  'cooldown_until', 'rate_limit_count', 'rate_limit_until',
                  'last_success_at', 'unavailable_reason')
MAX_REMOVALS = 80


class MaintenanceMode(RuntimeError):
    pass


class AccountChanged(ValueError):
    pass


def maintenance_from(saved, default):
    flag = (saved or {}).get(MAINTENANCE_KEY, default)
    if type(flag) is not bool:
        raise VaultCorrupt('서비스 모드 저장 형식이 올바르지 않습니다.')
    return flag


class ServiceMode:
    """Short, request-driven cache for public HTML/status; no periodic DB read."""
    def __init__(self, vault, default, clock=time.monotonic):
        self.vault, self.default, self.clock = vault, default, clock
        self.lock = threading.Lock()
        self.until, self.enabled = -1, default

    def read(self):
        with self.lock:
            if self.clock() >= self.until:
                try:
                    saved, _ = self.vault.protection_snapshot()
                    self.enabled = maintenance_from(saved, self.default)
                except (VaultUnavailable, VaultCorrupt, VaultBusy):
                    self.enabled = True
                self.until = self.clock() + 3
            return self.enabled

    def set(self, enabled):
        with self.lock:
            self.vault.set_maintenance(enabled)
            self.enabled, self.until = enabled, self.clock() + 3


@dataclass(frozen=True)
class AccountSpec:
    email: str
    region: str
    revision: str


def _digest(email):
    # This short-lived protection record contains no email or credentials.
    return hashlib.sha256(email.encode()).hexdigest()


def removals(saved):
    value = (saved or {}).get(REMOVED_KEY, {})
    if (not isinstance(value, dict) or len(value) > MAX_REMOVALS or
            any(not re.fullmatch(r'[a-f0-9]{64}', key) or not isinstance(entry, list) or
                len(entry) != 3 or type(entry[0]) is not int or not 1 <= entry[0] <= 20 or
                not all(load_scheduler.number(x) for x in entry[1:])
                for key, entry in value.items())):
        raise VaultCorrupt('삭제한 계정의 보호 기록 형식이 올바르지 않습니다.')
    return value


def removed_holds(saved, now):
    return {str(slot) for slot, _, hold in removals(saved).values() if hold > now}


class AccountRegistry:
    """Environment slots seed the registry until the first operator edit."""
    def __init__(self, vault, initial, session_factory, capacity):
        self.vault, self.session_factory, self.capacity = vault, session_factory, capacity
        self.initial = {str(slot): AccountSpec(email, region, _digest(f'{slot}:{region}:{email}')[:24])
                        for slot, (email, region) in initial.items()}

    def specs(self, saved):
        if REGISTRY_KEY not in (saved or {}):
            return self.initial
        data = saved[REGISTRY_KEY]
        if not isinstance(data, dict):
            raise VaultCorrupt('조회 계정 목록 형식이 올바르지 않습니다.')
        allowed = {str(i) for i in range(1, self.capacity+1)}
        specs = {}
        for key, spec in data.items():
            if (key not in allowed or not isinstance(spec, dict) or
                    set(spec) != {'email', 'region', 'revision'} or
                    type(spec['email']) is not str or not 1 <= len(spec['email']) <= 254 or
                    spec['region'] not in REGIONS or type(spec['revision']) is not str or
                    not re.fullmatch(r'[A-Za-z0-9_-]{16,40}', spec['revision'])):
                raise VaultCorrupt('조회 계정 목록 형식이 올바르지 않습니다.')
            specs[key] = AccountSpec(**spec)
        return specs

    def accounts(self, saved, old=()):
        from service_account import ServiceAccount, SlotVault
        specs = self.specs(saved)
        result = []
        for i in range(1, self.capacity+1):
            spec = specs.get(str(i))
            previous = old[i-1] if i <= len(old) else None
            if previous is not None and getattr(previous.vault, 'spec', None) == spec:
                result.append(previous)
            elif spec is None:
                result.append(ServiceAccount('', 'kr', self.session_factory))
            else:
                vault = SlotVault(self.vault, i, spec.region, registry=self, spec=spec)
                result.append(ServiceAccount(spec.email, spec.region, self.session_factory, vault, eager=False))
        return result

    def add(self, saved, email, region, now):
        email = email.strip().lower() if isinstance(email, str) else ''
        if (not re.fullmatch(r'[a-z0-9.!#$%&\x27*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z0-9]{2,63}', email) or
                len(email) > 254 or '..' in email or email.startswith('.') or '.@' in email):
            raise ValueError('올바른 Yostar 로그인 이메일을 입력해 주세요.')
        if region not in REGIONS:
            raise ValueError('인증 지역은 한국/일본/영문 중 선택해 주세요.')
        specs = dict(self.specs(saved))
        if any(spec.email == email for spec in specs.values()):
            raise ValueError('이미 등록된 이메일입니다.')
        removed = self._prune(saved, now)
        if _digest(email) in removed:
            raise ValueError('최근 삭제한 계정의 조회 보호 시간이 남아 있습니다.')
        slot = next((i for i in range(1, self.capacity+1) if str(i) not in specs), None)
        if slot is None:
            raise ValueError('조회 계정 슬롯이 가득 찼습니다.')
        # An unregistered legacy slot cannot donate its previous credentials.
        self._erase_profile(saved, str(slot))
        specs[str(slot)] = AccountSpec(email, region, secrets.token_urlsafe(18))
        self._save_specs(saved, specs)
        return slot

    def delete(self, saved, slot, revision, now):
        from replay_policy import account_hold
        specs = dict(self.specs(saved))
        key = str(slot)
        spec = specs.get(key)
        if spec is None or spec.revision != revision:
            raise AccountChanged('계정 목록이 변경되었습니다. 새로고침 후 다시 선택해 주세요.')
        usage = (saved or {}).get('usage', {}).get('accounts', {}).get(key, {})
        value = saved if key == '1' else saved.get('accounts', {}).get(key, {})
        if value.get('email') != spec.email:
            value = {}
        hold = account_hold(value, usage)
        until = max(hold, value.get('cooldown_until', 0), usage.get('last_attempt_at', 0) + load_scheduler.LONG_WINDOW)
        removed = self._prune(saved, now)
        if until > now:
            address = _digest(spec.email)
            if address not in removed and len(removed) >= MAX_REMOVALS:
                raise ValueError('최근 삭제한 계정의 보호 기록이 가득 찼습니다. 잠시 후 다시 시도해 주세요.')
            removed[address] = [slot, until, hold]
        account_usage.retire(saved, slot, now)
        self._erase_profile(saved, key)
        del specs[key]
        self._save_specs(saved, specs)

    def _save_specs(self, saved, specs):
        saved[REGISTRY_KEY] = {slot: {'email': spec.email, 'region': spec.region, 'revision': spec.revision}
                               for slot, spec in specs.items()}

    @staticmethod
    def _prune(saved, now):
        active = {key: entry for key, entry in removals(saved).items() if entry[1] > now}
        saved[REMOVED_KEY] = active
        return active

    @staticmethod
    def _erase_profile(saved, key):
        if key == '1':
            for field in PRIMARY_FIELDS:
                saved.pop(field, None)
        else:
            saved.get('accounts', {}).pop(key, None)
