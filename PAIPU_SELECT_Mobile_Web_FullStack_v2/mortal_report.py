"""On-demand reader of published Mortal reports. Never creates an analysis."""
from __future__ import annotations

import asyncio
from collections import OrderedDict
from concurrent.futures import Future
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import json
import math
import re
import threading
import time
import zlib

import aiohttp

API_PATH = '/api/mortal/import'
HOST = 'mjai.ekyu.moe'
NAME = re.compile(r'[0-9a-f]{16}\.(?:json|html)', re.ASCII)
MAX_REPORT_BYTES = 8 * 1024 * 1024
MAX_REPLAY_BYTES = 512 * 1024
MIN_INTERVAL = 20
CACHE_SECONDS = 600


class MortalImportError(Exception):
    def __init__(self, status, code, message, retry_after=0, upstream=None):
        super().__init__(message)
        self.status, self.code, self.retry_after, self.upstream = status, code, retry_after, upstream

    def payload(self):
        data = {'code': self.code, 'error': str(self)}
        if self.retry_after:
            data['retry_after'] = self.retry_after
        if self.upstream:
            data['upstream_status'] = self.upstream
        return data


def extract_replay(report):
    # split_logs is the report's original per-hand Tenhou JSON. Keep its
    # scoring and tile data intact, and do not return the analysis itself.
    invalid = MortalImportError(422, 'MORTAL_REPLAY_MISSING',
                                '모탈 결과에 변환할 수 있는 4인 패보가 없습니다.')
    hands = report.get('split_logs') if isinstance(report, dict) else None
    if not isinstance(hands, list) or not 1 <= len(hands) <= 120:
        raise invalid
    first = hands[0]
    if not isinstance(first, dict):
        raise invalid
    names, rule = first.get('name'), first.get('rule')
    if (not isinstance(names, list) or len(names) != 4 or
            not all(isinstance(name, str) for name in names) or not isinstance(rule, dict)):
        raise invalid
    rounds = []
    for part in hands:
        if not isinstance(part, dict) or part.get('name') != names or part.get('rule') != rule:
            raise invalid
        log = part.get('log')
        if not isinstance(log, list) or len(log) != 1:
            raise invalid
        hand = log[0]
        if not isinstance(hand, list) or len(hand) != 17:
            raise invalid
        header, scores, result = hand[0], hand[1], hand[16]
        if (not isinstance(header, list) or len(header) != 3 or
                any(type(n) is not int or n < 0 for n in header) or header[0] >= 16 or
                not isinstance(scores, list) or len(scores) != 4 or
                any(type(n) is not int for n in scores) or not isinstance(result, list) or not result or
                not isinstance(result[0], str) or any(not isinstance(col, list) for col in hand[2:16])):
            raise invalid
        rounds.append(hand)
    title = first.get('title')
    if not isinstance(title, list) or not all(isinstance(x, str) for x in title) or not title:
        title = [rule.get('disp') if isinstance(rule.get('disp'), str) else 'Mortal', '']
    record = {'title': title, 'name': names, 'rule': rule, 'log': rounds}
    try:
        size = len(json.dumps(record, ensure_ascii=False, allow_nan=False).encode('utf-8'))
    except (ValueError, TypeError, RecursionError):
        raise invalid from None
    if size > MAX_REPLAY_BYTES:
        raise MortalImportError(422, 'MORTAL_REPORT_TOO_LARGE', '모탈 결과 파일이 너무 큽니다.')
    return record


