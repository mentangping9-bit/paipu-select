"""Encrypted singleton session storage; direct PostgreSQL connections only.

No pool, timers or keep-alive jobs. A session advisory lock spans SDK refresh
and replay retrieval, while each token write commits before game-server I/O.
Consequently a downstream failure cannot roll back a rotated SDK token.
"""
from contextlib import contextmanager
import json
import threading

from cryptography.fernet import Fernet, InvalidToken


class VaultUnavailable(RuntimeError):
    pass


class VaultCorrupt(RuntimeError):
    pass


class VaultBusy(RuntimeError):
    pass


def safe_database_error(error):
    """Classify driver failures without exposing DSNs, parameters or messages."""
    root = error
    seen = set()
    while root.__context__ is not None and id(root) not in seen:
        seen.add(id(root))
        root = root.__context__
    message = str(root).lower()
    reason = 'unclassified'
    for marker, code in (
        ('certificate verify failed', 'tls_certificate'),
        ('root certificate', 'tls_root_store'),
        ('failed to resolve', 'dns'),
        ('could not translate host', 'dns'),
        ('password authentication failed', 'authentication'),
        ('authentication failed', 'authentication'),
        ('timeout', 'timeout'),
        ('timed out', 'timeout'),
        ('connection refused', 'connection_refused'),
        ('server closed', 'connection_closed'),
        ('connection has been closed', 'connection_closed'),
        ('channel binding', 'channel_binding'),
        ('unsupported startup parameter', 'startup_parameter'),
    ):
        if marker in message:
            reason = code
            break
    return {'error_type': type(root).__name__, 'sqlstate': getattr(root, 'sqlstate', None),
            'reason': reason}


MAX_CIPHERTEXT_BYTES = 65536
MAINTENANCE_KEY = 'service_maintenance'


