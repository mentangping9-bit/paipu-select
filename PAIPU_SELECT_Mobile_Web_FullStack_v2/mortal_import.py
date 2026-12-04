"""Import already-published KillerDucky reports; never start an analysis."""
from __future__ import annotations

import asyncio
import json
import math
import re
import threading
import time
from collections import OrderedDict
from urllib.parse import parse_qs, urlsplit

import aiohttp

HOST = 'mjai.ekyu.moe'
API_PATH = '/api/mortal/import'
REPORT_PATH = re.compile(r'/report/([0-9a-f]{16})\.json')
MAX_REPORT_BYTES = 5 * 1024 * 1024
MAX_REPLAY_BYTES = 512 * 1024
MAX_CACHE_ITEMS = 8
CACHE_SECONDS = 600
MIN_INTERVAL = 60
PROVIDER_PAUSE = 300


class MortalImportError(Exception):
    def __init__(self, status, code, message, retry_after=0):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retry_after = retry_after


def report_id(value):
    if isinstance(value, str) and len(value) <= 1024:
        try:
            url = urlsplit(value.strip())
            # Take only the known report ID. Never use a user-supplied host,
            # credentials, query string, or redirect for the outbound request.
            if url.scheme == 'https' and url.netloc == HOST:
                if url.path in ('/killerducky', '/killerducky/'):
                    data = parse_qs(url.query, max_num_fields=8, errors='strict').get('data', [])
                    match = REPORT_PATH.fullmatch(data[0]) if len(data) == 1 else None
                else:
                    match = REPORT_PATH.fullmatch(url.path) if not url.query else None
                if match:
                    return match[1]
        except ValueError:
            pass
    raise MortalImportError(400, 'MORTAL_LINK_INVALID',
                            '모탈의 KillerDucky (beta) 분석 결과 링크를 붙여넣어 주세요.')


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


async def download_report(identifier):
    if not re.fullmatch(r'[0-9a-f]{16}', identifier):
        raise ValueError('Invalid Mortal report ID')
    try:
        async with aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=10, connect=5), trust_env=False,
            cookie_jar=aiohttp.DummyCookieJar(), auto_decompress=False,
        ) as session:
            async with session.get(
                f'https://{HOST}/report/{identifier}.json', allow_redirects=False,
                headers={'Accept': 'application/json, text/plain', 'Accept-Encoding': 'identity'},
            ) as response:
                if response.status in (404, 410):
                    raise MortalImportError(404, 'MORTAL_REPORT_NOT_FOUND',
                                            '모탈 결과가 만료되었거나 찾을 수 없습니다.')
                if response.status in (401, 403, 429, 503):
                    retry = response.headers.get('Retry-After', '')
                    delay = max(PROVIDER_PAUSE, int(retry)) if re.fullmatch(r'[0-9]{1,7}', retry) else PROVIDER_PAUSE
                    raise MortalImportError(503, 'MORTAL_UPSTREAM_LIMITED',
                                            '모탈 결과를 당분간 불러올 수 없습니다.', delay)
                if (response.status != 200 or response.content_type not in ('application/json', 'text/plain') or
                        response.headers.get('Content-Encoding', 'identity').lower() != 'identity'):
                    raise MortalImportError(502, 'MORTAL_UPSTREAM_ERROR', '모탈 결과를 불러오지 못했습니다.')
                raw = bytearray()
                async for chunk in response.content.iter_chunked(65536):
                    if len(raw) + len(chunk) > MAX_REPORT_BYTES:
                        raise MortalImportError(422, 'MORTAL_REPORT_TOO_LARGE', '모탈 결과 파일이 너무 큽니다.')
                    raw.extend(chunk)
                try:
                    return json.loads(raw)
                except (ValueError, RecursionError):
                    raise MortalImportError(422, 'MORTAL_REPLAY_MISSING',
                                            '모탈 결과에 변환할 수 있는 4인 패보가 없습니다.') from None
    except (aiohttp.ClientError, TimeoutError):
        raise MortalImportError(502, 'MORTAL_UPSTREAM_ERROR', '모탈 결과를 불러오지 못했습니다.') from None


class MortalImporter:
    """A separate, bounded cache and budget, with no background requests."""
    def __init__(self, download=download_report, clock=time.monotonic):
        self.download = download
        self.clock = clock
        self.lock = threading.Lock()
        self.cache = OrderedDict()
        self.next_request = 0
        self.provider_until = 0
        self.active = False

    def load(self, value):
        identifier = report_id(value)
        with self.lock:
            now = self.clock()
            for key, (until, _) in tuple(self.cache.items()):
                if until <= now:
                    del self.cache[key]
            if identifier in self.cache:
                self.cache.move_to_end(identifier)
                return self.cache[identifier][1]
            if self.provider_until > now:
                raise MortalImportError(503, 'MORTAL_UPSTREAM_LIMITED',
                                        '모탈 결과를 당분간 불러올 수 없습니다.',
                                        math.ceil(self.provider_until - now))
            if self.next_request > now or self.active:
                raise MortalImportError(429, 'MORTAL_IMPORT_LIMITED',
                                        '모탈 결과 불러오기는 잠시 후 다시 이용할 수 있습니다.',
                                        max(1, math.ceil(self.next_request - now)))
            self.active = True
            self.next_request = now + MIN_INTERVAL
        try:
            result = extract_replay(asyncio.run(self.download(identifier)))
            with self.lock:
                self.cache[identifier] = (self.clock() + CACHE_SECONDS, result)
                if len(self.cache) > MAX_CACHE_ITEMS:
                    self.cache.popitem(last=False)
            return result
        except MortalImportError as error:
            if error.code == 'MORTAL_UPSTREAM_LIMITED':
                with self.lock:
                    self.provider_until = self.clock() + error.retry_after
            raise
        finally:
            with self.lock:
                self.active = False
