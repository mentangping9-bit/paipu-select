"""PAIPU SELECT mobile web server.

Actual Mahjong Soul KR/JP/US retrieval is implemented through the MIT-licensed
LekangZou/Mahjong-Replay-Converter Python library. Authenticated replay fetching
requires Yostar email verification, never a password or external service token.

Run: python server.py
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import hashlib
import hmac
import subprocess
import sys
import threading
import time
import sdk_diagnostics
from app_identity import VERSION
from replay_provider import direct_replay, provider_name
from contextlib import nullcontext
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit
from service_account import ServiceAccount, SessionVault, SlotVault, AccountPool, AccountsCooling, MAX_ACCOUNTS
from postgres_vault import PostgresVault, VaultBusy, VaultCorrupt, VaultUnavailable
from daily_usage import DailyUsage
from operator_config import AccountChanged, AccountRegistry, MaintenanceMode, ServiceMode
from replay_admission import ReplayAdmission, ReplayLimited, ReplayQueue
from replay_policy import (PER_MINUTE, MIN_INTERVAL, ACCOUNT_REST, CIRCUIT_REST, LOCKED_THRESHOLD,
                           CONGESTION_MESSAGE, OPERATOR_PAUSE_MESSAGE)
from game_runtime import GameRuntime
from majsoul_client import GameConnections
from mortal_report import API_PATH as MORTAL_IMPORT_PATH, MortalImporter, MortalImportError
from private_access import AccessRateLimited, PrivateAccess, SESSION_LIFETIME
from shared_reports import API_PATH as REPORT_IMPORT_PATH, ReportImportError, SharedReportImporter

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
MAINTENANCE = json.loads((ROOT / "maintenance.json").read_text(encoding="utf-8"))["enabled"] is True
MAINTENANCE_ERROR = {
    'code': 'SERVICE_MAINTENANCE',
    'error': '작혼 링크 조회가 잠시 중단되었습니다',
}
try:
    BUILD = os.getenv('RENDER_GIT_COMMIT') or subprocess.check_output(
        ['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
except (OSError, subprocess.SubprocessError):
    BUILD = 'local'
gateway_probe = {'status': 'not_run', 'authenticated': False}
HOSTS = {"game.mahjongsoul.com", "mahjongsoul.game.yo-star.com", "mahjongsoul.com", "www.mahjongsoul.com", "game.maj-soul.com", "game.maj-soul.net"}
PATTERN = re.compile(r"^[A-Za-z0-9_-]{20,160}$")
SHARE_URL = re.compile(r"https://[^\s\xa0<>\"'`]+", re.IGNORECASE)
TRAILING_PUNCTUATION = ")]}>,.!?;:。．，、！？）」』】"
EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
COOKIE_NAME = "ps_session"
TTL = 2 * 60 * 60
MAX_JSON = 12 * 1024 * 1024
SESSION_LIMIT = 1500
OPERATOR_KEY = os.getenv('PAIPU_OPERATOR_KEY', '')
PRIVATE_ACCESS = os.getenv('PAIPU_PRIVATE_ACCESS') == '1' or os.getenv('PAIPU_INVITE_ONLY') == '1'
ACCESS_COOKIE = 'ps_access'
LEGACY_REPLAY_PATH = '/majsoul'
ACCESS_REQUIRED = {'code': 'ACCESS_REQUIRED', 'error': '비밀번호를 입력하고 입장해 주세요.'}
private_access = PrivateAccess(os.getenv('PAIPU_PRIVATE_ACCESS_SECRET', ''))
STATIC_PATHS = {'/mortal-classic.js', '/mortal-home.js', '/mortal-import.js', '/styles.css', '/app.js', '/converter.js', '/link-utils.js', '/i18n.js', '/backend.js', '/clipboard.js', '/service-status.js', '/operator-dashboard.js', '/assets/wordmark.svg', '/assets/mascot.webp', '/assets/mascot-apology.webp', '/assets/favicon.svg', '/assets/Nunito-OFL.txt', '/assets/NanumSquareRound-LICENSE.txt', '/assets/ZenMaruGothic-OFL.txt', '/assets/nanum-square-round-ko.woff2', '/assets/rounded-ja.woff2', '/assets/rounded-en.woff2'}
STATIC_PATHS.update({'/epsilon-jsonl.js', '/epsilon-convlog.js',
                     '/epsilon-convlog_bg.wasm', '/assets/convlog-LICENSE.txt', '/assets/discord-contact.webp',
                     '/assets/mascot-letter.webp', '/assets/paipu-display-ko.woff2', '/usage.js'})
VISITOR_COOKIE = 'ps_visitor'
VISITOR_SIGNING_KEY = secrets.token_bytes(32)
REPLAY_PROVIDER = provider_name(os.getenv('PAIPU_REPLAY_PROVIDER', 'direct'))
REPLAY_QUEUE_ENABLED = os.getenv('PAIPU_REPLAY_QUEUE_ENABLED', 'true').strip().lower() not in ('0', 'false', 'off')
replay_admission = ReplayAdmission(queue_timeout=20 if REPLAY_QUEUE_ENABLED else 0,
                                   global_per_minute=PER_MINUTE,min_interval=MIN_INTERVAL)
game_runtime = GameRuntime()
game_connections = GameConnections()
mortal_importer = MortalImporter(enabled=not PRIVATE_ACCESS and os.getenv('PAIPU_MORTAL_IMPORT_APPROVED') == '1')
report_importer = SharedReportImporter()
operator_replay_lock = threading.Lock()
operator_limit_lock = threading.Lock()


class RateLimited(ValueError):
    pass


class BoundedHTTPServer(ThreadingHTTPServer):
    """Bound accepted handler threads; slow clients cannot create unlimited work."""
    daemon_threads = True

    def __init__(self, *args, max_connections=24, **kwargs):
        self.slots = threading.BoundedSemaphore(max_connections)
        super().__init__(*args, **kwargs)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            try:
                request.settimeout(1)
                request.sendall(b'HTTP/1.0 503 Service Unavailable\r\nConnection: close\r\nRetry-After: 3\r\nContent-Length: 0\r\n\r\n')
            except OSError:
                pass
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

@dataclass
class Session:
    created: float
    last_active: float
    email: str = ""
    device_id: str = ""
    uid: str = ""
    token: str = ""
    region: str = "kr"
    code_sent: float = 0
    fresh_token_at: float = 0
    game_verified: bool = False
    operation: threading.Lock = field(default_factory=threading.Lock, repr=False)
    pending_code: bool = False  # Browser-only state; never persisted as a credential.
    pending_slot: int | None = None
    pending_revision: str | None = None

sessions: dict[str, Session] = {}
auth_attempts: dict[str, list[float]] = {}
lock = threading.RLock()


def account_settings(slot):
    email = os.getenv('PAIPU_SERVICE_EMAIL' + (f'_{slot}' if slot > 1 else ''), '').strip().lower()
    region = os.getenv('PAIPU_SERVICE_REGION' + (f'_{slot}' if slot > 1 else ''),
                       os.getenv('PAIPU_SERVICE_REGION', 'kr')).strip().lower()
    if email and (not EMAIL.fullmatch(email) or len(email) > 254 or region not in ('kr', 'jp', 'en')):
        raise ValueError('공용 계정 환경 설정이 올바르지 않습니다.')
    return email, region


def configure_service_account(slot=1, *, eager=True):
    email, region = account_settings(slot)
    path, key = os.getenv('PAIPU_ACCOUNT_FILE', ''), os.getenv('PAIPU_ACCOUNT_KEY', '')
    database = os.getenv('PAIPU_DATABASE_URL', '')
    if path and database:
        raise ValueError('공용 계정 저장소는 한 가지만 설정해 주세요.')
    if bool(path or database) != bool(key):
        raise ValueError('공용 계정 저장소와 암호화 키를 함께 설정해야 합니다.')
    vault = PostgresVault(database, key) if database else SessionVault(path, key, PUBLIC) if path else None
    if database:
        vault = SlotVault(vault, slot, region)
    if slot > 1 and not database:
        raise ValueError('추가 조회 계정은 암호화된 DB 저장소가 필요합니다.')
    return ServiceAccount(email, region, Session, vault, eager=eager)


service_account = configure_service_account(eager=not os.getenv('PAIPU_DATABASE_URL'))
service_mode = None
if isinstance(service_account.vault, SlotVault):
    vault = service_account.vault.vault
    initial = {slot: settings for slot in range(1, MAX_ACCOUNTS+1)
               if (settings := account_settings(slot))[0]}
    registry = AccountRegistry(vault, initial, Session, MAX_ACCOUNTS)
    service_mode = ServiceMode(vault, MAINTENANCE)
    service_pool = AccountPool(registry.accounts(None), registry=registry,
                               maintenance_default=MAINTENANCE, load_control=True)
else:
    service_pool = AccountPool([service_account] + [configure_service_account(slot) for slot in range(2, MAX_ACCOUNTS+1)
                               if os.getenv(f'PAIPU_SERVICE_EMAIL_{slot}')], load_control=True)
daily_usage = None
if isinstance(service_pool.vault, PostgresVault):
    from replay_store import ReplayStore
    replay_admission.durable = ReplayStore(service_pool.vault)
    daily_usage = DailyUsage(service_pool.vault)


def maintenance_enabled():
    return service_mode.read() if service_mode else MAINTENANCE


def extract_share_url(text: str) -> str:
    """Accept raw URLs and localized share messages; reject unknown hosts.

    Never fetch user-provided URLs here. This is an exact-host, fixed-parameter
    normalization for the Mahjong Soul replay id only.
    """
    if not isinstance(text, str) or len(text) > 8192:
        raise ValueError("작혼 공유 문구가 너무 길거나 올바르지 않습니다.")
    for match in SHARE_URL.finditer(text.replace("&amp;", "&")):
        candidate = match.group().rstrip(TRAILING_PUNCTUATION)
        try:
            parsed = urlsplit(candidate)
            host = (parsed.hostname or "").lower()
            if parsed.scheme != "https" or host not in HOSTS or parsed.port or parsed.username or parsed.password:
                continue
            ids = parse_qs(parsed.query, keep_blank_values=True).get("paipu", [])
            if len(ids) != 1 or not PATTERN.fullmatch(ids[0]):
                continue
            return urlunsplit(("https", host, parsed.path or "/", urlencode({"paipu": ids[0]}), ""))
        except ValueError:
            continue
    raise ValueError("복사한 문구에서 공식 작혼 패보 URL을 찾지 못했습니다. 공유 내용을 그대로 붙여넣어 주세요.")


def parse_url(text: str) -> tuple[str, str]:
    url = extract_share_url(text)
    parsed = urlsplit(url)
    return parse_qs(parsed.query)["paipu"][0], parsed.hostname.lower()


def check_tenhou(v):
    # tensoul emits NamedTuple Round headers and tuple result records. JSON
    # represents both as arrays; validate that wire representation, not Python
    # container implementation details. This does not change any tile or score.
    try:
        v = json.loads(json.dumps(v, ensure_ascii=False, allow_nan=False))
    except (TypeError, ValueError):
        raise ValueError('천봉 JSON으로 표현할 수 없는 데이터입니다.') from None
    if not isinstance(v, dict) or not isinstance(v.get("log"), list) or not v["log"]:
        raise ValueError("천봉 JSON의 log 데이터가 없습니다.")
    if len(v["log"]) > 120 or len(json.dumps(v, ensure_ascii=False)) > MAX_JSON:
        raise ValueError("패보가 너무 큽니다.")
    for r in v["log"]:
        if not isinstance(r, list) or len(r) < 17 or not isinstance(r[0], list) or not isinstance(r[16], list):
            raise ValueError("국별 기록이 올바르지 않습니다.")
    return v


def _converter():
    """Lazy import so the UI + JSON-file flow can be tested offline."""
    from paipu_vendor.mahjong_url_parser.urls import parse_replay_url
    from majsoul_client import fetch_record
    from tensoul.downloader import MajsoulPaipuDownloader
    return parse_replay_url, fetch_record, MajsoulPaipuDownloader


def package_ready() -> bool:
    try:
        _converter()
        return True
    except ImportError:
        return False


def _cleanup():
    now = time.monotonic()
    for sid, s in list(sessions.items()):
        if now - s.last_active > TTL:
            sessions.pop(sid, None)
    if len(sessions) > SESSION_LIMIT:
        for sid in sorted(sessions, key=lambda k: sessions[k].last_active)[:len(sessions) - SESSION_LIMIT]:
            sessions.pop(sid, None)
    for key, marks in list(auth_attempts.items()):
        marks[:] = [x for x in marks if now - x < 3600]
        if not marks:
            auth_attempts.pop(key, None)


def _throttle(key: str, limit: int = 4, duration: int = 900):
    now = time.monotonic()
    with lock:
        _cleanup()
        if key not in auth_attempts and len(auth_attempts) >= 4096:
            raise RateLimited('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.')
        marks = auth_attempts.setdefault(key, [])
        marks[:] = [x for x in marks if now - x < duration]
        if len(marks) >= limit:
            raise RateLimited("인증 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.")
        marks.append(now)


def fetch_from_mahjongsoul(text: str, session: Session, account=None) -> dict:
    account = account or service_account
    _converter()
    from paipu_vendor.mahjong_url_parser.urls import parse_replay_url
    from paipu_vendor.mahjong_url_parser.sources.yostar import YostarSession
    from regional_auth import regional_client
    from majsoul_client import fetch_record
    reference = parse_replay_url(extract_share_url(text))
    shared = account.owns(session)
    async def work():
        if shared and not account.owns(session):
            raise ValueError('공용 계정이 갱신되었습니다. 다시 조회해 주세요.')
        fresh = bool(session.fresh_token_at and time.monotonic() - session.fresh_token_at < 300)
        if fresh:
            sdk = YostarSession(session.uid, session.token, session.device_id)
        else:
            sdk = await regional_client(session.region, session.device_id).refresh(session.uid, session.token)
        # Persist a rotated SDK token even when game authentication fails.
        with lock:
            session.uid, session.token, session.device_id = sdk.uid, sdk.token, sdk.device_id
            if not fresh:
                session.fresh_token_at = time.monotonic()
                session.game_verified = False
        if not fresh and account.owns(session):
            try:
                account.save(session)
            except (VaultUnavailable, VaultCorrupt, VaultBusy, AccountChanged):
                # Never proceed with an uncommitted rotation or treat it as fresh.
                session.fresh_token_at = 0
                session.game_verified = False
                account.storage_error = True
                raise
        payload = await fetch_record(reference.replay_id, sdk, session.region, connections=game_connections)
        with lock:
            session.game_verified = True
        return check_tenhou(payload)
    async def guarded():
        # Acquire/reuse the thread-local DB connection on the same thread as
        # token writes. Holding it in the HTTP thread would deadlock this loop.
        if not session.operation.acquire(timeout=5 if shared else 0):
            raise ValueError("같은 계정의 패보를 조회하고 있습니다. 완료 후 다시 시도해 주세요.")
        try:
            with account.vault_lock() if shared else nullcontext():
                if shared:
                    try:
                        account.restore()
                    except (VaultUnavailable, VaultCorrupt):
                        account.storage_error = True
                        raise
                    if not account.owns(session) or not session.token:
                        from paipu_vendor.mahjong_url_parser.models import AuthenticationRequired
                        raise AuthenticationRequired(session.region)
                try:
                    return await asyncio.wait_for(work(), timeout=100)
                except Exception as exc:
                    if type(exc).__name__ == 'VerificationCodeRequired':
                        account.invalidate(session)
                        session.uid, session.token, session.game_verified = '', '', False
                    raise
        finally:
            session.operation.release()
    return game_runtime.run(guarded())


def public_fetch_error(error: Exception) -> tuple[int, dict]:
    if isinstance(error, MaintenanceMode):
        return 503, MAINTENANCE_ERROR
    if isinstance(error,ReplayLimited):
        messages = {'SERVER_CONGESTED': CONGESTION_MESSAGE, 'OPERATOR_REPLAY_PAUSED': OPERATOR_PAUSE_MESSAGE,
                    'OPERATOR_REPLAY_INTERVAL': '설정된 신규 조회 간격이 아직 지나지 않았습니다.'}
        return error.status, {'code':error.code,'retry_after':error.retry_after,
            'retry_at':time.time()+error.retry_after,
            'error':messages.get(error.code, '요청이 많습니다. 안내된 시간 후 다시 시도해 주세요.')}
    if isinstance(error, AccountsCooling):
        return 429, {'code':'UPSTREAM_REPLAY_LIMITED', 'retry_after':error.retry_after,
                     'error':'조회 계정이 쉬는 중입니다. 대기 후 다시 시도해 주세요.'}
    if type(error).__name__ == 'YostarResponseError':
        info = sdk_diagnostics.failure(error) or {}
        message = 'Yostar 인증 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.'
        if info.get('upstream_status') == 403:
            message = 'Yostar가 서버의 인증 요청을 거부했습니다. 계정 재인증은 보류해 주세요.'
        elif info.get('upstream_status') == 429:
            message = 'Yostar에서 인증 요청 횟수를 제한했습니다. 재전송은 잠시 멈춰 주세요.'
        return 502, {'code': 'SDK_RESPONSE_ERROR', **info, 'error': message}
    if type(error).__name__ == 'YostarApiError' and error.code == 300200:
        return 503, {'code':'SDK_PROJECT_CONFIG_ERROR', 'server_code':300200,
                     'stage':getattr(error, 'stage', 'sdk'),
                     'error':'Yostar 인증 서비스의 프로젝트 설정이 올바르지 않습니다. 운영자 점검이 필요합니다.'}
    if type(error).__name__ == 'YostarApiError':
        return 502, {'code': 'SDK_REFRESH_REJECTED', **(sdk_diagnostics.failure(error, 'sdk_refresh') or {}),
                     'error': 'Yostar가 저장된 세션의 자동 인증을 거부했습니다. 인증 정보는 보존했습니다. 잠시 후 다시 시도하고, 계속 실패하면 운영자 설정에서 이메일 재인증해 주세요.'}
    if type(error).__name__ == 'GameError':
        stage, code = error.stage, error.code
        message = {
            'oauth_auth': '게임 서버가 Yostar 세션을 거부했습니다. 해당 계정의 인증 지역과 세션을 확인해야 합니다.',
            'oauth_check': '게임 서버 OAuth 세션 확인에 실패했습니다.',
            'oauth_login': '게임 계정 로그인에 실패했습니다.',
            'client_version': '공식 작혼 리소스 배포에서 현재 클라이언트 버전을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
            'account_unbound': '이 Yostar 인증 지역에 연결된 작혼 계정이 없습니다. 공식 작혼에서 계정 연결을 확인해 주세요.',
            'conversion': '패보는 받았지만 천봉 JSON 변환 검증에 실패했습니다.',
            'fetch_record': '작혼 서버에서 해당 패보를 읽지 못했습니다.',
        }.get(stage, '작혼 서버 연결 또는 패보 응답 검증에 실패했습니다.')
        if code == 151:
            message = '게임 서버가 클라이언트 프로토콜 또는 버전을 거부했습니다. 서버 측 점검이 필요합니다.'
        return 502, {'code': 'GAME_' + stage.upper(), 'stage': stage,
                     'server_code': code, 'error': message + (f' (코드 {code})' if code else '')}
    detail = str(error)
    if type(error).__name__ == 'ReplayNotFoundError':
        return 404, {'code':'REPLAY_NOT_FOUND',
                     'error':'이 서버에서 패보를 찾지 못했습니다. 공유 링크와 서버 지역을 확인해 주세요.'}
    if '尚未绑定' in detail or '未绑定雀魂账号' in detail:
        return 403, {'code':'GAME_ACCOUNT_UNBOUND',
                     'error':'해당 인증 지역의 Yostar 계정에 작혼 게임 계정이 연결되지 않았다는 응답입니다. 한국/일본/영문 로그인 지역을 확인해 주세요.'}
    if 'OAuth2' in detail or '雀魂登录失败' in detail or '登录未返回' in detail:
        import re as _re
        match = _re.search(r'(?:代码|code)\s*(\d+)', detail)
        code = match.group(1) if match else 'unknown'
        # 151 commonly means client protocol/version mismatch, not bad credentials.
        if code == '151':
            return 502, {'code':'GAME_PROTOCOL_MISMATCH', 'stage':'oauth',
                         'error':'게임 서버가 로그인 프로토콜 또는 버전을 거부했습니다 (151). 이메일 재인증보다 서버 코드 업데이트가 필요합니다.'}
        return 502, {'code':'GAME_OAUTH_FAILED', 'stage':'oauth',
                     'error':f'작혼 게임 서버 OAuth 단계에서 코드 {code}을 반환했습니다. 인증 지역·토큰 또는 프로토콜이 일치하지 않을 수 있습니다.'}
    if '게임 게이트웨이' in detail or '连接' in detail or '초기화' in detail:
        return 503, {'code':'GAME_GATEWAY_ERROR', 'stage':'connect',
                     'error':'작혼 게임 서버 연결 또는 연결 초기화 실패입니다. 네트워크/프로토콜 상태를 확인해야 합니다.'}
    if '转换' in detail or '校验' in detail:
        return 502, {'code':'CONVERSION_FAILED', 'stage':'convert',
                     'error':'서버가 패보를 받았지만 JSON 변환에 실패했습니다.'}
    if type(error).__name__ in ('AuthenticationRequired', 'VerificationCodeRequired'):
        return 401, {'code':'SDK_SESSION_EXPIRED', 'needs_auth':True,
                     'error':'인증 세션이 만료됐습니다. Yostar 인증을 다시 진행해 주세요.'}
    return 502, {'code':'REPLAY_FETCH_FAILED',
                 'error':f'패보 조회에 실패했습니다 (유형 {type(error).__name__}). 서버 로그의 오류 분류를 확인해 주세요.'}


def operator_replay_test(text):
    """Run one real lookup without reading/writing a replay cache or retrying."""
    url = extract_share_url(text)
    if urlsplit(url).hostname in ('game.maj-soul.com', 'game.maj-soul.net'):
        raise ValueError('중국 서버 링크는 별도의 중국 서버 계정 인증이 필요합니다.')
    if not operator_replay_lock.acquire(blocking=False):
        return 409, {'ok': False, 'code': 'OPERATOR_REPLAY_BUSY',
                     'error': '운영자 패보 테스트가 진행 중입니다.'}
    started, slot = time.monotonic(), None

    def fetch(url, session, account):
        nonlocal slot
        slot = int(account.vault.slot)
        return fetch_from_mahjongsoul(url, session, account)

    try:
        result, _ = replay_admission.run(
            ('operator-replay-test', secrets.token_urlsafe(18)), 'operator-replay-test',
            lambda: service_pool.fetch(url, fetch, operator_check=True),
            charge=False, read_cache=False, write_cache=False)
        return 200, {'ok': True, 'account_slot': slot, 'rounds': len(result['log']),
                     'replay': result, 'elapsed_ms': round((time.monotonic()-started)*1000)}
    except Exception as error:
        if isinstance(error, (VaultBusy, VaultUnavailable, VaultCorrupt, AccountChanged)):
            raise
        if isinstance(error, TimeoutError):
            status, data = 504, {'code': 'OPERATOR_REPLAY_TIMEOUT',
                'error': '작혼 서버 응답 시간 초과입니다. 잠시 후 다시 시도해 주세요.'}
        elif getattr(error, 'stage', None) == 'fetch_record' and getattr(error, 'code', None) == 540:
            if getattr(error, 'circuit_open', False):
                status, data = public_fetch_error(ReplayLimited('SERVER_CONGESTED', error.global_retry_after, 503))
            else:
                status, data = 429, {'code': 'UPSTREAM_REPLAY_LIMITED', 'retry_after': error.retry_after,
                    'error': '작혼의 패보 조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'}
            data.update(stage='fetch_record', server_code=540)
        elif slot is None and type(error).__name__ == 'AuthenticationRequired':
            status, data = 401, {'code': 'NO_READY_REPLAY_ACCOUNT', 'error': '조회에 사용할 수 있는 계정이 없습니다.'}
        else:
            status, data = public_fetch_error(error)
        return status, {**data, 'ok': False, 'account_slot': slot,
                        'elapsed_ms': round((time.monotonic()-started)*1000)}
    finally:
        operator_replay_lock.release()


replay_queue = ReplayQueue(replay_admission, public_fetch_error,
                           spacing=MIN_INTERVAL,
                           max_pending=30,max_wait=600,
                           metadata=lambda:{'account_slot':service_pool.active_slot or service_pool.last_slot},
                           max_account_attempts=len(service_pool.accounts))

class PublicServiceStatus:
    """Request-driven, bounded shared status reads; never an upstream probe."""
    def __init__(self):
        self.lock = threading.Lock()
        self.until = 0
        self.checked_at = None
        self.available = False
        self.reason = None

    def invalidate(self):
        with self.lock:
            self.checked_at = None

    def read(self):
        import math
        with self.lock:
            now = time.monotonic()
            if self.checked_at is None or now - self.checked_at >= 15:
                try:
                    if replay_admission.durable:
                        snapshot = replay_admission.durable.public_status()
                    else:
                        with replay_admission.lock:
                            remaining = max(0, replay_admission.policy_state['circuit_until'] - replay_admission.clock())
                        snapshot = {'retry_after': remaining}
                    self.until = now + max(0, float(snapshot['retry_after']))
                    self.reason = snapshot.get('pause_reason')
                    self.available = True
                except (VaultUnavailable, VaultBusy, VaultCorrupt):
                    self.available = False
                self.checked_at = now
            remaining = max(0, math.ceil(self.until - now))
            return self.available, {'paused': remaining > 0, 'retry_after': remaining,
                **({'pause_reason': self.reason} if remaining and self.reason else {})}


public_service_status = PublicServiceStatus()


class Handler(SimpleHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def version_string(self):
        return 'PAIPU SELECT'

    def _frontend_allowed(self):
        return (not PRIVATE_ACCESS and self.headers.get("Origin") == "https://paipu-select-web.onrender.com"
                and urlsplit(self.path).path in ("/api/health", "/api/service/status", "/api/auth/status",
                                                "/api/convert", "/api/convert/status", MORTAL_IMPORT_PATH))

    def do_OPTIONS(self):
        method = self.headers.get("Access-Control-Request-Method", "")
        requested = {v.strip().lower() for v in self.headers.get("Access-Control-Request-Headers", "").split(",") if v.strip()}
        allowed_method = "POST" if urlsplit(self.path).path in ("/api/convert", MORTAL_IMPORT_PATH) else "GET"
        if not self._frontend_allowed() or method != allowed_method or not requested <= {"content-type", "x-paipu-visitor"}:
            return self.json_reply(403, {"error":"요청 출처가 허용되지 않았습니다."})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", allowed_method)
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Paipu-Visitor")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def end_headers(self):
        if self._frontend_allowed():
            self.send_header("Access-Control-Allow-Origin", "https://paipu-select-web.onrender.com")
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Expose-Headers", "X-Paipu-Visitor, X-Paipu-Account-Slot, X-Paipu-Cache, Retry-After")
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
        if urlsplit(self.path).path == '/assets/favicon.svg':
            # This immutable SVG embeds the existing mascot as a data image.
            # Permit only that image; scripts, network requests and forms stay
            # disabled. HTML/API responses retain their stricter image policy.
            policy = "default-src 'none'; img-src data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'"
        else:
            policy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"
        if urlsplit(self.path).path in ('/', '/index.html'):
            policy = policy.replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';")
        if not PRIVATE_ACCESS and urlsplit(self.path).path in ('/', '/index.html') and parse_qs(urlsplit(self.path).query).get('setup') != ['1']:
            policy = policy.replace("connect-src 'self';", "connect-src 'self' https://mjai.ekyu.moe/report/ https://gh.ekyu.moe;")
        self.send_header('Content-Security-Policy', policy)
        if os.getenv('PUBLIC_HTTPS') == '1':
            self.send_header('Strict-Transport-Security', 'max-age=15552000')
        super().end_headers()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def log_message(self, format, *args):
        # Don't put OTP, e-mail or replay URL in logs.
        print('request', self.command, urlsplit(self.path).path)

    def json_reply(self, status: int, value: dict, *, sid: str | None = None, headers=None):
        raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store, private')
        if sid:
            secure = ('Secure; ' if self.headers.get('X-Forwarded-Proto') == 'https'
                      or os.getenv('PUBLIC_HTTPS') == '1' else '')
            self.send_header('Set-Cookie', f'{COOKIE_NAME}={sid}; Path=/; HttpOnly; {secure}SameSite=Lax; Max-Age={TTL}')
        visitor = getattr(self, 'new_visitor_cookie', None)
        if visitor:
            if self._frontend_allowed():
                self.send_header('X-Paipu-Visitor', visitor)
            secure = 'Secure; ' if os.getenv('PUBLIC_HTTPS') == '1' else ''
            self.send_header('Set-Cookie', f'{VISITOR_COOKIE}={visitor}; Path=/; HttpOnly; {secure}SameSite=Lax; Max-Age=86400')
        for name, value in (headers or {}).items():
            self.send_header(name, str(value))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(raw)

    def _visitor(self):
        if getattr(self, 'access_id', None):
            return 'access-' + self.access_id
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
            token = cookie[VISITOR_COOKIE].value if VISITOR_COOKIE in cookie else ''
        except Exception:
            token = ''
        if self._frontend_allowed():
            token = self.headers.get('X-Paipu-Visitor', '')
        identifier, _, signature = token.partition('.')
        if re.fullmatch(r'[A-Za-z0-9_-]{24}', identifier) and re.fullmatch(r'[0-9a-f]{32}', signature):
            expected = hmac.new(VISITOR_SIGNING_KEY, identifier.encode(), hashlib.sha256).hexdigest()[:32]
            if secrets.compare_digest(expected, signature):
                return identifier
        identifier = secrets.token_urlsafe(18)
        signature = hmac.new(VISITOR_SIGNING_KEY, identifier.encode(), hashlib.sha256).hexdigest()[:32]
        self.new_visitor_cookie = identifier+'.'+signature
        return identifier

    def _get_session(self, create=False):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
            sid = cookie[COOKIE_NAME].value if COOKIE_NAME in cookie else ''
        except Exception:
            sid = ''
        with lock:
            _cleanup()
            s = sessions.get(sid)
            if s and time.monotonic() - s.last_active <= TTL:
                s.last_active = time.monotonic()
                return sid, s
            if create:
                sid = secrets.token_urlsafe(32)
                sessions[sid] = Session(created=time.monotonic(), last_active=time.monotonic())
                return sid, sessions[sid]
        return None, None

    def _read_request(self):
        frontend = self._frontend_allowed() and urlsplit(self.path).path in ('/api/convert', MORTAL_IMPORT_PATH)
        if self.headers.get('Sec-Fetch-Site') == 'cross-site' and not frontend:
            raise ValueError('요청 출처가 허용되지 않았습니다.')
        origin = self.headers.get('Origin')
        host = self.headers.get('Host', '')
        if origin and not frontend:
            u = urlsplit(origin)
            if (u.netloc != host or u.scheme not in ('https', 'http') or
                    (os.getenv('PUBLIC_HTTPS') == '1' and u.scheme != 'https')):
                raise ValueError('요청 출처가 허용되지 않았습니다.')
        if self.headers.get('Content-Type', '').split(';', 1)[0].strip().lower() != 'application/json':
            raise ValueError('JSON 요청만 지원합니다.')
        if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', [])) != 1:
            raise ValueError('잘못된 요청 길이입니다.')
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError as exc:
            raise ValueError('잘못된 요청 길이입니다.') from exc
        if not 0 < length <= 16384:
            raise ValueError('요청이 너무 큽니다.')
        value = json.loads(self.rfile.read(length))
        if not isinstance(value, dict):
            raise ValueError('요청은 JSON 객체여야 합니다.')
        return value

    def _operator_required(self):
        return bool(service_pool.registry or service_account.configured or OPERATOR_KEY)

    def _operator_authorized(self, *, required=False):
        if not required and not self._operator_required():
            return True
        values = self.headers.get_all('X-Paipu-Operator-Key', [])
        supplied = values[0] if len(values) == 1 else ''
        return bool(32 <= len(OPERATOR_KEY) <= 128 and len(supplied) <= 128 and
                    secrets.compare_digest(supplied.encode('utf-8'), OPERATOR_KEY.encode('utf-8')))

    def _has_access(self):
        if not PRIVATE_ACCESS:
            return True
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
            token = cookie[ACCESS_COOKIE].value if ACCESS_COOKIE in cookie else ''
            self.access_id = private_access.session_id(token)
        except (CookieError, ValueError):
            return False
        return self.access_id is not None

    def _log_in(self, body):
        if not PRIVATE_ACCESS or not private_access.configured:
            return self.json_reply(503, {'error': '입장이 아직 준비되지 않았습니다.'})
        if self._has_access():
            return self.json_reply(200, {'ok': True})
        try:
            token = private_access.log_in(body.get('password'))
        except AccessRateLimited as limited:
            return self.json_reply(429, {'error': f'{limited.retry_after}초 후 다시 시도해 주세요.'},
                                   headers={'Retry-After': limited.retry_after})
        if not token:
            return self.json_reply(403, {'error': '비밀번호가 맞지 않습니다.'})
        secure = 'Secure; ' if os.getenv('PUBLIC_HTTPS') == '1' else ''
        cookie = f'{ACCESS_COOKIE}={token}; Path=/; HttpOnly; {secure}SameSite=Lax; Max-Age={SESSION_LIFETIME}'
        return self.json_reply(200, {'ok': True}, headers={'Set-Cookie': cookie})

    def _serve_index(self, path, query, *, send_body=True):
        if path == LEGACY_REPLAY_PATH:
            self.send_response(303)
            self.send_header('Location', '/')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', '0')
            return self.end_headers()
        params = parse_qs(query)
        setup = params.get('setup') == ['1']
        mortal = params.get('source') == ['mortal']
        if PRIVATE_ACCESS and not setup and not mortal:
            return self._serve_page('index.html', scope='public', send_body=send_body)
        page = 'maintenance.html' if not (PRIVATE_ACCESS or setup or mortal) and maintenance_enabled() else 'index.html'
        return self._serve_page(page, scope='operator' if setup else '', send_body=send_body)

    def _serve_page(self, page, *, scope='', send_body=True):
        html = (PUBLIC / page).read_text(encoding='utf-8')
        html = html.replace('<html lang="ko"', f'<html lang="ko" data-provider="{REPLAY_PROVIDER}"', 1)
        if PRIVATE_ACCESS:
            html = html.replace('<html lang="ko"', f'<html lang="ko" data-private-access="true" data-replay-scope="{scope}"', 1)
        if mortal_importer.available():
            html = html.replace('data-mortal-remote="paused"', 'data-mortal-remote="ready"')
        for name in ('app.js', 'backend.js', 'clipboard.js', 'service-status.js', 'operator-dashboard.js',
                     'converter.js', 'mortal-classic.js', 'mortal-import.js', 'mortal-home.js', 'link-utils.js',
                     'i18n.js', 'styles.css', 'epsilon-jsonl.js', 'usage.js'):
            html = html.replace(f'./{name}"', f'./{name}?v={BUILD}"')
        raw = html.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store, private' if PRIVATE_ACCESS else 'no-store')
        if scope == 'operator':
            self.send_header('X-Robots-Tag', 'noindex, nofollow')
        self.end_headers()
        if send_body:
            self.wfile.write(raw)

    def do_HEAD(self):
        # HEAD must enforce the same public file boundary as GET.
        request_url = urlsplit(self.path)
        path = request_url.path
        if path == '/api/health':
            return self.do_GET()
        if path in ('/', '/index.html', LEGACY_REPLAY_PATH):
            return self._serve_index(path, request_url.query, send_body=False)
        if path not in STATIC_PATHS:
            self.send_error(404)
            return
        target = (PUBLIC / (path.lstrip('/') or 'index.html')).resolve()
        if not target.is_relative_to(PUBLIC.resolve()) or not target.is_file():
            self.send_error(404)
            return
        return super().do_HEAD()

    def do_GET(self):
        if urlsplit(self.path).path == '/api/service/status':
            if maintenance_enabled():
                return self.json_reply(200, {'maintenance':True, 'paused':True, 'retry_after':0})
            available, data = public_service_status.read()
            if not available:
                return self.json_reply(503, {'code': 'SERVICE_STATUS_UNAVAILABLE'})
            return self.json_reply(200, data)
        if urlsplit(self.path).path == '/api/convert/status':
            if REPLAY_PROVIDER != 'direct' and not self._has_access():
                return self.json_reply(401, ACCESS_REQUIRED)
            if maintenance_enabled():
                return self.json_reply(503, MAINTENANCE_ERROR)
            ticket = parse_qs(urlsplit(self.path).query).get('job', [''])[0]
            if not re.fullmatch(r'[A-Za-z0-9_-]{32}', ticket):
                return self.json_reply(404, {'code':'REPLAY_QUEUE_EXPIRED', 'error':'없는 대기 요청입니다.'})
            status, data = replay_queue.status(ticket, self._visitor())
            headers = {'X-Paipu-Source': 'direct'}
            if 'retry_after' in data:
                headers['Retry-After'] = data['retry_after']
            slot = replay_queue.ticket_metadata(ticket, self._visitor()).get('account_slot')
            if slot:
                headers['X-Paipu-Account-Slot'] = slot
            return self.json_reply(status, data, headers=headers)
        if urlsplit(self.path).path == '/api/health':
            from version_resolver import status as version_status
            self.json_reply(200, {'status': 'ok', 'kr_fetch_available': package_ready(),
                                  'url_fetch_available': package_ready(),
                                  'version': VERSION, 'replay_provider': REPLAY_PROVIDER,
                                  'private_access': PRIVATE_ACCESS,
                                  'mortal_link_import_available': mortal_importer.available(),
                                  # Render probes this route even without a visitor.
                                  # Use /api/service/status for the authoritative mode.
                                  'maintenance': service_mode.enabled if service_mode else MAINTENANCE,
                                  'operator_controls': service_pool.registry is not None,
                                  'game_connection_reuse': game_connections.stats(),
                                  'sdk_refresh_reuse_seconds': 300,
                                  'replay_cache_storage': 'encrypted_postgres' if replay_admission.durable else 'memory',
                                  'replay_limit_persistent': replay_admission.durable is not None,
                                  'operator_bulk_email_enrollment': True,
                                  'replay_limit_per_minute': PER_MINUTE, 'replay_queue_enabled': REPLAY_QUEUE_ENABLED,
                                  'replay_min_interval_seconds': MIN_INTERVAL,
                                  'replay_account_rest_seconds': ACCOUNT_REST,
                                  'replay_circuit_rest_seconds': CIRCUIT_REST,
                                  'replay_circuit_locked_accounts':LOCKED_THRESHOLD,
                                  'replay_account_capacity': MAX_ACCOUNTS,
                                  'replay_account_rotation': 'remaining_budget' if service_pool.load_control else 'round_robin',
                                  'replay_load_control': {'enabled':service_pool.load_control,'account_min_gap_seconds':400,
                                      'short_window_seconds':600,'short_limit':2,
                                      'long_window_seconds':21600,'long_limit':18,
                                      'base_refill_seconds':1200,'account_recovery':'normal_after_real_success',
                                      'policy_is_provider_quota':False},
                                  'replay_max_account_attempts': replay_queue.max_account_attempts,
                                  'replay_queue_capacity': replay_queue.max_pending,
                                  'build_commit': BUILD,
                                  'gateway_probe': gateway_probe,
                                  'resolved_versions': version_status(),
                                  'auth_protocol': 'yostar-21-22-23-live-resource',
                                  'converter_installed': package_ready()})
            if 'uptimerobot' in self.headers.get('User-Agent', '').lower():
                print('health check uptimerobot', self.command, flush=True)
            return
        if urlsplit(self.path).path == '/api/auth/status':
            _, s = self._get_session()
            managed = service_pool.registry is not None
            flags = service_pool.flags()
            self.json_reply(200, {'authenticated': bool(not managed and s and s.uid and s.token),
                                  'email': s.email if not managed and s and s.uid else '',
                                  'region': s.region if not managed and s and s.uid else 'kr',
                                  'game_authenticated': bool(not managed and s and s.game_verified),
                                  'operator_auth_required': self._operator_required(),
                                  'operator_manages_accounts': managed,
                                  **service_account.status(), **flags,
                                  **({'shared_configured': True, 'shared_accounts': []} if managed else {})})
            return
        request_url = urlsplit(self.path)
        self.path = request_url.path
        if self.path in ('/', '/index.html', LEGACY_REPLAY_PATH):
            # A cached script from the previous deploy must not silently hide a
            # newly configured authentication mode. Bind assets to this build.
            return self._serve_index(self.path, request_url.query)
        if self.path not in STATIC_PATHS:
            return self.json_reply(404, {'error': '없는 경로입니다.'})
        path = (PUBLIC / self.path.lstrip('/')).resolve()
        if not path.is_relative_to(PUBLIC.resolve()) or not path.is_file():
            return self.json_reply(404, {'error': '없는 경로입니다.'})
        return super().do_GET()

    def do_POST(self):
        action = urlsplit(self.path).path
        if action == REPORT_IMPORT_PATH and not PRIVATE_ACCESS:
            return self.json_reply(404, {'error': '없는 API입니다.'})
        if action == MORTAL_IMPORT_PATH and not self._has_access():
            return self.json_reply(401, ACCESS_REQUIRED)
        if action == '/api/convert' and REPLAY_PROVIDER == 'direct' and maintenance_enabled():
            return self.json_reply(503, MAINTENANCE_ERROR)
        operator_action = action.startswith('/api/operator/')
        managed = service_pool.registry is not None
        s = None
        held_operation = None
        auth_slot = None
        def auth_reply(status, data, **kwargs):
            # Once an authentication response becomes visible to the browser,
            # the next action must see the committed state and an unlocked session.
            nonlocal held_operation
            if held_operation is not None:
                held_operation.release()
                held_operation = None
            return self.json_reply(status, data, **kwargs)
        if action not in ('/api/auth/send-code', '/api/auth/verify', '/api/auth/logout', '/api/auth/accounts',
                          '/api/operator/mode', '/api/operator/accounts/add', '/api/operator/accounts/delete',
                          '/api/operator/replay-test', '/api/operator/replay-limits', '/api/operator/usage',
                          '/api/usage/event',
                          '/api/access/login', '/api/convert', MORTAL_IMPORT_PATH, REPORT_IMPORT_PATH):
            return self.json_reply(404, {'error': '없는 API입니다.'})
        try:
            body = self._read_request()
            if action in ('/api/usage/event', '/api/operator/usage'):
                if operator_action and not self._operator_authorized(required=True):
                    return self.json_reply(403, {'code': 'OPERATOR_AUTH_REQUIRED',
                                                 'error': '운영자 인증키가 필요합니다.'})
                if daily_usage is None:
                    return self.json_reply(503, {'error': '이용 통계 저장소가 설정되지 않았습니다.'})
                try:
                    if operator_action:
                        report = daily_usage.today()
                        if isinstance(report, dict) and 'totals' in report and 'history' in report:
                            import account_usage
                            saved_usage, now_ts = (
                                service_pool.read_usage_snapshot()
                                if hasattr(service_pool, 'read_usage_snapshot')
                                else (None, time.time())
                            )
                            if saved_usage is not None:
                                report = account_usage.merge_with_site_usage(report, saved_usage, now_ts)
                        return self.json_reply(200, report)
                    _throttle('usage:events', 360, 60)
                    daily_usage.record(body)
                except (VaultBusy, VaultUnavailable) as error:
                    return self.json_reply(503, {'error': str(error)})
                return self.json_reply(200, {'ok': True})
            if action == '/api/access/login':
                return self._log_in(body)
            if action == REPORT_IMPORT_PATH:
                return self.json_reply(200, {'record': report_importer.load(body.get('url'))})
            if REPLAY_PROVIDER == 'ricochet' and action == '/api/convert':
                url = extract_share_url(body.get('url'))
                return self.json_reply(200, report_importer.load_majsoul(url),
                                       headers={'X-Paipu-Source': 'ricochet'})
            if action == MORTAL_IMPORT_PATH:
                try:
                    record = mortal_importer.load(body.get('report'))
                    return self.json_reply(200, {'record': record})
                except MortalImportError as exc:
                    headers = {'Retry-After': exc.retry_after} if exc.retry_after else None
                    return self.json_reply(exc.status, exc.payload(), headers=headers)
            if (operator_action or action.startswith('/api/auth/')) and not self._operator_authorized(required=operator_action):
                return self.json_reply(403, {'code': 'OPERATOR_AUTH_REQUIRED',
                    'error': '공용 계정의 인증 설정에는 운영자 인증키가 필요합니다.'})
            if operator_action:
                if not managed or service_mode is None:
                    return self.json_reply(503, {'code':'OPERATOR_STORAGE_REQUIRED',
                        'error':'운영 설정을 변경하려면 암호화된 DB 저장소가 필요합니다.'})
                if action == '/api/operator/replay-test':
                    status, data = operator_replay_test(body.get('url'))
                    headers = {'Retry-After': data['retry_after']} if data.get('retry_after') else None
                    return self.json_reply(status, data, headers=headers)
                if action == '/api/operator/replay-limits':
                    if not replay_admission.durable:
                        raise VaultUnavailable('조회 설정을 변경하려면 DB 저장소가 필요합니다.')
                    operation = body.get('action')
                    with operator_limit_lock:
                        limits = replay_admission.durable.edit_controls(operation, body.get('seconds'))
                        if operation == 'interval':
                            replay_queue.reset_operator_interval()
                        if operation == 'pause':
                            status, error = public_fetch_error(
                                ReplayLimited('OPERATOR_REPLAY_PAUSED', limits['manual_retry_after'], 503))
                            replay_queue.cancel_pending(status, error)
                        public_service_status.invalidate()
                    return self.json_reply(200, {'ok':True, 'operator_limits':limits})
                if action == '/api/operator/mode':
                    enabled = body.get('maintenance')
                    service_mode.set(enabled)
                    if enabled:
                        replay_queue.cancel_pending(503, MAINTENANCE_ERROR)
                    return self.json_reply(200, {'ok': True, 'maintenance': enabled})
                if action == '/api/operator/accounts/add':
                    slot = service_pool.edit_registry('add', email=body.get('email'), region=body.get('region'))
                else:
                    slot = service_pool.edit_registry('delete', slot=body.get('slot'), revision=body.get('revision'))
                return self.json_reply(200, {'ok': True, 'slot': slot})
            if action == '/api/auth/accounts':
                from version_resolver import status as version_status
                return self.json_reply(200, {**service_pool.operator_status(),
                    'replay_provider': REPLAY_PROVIDER,
                    'game_connection_reuse': game_connections.stats(),
                    'resolved_versions': version_status(),
                    'replay_cache_storage': 'encrypted_postgres' if replay_admission.durable else 'memory',
                    'version': VERSION, 'build_commit': BUILD,
                    'limit_per_minute':PER_MINUTE, 'queue_enabled':REPLAY_QUEUE_ENABLED,
                    'protection':replay_admission.durable.policy() if replay_admission.durable else {
                        'paused':replay_admission.policy_state['circuit_until']>replay_admission.clock(),
                        'retry_after':max(0,int(replay_admission.policy_state['circuit_until']-replay_admission.clock()))}})
            if action == '/api/auth/send-code':
                use_service = body.get('service_account') is True
                if managed and not use_service:
                    raise ValueError('등록할 조회 계정을 선택해 주세요.')
                if use_service and not (managed or service_account.configured):
                    raise ValueError('공용 계정이 설정되지 않았습니다.')
                selected_account = service_pool.registration_account(body.get('account_slot', 1), refresh=True) if use_service else service_account
                if use_service:
                    auth_slot = body.get('account_slot', 1)
                revision = selected_account.vault.spec.revision if managed else None
                if managed and body.get('revision') != revision:
                    raise AccountChanged('계정 목록이 변경되었습니다. 새로고침 후 다시 선택해 주세요.')
                email = selected_account.email if use_service else str(body.get('email', '')).strip().lower()
                region = selected_account.region if use_service else str(body.get('region', 'kr')).lower()
                if region not in ('kr','jp','en'):
                    raise ValueError('인증 지역은 한국/일본/영문 중 선택해 주세요.')
                if not EMAIL.fullmatch(email) or len(email) > 254:
                    raise ValueError('올바른 Yostar 로그인 이메일을 입력해 주세요.')
                if not package_ready():
                    return self.json_reply(503, {'error': '서버 변환 라이브러리가 설치되지 않았습니다.'})
                sid, s = self._get_session(create=True)
                if not s.operation.acquire(blocking=False):
                    raise ValueError('인증 처리가 진행 중입니다. 잠시 후 다시 시도해 주세요.')
                held_operation = s.operation
                # Configured service enrollment already passed operator-key
                # verification and resolves its address from the server config.
                # Local mail caps must not block bulk enrollment/retries. The
                # provider can still reject a request under its own policy.
                if not use_service:
                    if s.code_sent and time.monotonic() - s.code_sent < 60:
                        raise ValueError('인증 메일 재전송은 60초 후 가능합니다.')
                    _throttle('email:' + email, 4, 3600)
                    _throttle('ip:' + self.client_address[0], 10, 3600)
                # Once a new delivery is attempted, a previous slot's OTP must
                # not be exchangeable through this browser if the send fails.
                # Keep the separate resend timestamp and saved game sessions.
                s.pending_code = False
                s.pending_slot, s.pending_revision = None, None
                _converter()
                from regional_auth import regional_client
                client = regional_client(region, s.device_id if (s.email, s.region) == (email, region) else '')
                with selected_account.vault_lock() if managed else nullcontext():
                    if managed:
                        selected_account.vault.load()  # Refuse to send to a removed or replaced slot.
                    asyncio.run(asyncio.wait_for(client.send_email_code(email), timeout=40))
                device = client.device_id
                with lock:
                    s.email, s.device_id, s.region, s.code_sent = email, device, region, time.monotonic()
                    s.pending_code = True
                    s.pending_slot, s.pending_revision = auth_slot, revision
                    s.uid, s.token = "", ""
                    s.fresh_token_at = 0
                    s.game_verified = False
                return auth_reply(200, {'ok': True, 'message': 'Yostar 인증 메일을 보냈습니다.'}, sid=sid)

            sid, s = self._get_session()
            if action == '/api/convert':
                status, result, headers = direct_replay(
                    extract_share_url(body.get('url')), s, self._visitor, pool=service_pool,
                    service_account=service_account, queue=replay_queue if REPLAY_QUEUE_ENABLED else None,
                    admission=replay_admission, fetch=fetch_from_mahjongsoul)
                return self.json_reply(status, result, headers={'X-Paipu-Source': 'direct', **headers})
            if not s:
                return self.json_reply(401, {'error': 'Yostar 이메일 인증을 진행해 주세요.'})
            if action == '/api/auth/verify':
                if not s.operation.acquire(blocking=False):
                    raise ValueError('인증 처리가 진행 중입니다. 잠시 후 다시 시도해 주세요.')
                held_operation = s.operation
                code = str(body.get('code', '')).strip()
                if not s.pending_code:
                    return auth_reply(409, {'code':'NO_PENDING_EMAIL_CODE',
                        'error':'인증 메일 발송이 확인된 계정이 없습니다.'})
                if managed:
                    slot = body.get('account_slot')
                    if type(slot) is not int or slot != s.pending_slot or body.get('revision') != s.pending_revision:
                        raise AccountChanged('선택한 계정의 인증 메일 발송 기록이 없습니다.')
                    try:
                        selected_account = service_pool.registration_account(slot, refresh=True)
                    except ValueError:
                        raise AccountChanged('조회 계정이 삭제되거나 변경되었습니다. 계정 목록을 새로고침해 주세요.') from None
                    if selected_account.vault.spec.revision != s.pending_revision:
                        raise AccountChanged('조회 계정이 삭제되거나 변경되었습니다. 계정 목록을 새로고침해 주세요.')
                    auth_slot = slot
                elif 'account_slot' in body:
                    target = service_pool.registration_account(body['account_slot'])
                    if (target.email, target.region) != (s.email, s.region):
                        return auth_reply(409, {'code':'NO_PENDING_EMAIL_CODE',
                            'error':'선택한 계정의 인증 메일 발송 기록이 없습니다.'})
                if not re.fullmatch(r'[0-9]{4,10}', code) or not s.email or not s.device_id:
                    raise ValueError('이메일 인증코드를 입력해 주세요.')
                # One account's OTP mistakes must not consume the allowance
                # for every other account enrolled in the same browser.
                _throttle('verify:' + sid + ':' + s.region + ':' + s.email, 8, 900)
                _converter()
                from regional_auth import regional_client
                client = regional_client(s.region, s.device_id)
                if not managed:
                    selected_account = next((a for a in service_pool.accounts if a.email == s.email and a.region == s.region), service_account)
                    if selected_account.configured and (s.email, s.region) == (selected_account.email, selected_account.region):
                        auth_slot = service_pool.accounts.index(selected_account) + 1
                with selected_account.registration(s) as shared_registration:
                    if managed and not shared_registration:
                        raise AccountChanged('선택한 계정의 인증 메일 발송 기록이 없습니다.')
                    verified = asyncio.run(asyncio.wait_for(client.exchange_email_code(s.email, code), timeout=50))
                    with lock:
                        s.pending_code = False
                        s.uid, s.token, s.device_id = verified.uid, verified.token, verified.device_id
                        s.fresh_token_at = time.monotonic()
                        s.game_verified = False
                    enrolled = selected_account.enroll(s, registered=True) if shared_registration else False
                    if managed:
                        s.uid, s.token = '', ''
                if enrolled and service_pool.eligible():
                    replay_queue.account_available()
                return auth_reply(200, {'ok': True, 'authenticated': True,
                                             'shared_enrolled': enrolled}, sid=sid)
            if action == '/api/auth/logout':
                with lock:
                    sessions.pop(sid, None)
                return self.json_reply(200, {'ok': True})
        except AccountChanged as exc:
            return auth_reply(409, {'code': 'ACCOUNT_CHANGED', 'error': str(exc)})
        except ReportImportError as exc:
            headers = {'Retry-After': exc.wait} if exc.wait else None
            return self.json_reply(exc.status, {'error': str(exc)}, headers=headers)
        except MaintenanceMode:
            return auth_reply(503, MAINTENANCE_ERROR)
        except (VaultBusy, VaultUnavailable, VaultCorrupt) as exc:
            if not isinstance(exc, VaultBusy):
                service_account.storage_error = True
            return auth_reply(503, {'code': 'ACCOUNT_STORAGE_UNAVAILABLE', 'error': str(exc)})
        except ReplayLimited as exc:
            status,data=public_fetch_error(exc)
            return self.json_reply(status,data,
                headers={'Retry-After':exc.retry_after})
        except AccountsCooling as exc:
            status, data = public_fetch_error(exc)
            return self.json_reply(status, data, headers={'Retry-After':exc.retry_after})
        except RateLimited:
            return auth_reply(429, {'code': 'RATE_LIMITED', 'error': '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'})
        except ValueError as exc:
            return auth_reply(400, {'error': str(exc)})
        except asyncio.TimeoutError:
            return auth_reply(504, {'error': '작혼 서버 응답 시간 초과입니다. 잠시 후 다시 시도해 주세요.'})
        except Exception as exc:
            # Return safe, actionable classifications, never auth tokens, stack or OTP.
            typ = type(exc).__name__
            if typ == 'VerificationCodeRequired':
                return self.json_reply(401, {'error': '저장된 인증 세션을 사용할 수 없습니다. 이메일 인증을 다시 진행해 주세요.', 'needs_auth': True})
            if typ in ('GameError', 'YostarApiError', 'YostarResponseError', 'RemoteReplayError', 'ReplayNotFoundError',
                       'AuthenticationRequired', 'VerificationCodeRequired'):
                if auth_slot is not None:
                    failure = sdk_diagnostics.failure(exc, 'send_code' if action == '/api/auth/send-code' else None)
                    service_pool.note_enrollment_failure(auth_slot, failure)
                if held_operation is not None and getattr(exc, 'stage', None) == 'sdk_login':
                    s.pending_code = False  # The earlier code exchange already succeeded.
                if typ == 'YostarResponseError':
                    status, data = public_fetch_error(exc)
                    print('Yostar response failure:', data.get('stage','sdk'), data.get('reason','unknown'), data.get('upstream_status', 0), flush=True)
                    return auth_reply(status, data)
                if action.startswith('/api/auth') and typ == 'YostarApiError' and getattr(exc, 'code', 0) == 300200:
                    status, data = public_fetch_error(exc)
                    return auth_reply(status, data)
                if action.startswith('/api/auth'):
                    info = sdk_diagnostics.failure(exc, 'send_code' if action == '/api/auth/send-code' else None) or {}
                    return auth_reply(502, {'code': 'YOSTAR_AUTH_FAILED', **info,
                                          'error': 'Yostar가 인증 요청을 접수하지 않았습니다.'})
                status, data = public_fetch_error(exc)
                print('Replay fetch failed:', typ, data['code'])
                return self.json_reply(status, data)
            print('Internal error:', typ)
            return self.json_reply(500, {'error': '서버 내부 오류가 발생했습니다.'})
        finally:
            if held_operation:
                held_operation.release()


def probe_gateway():
    """One unauthenticated connection check on startup, never a login claim."""
    global gateway_probe
    async def probe():
        from majsoul_client import bootstrap, connect, profile_for, MSRPCChannel
        from contextlib import suppress
        profile = profile_for('kr')
        routes = await bootstrap(profile)
        channel = MSRPCChannel(routes[0][0])
        try:
            await connect(channel, profile, routes[0][1])
        finally:
            if channel._ws is not None:
                with suppress(Exception):
                    await channel.close()
    gateway_probe = {'status': 'checking', 'authenticated': False}
    try:
        asyncio.run(asyncio.wait_for(probe(), timeout=45))
        gateway_probe = {'status': 'connected', 'authenticated': False}
    except Exception as exc:
        gateway_probe = {'status': 'failed', 'authenticated': False,
                         'stage': getattr(exc, 'stage', 'connect'),
                         'error_type': type(exc).__name__, 'server_code': getattr(exc, 'code', 0)}
    print('Gateway probe:', gateway_probe, flush=True)


if __name__ == '__main__':
    cache_validation_dsn=os.getenv('PAIPU_REPLAY_CACHE_VALIDATION_DATABASE_URL','')
    if cache_validation_dsn:
        from verify_replay_cache import verify as verify_cache
        try:
            print('Replay cache integration validation:',json.dumps(verify_cache(
                cache_validation_dsn,os.getenv('PAIPU_DATABASE_URL',''))),flush=True)
        except Exception as exc:
            from postgres_vault import safe_database_error
            print('Replay cache integration validation failed:',json.dumps(safe_database_error(exc)),flush=True)
            raise SystemExit(1) from None
    validation_dsn = os.getenv('PAIPU_VALIDATION_DATABASE_URL', '')
    if validation_dsn:
        from verify_postgres_vault import verify
        try:
            validation = verify(validation_dsn, os.getenv('PAIPU_DATABASE_URL', ''), Session)
            print('Vault integration validation:', json.dumps(validation), flush=True)
        except Exception as exc:
            # No DSN, keys, SQL parameters or raw driver messages in logs.
            from postgres_vault import safe_database_error
            print('Vault integration validation failed:', json.dumps(safe_database_error(exc)), flush=True)
            raise SystemExit(1) from None
    threading.Thread(target=probe_gateway, daemon=True).start()
    from login_diagnostic import diagnose_pool
    threading.Thread(target=diagnose_pool, args=(service_pool,), daemon=True).start()
    from replay_diagnostic import diagnose_replay
    diagnostic_options = {}
    private_revision = os.getenv('PAIPU_PRIVATE_REPLAY_CHECK_ID', '')
    private_url = os.getenv('PAIPU_PRIVATE_REPLAY_CHECK_URL', '')
    if (PRIVATE_ACCESS and isinstance(service_pool.vault, PostgresVault) and service_mode is not None
            and 32 <= len(OPERATOR_KEY) <= 128 and private_revision and private_url):
        diagnostic_options = dict(revision=private_revision, url=private_url,
                                  resume_private=lambda: service_mode.set(False))
    threading.Thread(target=diagnose_replay,
        args=(service_pool, replay_admission, extract_share_url, fetch_from_mahjongsoul),
        kwargs=diagnostic_options, daemon=True).start()
    from replay_checks import run as check_selected_accounts
    threading.Thread(target=check_selected_accounts,
        args=(service_pool,replay_admission,extract_share_url,fetch_from_mahjongsoul),daemon=True).start()
    from retrieval_validation import validate as validate_reuse
    threading.Thread(target=validate_reuse,args=(service_pool,replay_admission,extract_share_url,
        fetch_from_mahjongsoul,game_connections),daemon=True).start()
    port = int(os.getenv('PORT', '8765'))
    print(f'Runtime Python: {sys.version.split()[0]}', flush=True)
    for slot, account in enumerate(service_pool.accounts, 1):
        print('Stored game login status:', slot, account.region, account.unavailable_reason or 'unchecked', flush=True)
        print('Stored replay restriction:', slot,
              'rate_limit_count', account.rate_limit_count,
              'cooldown_seconds', max(0, int(account.cooldown_until-time.time())), flush=True)
    print(f'Paipu Select started: http://0.0.0.0:{port}')
    BoundedHTTPServer(('0.0.0.0', port), Handler).serve_forever()
