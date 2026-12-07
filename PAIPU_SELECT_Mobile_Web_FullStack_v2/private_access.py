"""Verify the site password and issue a browser session without storing it."""
from collections import deque
import hashlib
import hmac
import math
import re
import secrets
import threading
import time


SESSION_LIFETIME = 30 * 86400
ATTEMPT_LIMIT = 12
ATTEMPT_WINDOW = 60
CONFIG = re.compile(r'([0-9a-f]{32}):([0-9a-f]{64}):([0-9a-f]{64})')
COOKIE = re.compile(r'([A-Za-z0-9_-]{24})\.([0-9]{1,12})\.([0-9a-f]{64})')


def password_digest(password, salt):
    return hashlib.scrypt(password.encode('utf-8'), salt=salt, n=2**15, r=8, p=1,
                          dklen=32, maxmem=64 * 1024 * 1024)


class AccessRateLimited(ValueError):
    def __init__(self, retry_after):
        self.retry_after = retry_after


class PrivateAccess:
    def __init__(self, config, *, clock=time.time, monotonic=time.monotonic):
        match = CONFIG.fullmatch(config)
        self.configured = match is not None
        if match:
            self.salt, self.verifier, secret = map(bytes.fromhex, match.groups())
            self.signing_key = hmac.digest(secret, b'paipu-private-access:' + self.verifier, 'sha256')
        self.clock = clock
        self.monotonic = monotonic
        self.attempts = deque()
        self.attempt_lock = threading.Lock()
        self.worker_slots = threading.BoundedSemaphore(2)

    def log_in(self, password):
        if not self.configured or not isinstance(password, str) or not 0 < len(password) <= 128:
            return None
        with self.attempt_lock:
            now = self.monotonic()
            while self.attempts and self.attempts[0] <= now - ATTEMPT_WINDOW:
                self.attempts.popleft()
            if len(self.attempts) >= ATTEMPT_LIMIT:
                raise AccessRateLimited(math.ceil(self.attempts[0] + ATTEMPT_WINDOW - now))
            if not self.worker_slots.acquire(blocking=False):
                raise AccessRateLimited(1)
            self.attempts.append(now)
        try:
            matches = hmac.compare_digest(password_digest(password, self.salt), self.verifier)
        except UnicodeError:
            return None
        finally:
            self.worker_slots.release()
        if not matches:
            return None
        payload = f'{secrets.token_urlsafe(18)}.{int(self.clock()) + SESSION_LIFETIME}'
        return f'{payload}.{self._sign(payload)}'

    def _sign(self, payload):
        return hmac.digest(self.signing_key, payload.encode('ascii'), 'sha256').hex()

    def session_id(self, cookie):
        match = COOKIE.fullmatch(cookie) if self.configured else None
        if match is None:
            return None
        identity, expires, signature = match.groups()
        if self.clock() < int(expires) and hmac.compare_digest(signature, self._sign(f'{identity}.{expires}')):
            return identity
        return None