class ClassicHands(HTMLParser):
    """Read the readonly Tenhou exports in mjai-reviewer's report.tera as text."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hands = []
        self.text = None
        self.size = 0

    def handle_starttag(self, tag, attrs):
        if tag == 'textarea' and any(key == 'readonly' for key, _ in attrs):
            self.text = []
            self.size = 0

    def handle_data(self, data):
        if self.text is not None:
            self.size += len(data)
            if self.size > MAX_REPLAY_BYTES:
                raise ValueError('Round too large')
            self.text.append(data)

    def handle_endtag(self, tag):
        if tag == 'textarea' and self.text is not None:
            raw, self.text = ''.join(self.text).strip(), None
            if raw.startswith('{'):
                obj = json.loads(raw)
                if isinstance(obj, dict) and 'log' in obj:
                    if len(self.hands) >= 120:
                        raise ValueError('Too many hands')
                    self.hands.append(obj)


def retry_after(value, floor=60):
    if not value:
        return floor
    if re.fullmatch(r'[0-9]{1,9}', value):
        return max(floor, int(value))
    try:
        moment = parsedate_to_datetime(value)
        if moment.tzinfo is not None:
            return max(floor, math.ceil((moment - datetime.now(timezone.utc)).total_seconds()))
    except (TypeError, ValueError, OverflowError):
        pass
    return floor


def check_status(response):
    status = response.status
    if response.headers.get('cf-mitigated', '').lower() == 'challenge':
        raise MortalImportError(503, 'MORTAL_ACCESS_DENIED', '모탈이 PAIPU 서버의 자동 조회를 허용하지 않았습니다.', upstream=status)
    if status in (401, 403):
        raise MortalImportError(503, 'MORTAL_ACCESS_DENIED', '모탈이 PAIPU 서버의 접근을 거절했습니다.', upstream=status)
    if status in (404, 410):
        raise MortalImportError(404, 'MORTAL_REPORT_NOT_FOUND', '모탈 결과가 만료되었거나 찾을 수 없습니다.', upstream=status)
    if status == 429:
        raise MortalImportError(429, 'MORTAL_RATE_LIMIT', '모탈의 요청 한도에 도달했습니다.',
                               retry_after(response.headers.get('Retry-After')), status)
    if status != 200:
        raise MortalImportError(502, 'MORTAL_UPSTREAM_ERROR', '모탈 서버에서 결과를 받지 못했습니다.',
                               retry_after(response.headers.get('Retry-After')) if status >= 500 else 0, status)


async def download_report(filename):
    if not isinstance(filename, str) or not NAME.fullmatch(filename):
        raise ValueError('Invalid Mortal report filename')
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=14, connect=6),
                cookie_jar=aiohttp.DummyCookieJar(), trust_env=False, auto_decompress=False) as session:
            async with session.get(f'https://{HOST}/report/{filename}', allow_redirects=False, headers={
                    'User-Agent': 'PAIPU-SELECT/3.15 (+https://github.com/mentangping9-bit/paipu-select)',
                    'Accept': 'application/json, text/html, text/plain;q=0.9, application/octet-stream;q=0.8',
                    'Accept-Encoding': 'gzip',
            }) as response:
                check_status(response)
                encoding = response.headers.get('Content-Encoding', 'identity').lower().strip()
                if encoding not in ('identity', 'gzip'):
                    raise MortalImportError(502, 'MORTAL_ENCODING', '모탈 서버의 압축 형식을 읽지 못했습니다.', upstream=200)
                decoder = zlib.decompressobj(16 + zlib.MAX_WBITS) if encoding == 'gzip' else None
                raw, wire = bytearray(), 0
                async for chunk in response.content.iter_chunked(32768):
                    wire += len(chunk)
                    if wire > MAX_REPORT_BYTES:
                        raise MortalImportError(422, 'MORTAL_REPORT_TOO_LARGE', '모탈 결과 파일이 너무 큽니다.')
                    part = decoder.decompress(chunk, MAX_REPORT_BYTES-len(raw)+1) if decoder else chunk
                    if len(raw) + len(part) > MAX_REPORT_BYTES:
                        raise MortalImportError(422, 'MORTAL_REPORT_TOO_LARGE', '모탈 결과 파일이 너무 큽니다.')
                    raw.extend(part)
                if decoder and (not decoder.eof or decoder.unused_data):
                    raise zlib.error('Invalid gzip')
                if filename.endswith('.html'):
                    parser = ClassicHands()
                    parser.feed(raw.decode('utf-8-sig'))
                    parser.close()
                    return extract_replay({'split_logs': parser.hands})
                return extract_replay(json.loads(raw))
    except MortalImportError:
        raise
    except (ValueError, RecursionError, zlib.error):
        raise MortalImportError(422, 'MORTAL_REPLAY_MISSING', '모탈 결과에 변환할 수 있는 4인 패보가 없습니다.') from None
    except TimeoutError:
        raise MortalImportError(504, 'MORTAL_TIMEOUT', '모탈 서버의 응답 시간이 초과되었습니다.') from None
    except aiohttp.ClientError:
        raise MortalImportError(502, 'MORTAL_NETWORK', 'PAIPU 서버가 모탈에 연결하지 못했습니다.') from None


class MortalImporter:
    """Reuse identical reads and honor upstream refusals; no polling or retries."""
    def __init__(self, download=download_report, clock=time.monotonic, *, enabled=True, classic_enabled=False):
        self.enabled = enabled
        self.classic_enabled = classic_enabled
        self.download, self.clock = download, clock
        self.lock = threading.Lock()
        self.cache = OrderedDict()
        self.active = None
        self.next_request = 0
        self.pause = None

    def available(self):
        # The homepage uses this to decide whether to accept KillerDucky JSON links.
        with self.lock:
            return self.enabled and not (self.pause and self.pause[0] is None)

    def load(self, filename):
        if not isinstance(filename, str) or not NAME.fullmatch(filename):
            raise MortalImportError(400, 'MORTAL_LINK_INVALID', '모탈 분석 결과 링크를 붙여넣어 주세요.')
        with self.lock:
            now = self.clock()
            for key, (until, _) in tuple(self.cache.items()):
                if until <= now:
                    del self.cache[key]
            if filename in self.cache:
                return self.cache[filename][1]
            if not (self.enabled or (self.classic_enabled and filename.endswith('.html'))):
                raise MortalImportError(503, 'MORTAL_IMPORT_PAUSED', '현재 PAIPU에서 모탈 결과 링크를 직접 조회할 수 없습니다.')
            if self.pause:
                until, status, code, message, upstream = self.pause
                if until is None or until > now:
                    raise MortalImportError(status, code, message, math.ceil(until-now) if until else 0, upstream)
                self.pause = None
            owner = self.active is None
            if self.active and self.active[0] == filename:
                task = self.active[1]
            elif self.active or self.next_request > now:
                raise MortalImportError(429, 'MORTAL_BUSY', '다른 모탈 패보를 불러오고 있습니다.', max(1, math.ceil(self.next_request-now)))
            else:
                task = Future()
                self.active = (filename, task)
                self.next_request = now + MIN_INTERVAL
        if not owner:
            try:
                return task.result(timeout=20)
            except TimeoutError:
                raise MortalImportError(504, 'MORTAL_TIMEOUT', '모탈 서버의 응답 시간이 초과되었습니다.') from None
        try:
            record = asyncio.run(self.download(filename))
            with self.lock:
                self.cache[filename] = (self.clock()+CACHE_SECONDS, record)
                if len(self.cache)>16:
                    self.cache.popitem(last=False)
            task.set_result(record)
            return record
        except MortalImportError as err:
            # Log no replay IDs, URLs, player names, credentials, or upstream response bodies.
            print('mortal_import', err.code, 'upstream_http', err.upstream or '-', flush=True)
            with self.lock:
                if err.code=='MORTAL_ACCESS_DENIED' or err.retry_after:
                    until = None if err.code=='MORTAL_ACCESS_DENIED' else self.clock()+err.retry_after
                    self.pause = (until, err.status, err.code, str(err), err.upstream)
            task.set_exception(err)
            raise
        except Exception as err:
            task.set_exception(err)
            raise
        finally:
            with self.lock:
                self.active = None