class PostgresVault:
    storage = 'encrypted_postgres'
    # One dedicated account per deployment/database. Not a secret.
    LOCK_ID = 57829917421901

    def __init__(self, dsn, key):
        import psycopg
        from psycopg.conninfo import conninfo_to_dict
        try:
            settings = conninfo_to_dict(dsn)
            host = settings.get('host', '')
            # Transaction poolers cannot retain session advisory locks.
            if not host or ',' in host or '-pooler' in host or settings.get('port') == '6543':
                raise ValueError()
            if settings.get('hostaddr') or settings.get('service'):
                raise ValueError()
            if host not in ('localhost', '127.0.0.1', '::1'):
                # Bundled libpq/OpenSSL may have no usable system CA path on
                # Render. Use the maintained Mozilla CA bundle explicitly;
                # retain certificate AND hostname verification/channel binding.
                import certifi
                settings.update(sslmode='verify-full', sslrootcert=certifi.where())
            settings.update(connect_timeout='10', application_name='paipu-session-vault',
                            options='-c statement_timeout=10000 -c lock_timeout=5000')
            self.cipher = Fernet(key.encode('ascii'))
        except Exception:
            raise ValueError('공용 계정 DB 연결 설정 또는 암호화 키가 올바르지 않습니다.') from None
        self.settings = settings
        self.local = threading.local()
        self.driver = psycopg

    @contextmanager
    def locked(self):
        # load/save in this thread reuse exactly the locked connection.
        if getattr(self.local, 'connection', None) is not None:
            yield
            return
        connection = None
        try:
            connection = self.driver.connect(**self.settings, autocommit=True)
            connection.execute('SELECT pg_advisory_lock(%s)', (self.LOCK_ID,))
        except self.driver.errors.LockNotAvailable:
            if connection:
                connection.close()
            raise VaultBusy('다른 서버에서 공용 계정을 사용 중입니다. 잠시 후 다시 시도해 주세요.') from None
        except self.driver.Error:
            if connection:
                connection.close()
            raise VaultUnavailable('계정 저장소에 연결하지 못했습니다. 저장된 인증 정보는 보존됩니다.') from None
        self.local.connection = connection
        try:
            yield
        finally:
            self.local.connection = None
            # Closing the direct connection releases the session lock even
            # after a query/network error. Never mask the original exception.
            connection.close()

    def load(self):
        with self.locked():
            try:
                row = self.local.connection.execute(
                    "SELECT ciphertext FROM paipu_private.service_sessions WHERE account_key = 'majsoul'"
                ).fetchone()
            except self.driver.Error:
                raise VaultUnavailable('계정 저장소를 읽지 못했습니다. 서버 저장 설정을 확인해 주세요.') from None
            if row is None:
                raise VaultUnavailable('계정 저장소의 초기 설정이 완료되지 않았습니다.')
            return self._decode(row[0])

    def _decode(self, raw):
        if raw is None:return None
        try:
            if not isinstance(raw,str) or len(raw)>MAX_CIPHERTEXT_BYTES:
                raise ValueError()
            saved=json.loads(self.cipher.decrypt(raw.encode('ascii')))
            if not isinstance(saved,dict) or saved.get('version')!=1:raise ValueError()
            return saved
        except (InvalidToken,ValueError,TypeError,UnicodeError):
            raise VaultCorrupt('저장된 계정 정보를 복호화하지 못했습니다. 암호화 키를 확인해 주세요.') from None

    def protection_snapshot(self):
        """Non-mutating queue precheck only; token exchange still requires load/lock."""
        connection=None
        try:
            connection=self.driver.connect(**self.settings,autocommit=True)
            row=connection.execute("SELECT ciphertext,extract(epoch FROM clock_timestamp()) "
                "FROM paipu_private.service_sessions WHERE account_key='majsoul'").fetchone()
            if row is None:raise VaultUnavailable('계정 저장소의 초기 설정이 완료되지 않았습니다.')
            return self._decode(row[0]),float(row[1])
        except self.driver.Error:
            raise VaultUnavailable('조회 제한 저장소를 읽지 못했습니다.') from None
        finally:
            if connection is not None:connection.close()

    def _write(self, connection, value):
        raw = self.cipher.encrypt(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()).decode('ascii')
        if len(raw) > MAX_CIPHERTEXT_BYTES:
            raise VaultUnavailable('인증 정보가 저장소 크기 한도를 초과했습니다.')
        result = connection.execute(
            "UPDATE paipu_private.service_sessions SET ciphertext=%s, updated_at=now() "
            "WHERE account_key = 'majsoul'", (raw,))
        if result.rowcount != 1:
            raise VaultUnavailable('계정 저장소의 초기 설정이 완료되지 않았습니다.')

    def _locked_row(self, connection):
        row = connection.execute(
            "SELECT ciphertext FROM paipu_private.service_sessions WHERE account_key = 'majsoul' FOR UPDATE"
        ).fetchone()
        if row is None:
            raise VaultUnavailable('계정 저장소의 초기 설정이 완료되지 않았습니다.')
        return self._decode(row[0]) or {'version': 1}

    def save(self, value):
        with self.locked():
            connection = self.local.connection
            try:
                with connection.transaction():
                    # A mode change can commit while this advisory lock is held
                    # for a slow game request. Never overwrite it from an older
                    # token/account snapshot.
                    current = self._locked_row(connection)
                    updated = {k: v for k, v in value.items() if k != MAINTENANCE_KEY}
                    if MAINTENANCE_KEY in current:
                        updated[MAINTENANCE_KEY] = current[MAINTENANCE_KEY]
                    self._write(connection, updated)
            except self.driver.Error:
                raise VaultUnavailable('인증 정보를 영구 저장하지 못했습니다. 저장소 연결을 확인해 주세요.') from None

    def set_maintenance(self, enabled):
        if type(enabled) is not bool:
            raise ValueError('서비스 모드를 선택해 주세요.')
        try:
            # Hold a row lock only during this short transaction. Do not wait
            # on the advisory lock used for upstream login and replay I/O.
            with self.driver.connect(**self.settings, autocommit=True) as connection:
                with connection.transaction():
                    current = self._locked_row(connection)
                    if current.get(MAINTENANCE_KEY) is not enabled:
                        current[MAINTENANCE_KEY] = enabled
                        self._write(connection, current)
        except self.driver.Error:
            raise VaultUnavailable('서비스 모드 변경을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.') from None
