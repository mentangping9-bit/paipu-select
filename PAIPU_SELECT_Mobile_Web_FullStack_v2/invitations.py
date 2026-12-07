"""One-use invitations and revocable browser sessions for the private site."""

import hashlib
import re
import secrets
import time

from postgres_vault import INVITATIONS_KEY, VaultCorrupt

INVITE_LIFETIME = 7 * 86400
SESSION_LIFETIME = 30 * 86400
MAX_INVITATIONS = 25
ID = re.compile(r'[A-Za-z0-9_-]{16}')
INVITE_CODE = re.compile(r'[A-Za-z0-9_-]{32}')
SESSION_TOKEN = re.compile(r'[A-Za-z0-9_-]{43}')
HASH = re.compile(r'[a-f0-9]{64}')


def digest(value):
    return hashlib.sha256(value.encode('ascii')).hexdigest()


def invitations(saved):
    rows = (saved or {}).get(INVITATIONS_KEY, {})
    if not isinstance(rows, dict) or len(rows) > MAX_INVITATIONS:
        raise VaultCorrupt('초대 목록을 읽지 못했습니다.')
    for key, row in rows.items():
        if (not ID.fullmatch(key) or not isinstance(row, dict) or
                not isinstance(row.get('label'), str) or len(row['label']) > 60 or
                not isinstance(row.get('hash'), str) or not HASH.fullmatch(row['hash']) or
                type(row.get('issued_until')) is not int or
                not isinstance(row.get('session'), str) or
                (row['session'] and not HASH.fullmatch(row['session'])) or
                type(row.get('session_until')) is not int):
            raise VaultCorrupt('초대 목록을 읽지 못했습니다.')
    return rows


def closes_at(row):
    return row['session_until'] if row['session'] else row['issued_until']


class InvitationAccess:
    def __init__(self, vault, clock=time.time):
        self.vault = vault
        self.clock = clock

    def list(self):
        current, now = self.vault.protection_snapshot()
        return [dict(id=key, label=row['label'], expires_at=closes_at(row), used=bool(row['session']))
                for key, row in invitations(current).items() if closes_at(row) > now]

    def issue(self, label=''):
        if not isinstance(label, str) or len(label.strip()) > 60:
            raise ValueError('초대 메모는 60자 이내로 입력해 주세요.')
        now = int(self.clock())
        invite_id = secrets.token_urlsafe(12)
        code = secrets.token_urlsafe(24)
        expires_at = now + INVITE_LIFETIME
        with self.vault.row_transaction(independent=True) as (connection, saved):
            rows = {key: row for key, row in invitations(saved).items() if closes_at(row) > now}
            if len(rows) >= MAX_INVITATIONS:
                raise ValueError('초대 목록이 가득 찼습니다. 사용하지 않는 초대를 해제해 주세요.')
            rows[invite_id] = dict(label=label.strip(), hash=digest(code),
                                   issued_until=expires_at, session='', session_until=0)
            saved[INVITATIONS_KEY] = rows
            self.vault._write(connection, saved)
        return {'code': code, 'expires_at': expires_at}

    def redeem(self, code):
        if not isinstance(code, str) or not INVITE_CODE.fullmatch(code):
            return None
        now = int(self.clock())
        code_hash = digest(code)
        token = secrets.token_urlsafe(32)
        with self.vault.row_transaction(independent=True) as (connection, saved):
            for invite_id, row in invitations(saved).items():
                if not row['session'] and row['issued_until'] > now and secrets.compare_digest(row['hash'], code_hash):
                    row.update(session=digest(token), session_until=now + SESSION_LIFETIME)
                    self.vault._write(connection, saved)
                    return f'{invite_id}.{token}'
        return None

    def session_id(self, cookie):
        invite_id, _, token = cookie.partition('.')
        if not ID.fullmatch(invite_id) or not SESSION_TOKEN.fullmatch(token):
            return None
        current, now = self.vault.protection_snapshot()
        row = invitations(current).get(invite_id)
        if row and row['session_until'] > now and secrets.compare_digest(row['session'], digest(token)):
            return invite_id
        return None

    def revoke(self, invite_id):
        if not isinstance(invite_id, str) or not ID.fullmatch(invite_id):
            raise ValueError('해제할 초대를 선택해 주세요.')
        with self.vault.row_transaction(independent=True) as (connection, saved):
            rows = invitations(saved)
            if rows.pop(invite_id, None) is not None:
                self.vault._write(connection, saved)
