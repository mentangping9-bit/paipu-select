"""Import completed reports and shared replays from their providers."""
import asyncio
from collections import OrderedDict
from html.parser import HTMLParser
import json
import math
import re
import threading
import time
from urllib.parse import parse_qs, unquote, urlsplit

import aiohttp

from miai_replay import from_miai_review
from mortal_report import MAX_REPLAY_BYTES, MortalImportError, extract_replay, retry_after


API_PATH = '/api/reports/import'
GOKUJAN = 'https://gokujan.com'
MIAI = 'https://riichi.miai.moe'
RICOCHET = 'https://ricochet.cn'
REPORT_PATHS = {GOKUJAN: re.compile(r'/review/([a-f0-9]{16})/?'),
                MIAI: re.compile(r'/r/([a-f0-9]{20})/?')}
PROVIDER_NAMES = {GOKUJAN: '고쿠잔', MIAI: 'Miai', RICOCHET: '리코셰'}
MAX_RESPONSE = 8 * 1024 * 1024
MAX_PAGE = 96 * 1024
CACHE_LIMIT = 64
# Limit new Ricochet lookups across all visitors to the public site.
RICOCHET_INTERVAL = 20
RICOCHET_CACHE_TTL = 30 * 60
USER_AGENT = 'PAIPU SELECT (+https://paipu-select.onrender.com/)'


class ReportImportError(ValueError):
    def __init__(self, status, message, *, wait=0):
        super().__init__(message)
        self.status, self.wait = status, wait


def report_location(link):
    error = ReportImportError(400, '고쿠잔 또는 Miai의 결과 링크를 붙여넣어 주세요.')
    if not isinstance(link, str) or len(link) > 2048:
        raise error
    try:
        url = urlsplit(link.strip())
    except ValueError:
        raise error from None
    origin = f'{url.scheme}://{url.netloc}'
    matcher = REPORT_PATHS.get(origin)
    match = matcher.fullmatch(url.path) if matcher else None
    if match is None:
        raise error
    return origin, match[1]


class MiaiProtocol(HTMLParser):
    def __init__(self):
        super().__init__()
        self.version = None

    def handle_starttag(self, tag, attrs):
        if tag == 'meta':
            meta = dict(attrs)
            version = meta.get('content') or ''
            if meta.get('name') == 'miai-protocol' and re.fullmatch(r'[A-Za-z0-9._-]{1,80}', version):
                self.version = version


async def read_response(session, url, provider, *, limit=MAX_RESPONSE, headers=None, form=None):
    method = 'GET' if form is None else 'POST'
    async with session.request(method, url, allow_redirects=False, headers=headers, data=form) as response:
        if response.status == 429:
            raise ReportImportError(429, f'{provider} 조회 한도에 도달했습니다.',
                                    wait=retry_after(response.headers.get('Retry-After')))
        if response.status in (401, 403) or response.headers.get('cf-mitigated') == 'challenge':
            raise ReportImportError(403, f'{provider}에서 이 결과의 조회를 허용하지 않았습니다.')
        if response.status in (404, 410):
            raise ReportImportError(404, f'{provider} 결과를 찾지 못했습니다. 공유 링크를 확인해 주세요.')
        if response.status != 200:
            raise ReportImportError(502, f'{provider}에서 결과를 받지 못했습니다.')
        if response.headers.get('Content-Encoding', 'identity').lower() != 'identity':
            raise ReportImportError(502, f'{provider} 응답을 읽을 수 없습니다.')
        data = bytearray()
        async for chunk in response.content.iter_chunked(32768):
            if len(data) + len(chunk) > limit:
                raise ReportImportError(422, f'{provider} 결과 파일이 너무 큽니다.')
            data.extend(chunk)
        return data


def gokujan_data_url(metadata, task_id):
    value = metadata['data']['jsonUrl']
    if not isinstance(value, str) or len(value) > 2048:
        raise ValueError('Invalid report data URL')
    url = urlsplit(value)
    path = f'/api/v2/tasks/{task_id}/data'
    query = parse_qs(url.query, strict_parsing=True, max_num_fields=1)
    if ((url.scheme, url.netloc) not in (('', ''), ('https', 'gokujan.com')) or url.path != path or
            url.fragment or not re.fullmatch(r'[A-Za-z0-9._~-]{1,900}', query.get('token', [''])[0])):
        raise ValueError('Invalid report data URL')
    return f'{GOKUJAN}{path}?{url.query}'


def ricochet_record(response):
    hands = response.get('data') if isinstance(response, dict) and response.get('status') == 1 else None
    if not isinstance(hands, list) or not 1 <= len(hands) <= 120:
        raise ReportImportError(422, '리코셰에서 작혼 패보를 찾지 못했습니다. 공유 링크를 확인해 주세요.')
    parts = []
    for hand in hands:
        link = hand['text']
        if not isinstance(link, str):
            raise ValueError('Invalid Tenhou editor URL')
        url = urlsplit(link)
        if ((url.scheme, url.netloc) not in (('https', 'tenhou.net'), ('http', 'tenhou.net')) or
                url.path not in ('/5/', '/6/') or not url.fragment.startswith('json=')):
            raise ValueError('Invalid Tenhou editor URL')
        encoded = url.fragment.removeprefix('json=')
        try:
            part = json.loads(encoded)
        except json.JSONDecodeError:
            part = json.loads(unquote(encoded.split('&', 1)[0]))
        parts.append(part)
    return extract_replay({'split_logs': parts})


async def download_report(origin, report_id):
    provider = PROVIDER_NAMES[origin]
    try:
        timeout = 25 if origin == RICOCHET else 15
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout, connect=5),
                cookie_jar=aiohttp.DummyCookieJar(), trust_env=False, auto_decompress=False,
                headers={'User-Agent': USER_AGENT, 'Accept-Encoding': 'identity'}) as session:
            if origin == RICOCHET:
                # The guest conversion endpoint returns the hands before any analysis order.
                fields = {'url': report_id, 'game_index': '-1', 'id': '-1', 'ret_format': 'v2', 'src': 'mjs'}
                raw = await read_response(session, f'{origin}/api/naga/analyze_majsoul_step1', provider, form=fields)
                return ricochet_record(json.loads(raw))
            if origin == GOKUJAN:
                metadata = json.loads(await read_response(session, f'{origin}/api/v2/tasks/{report_id}/result', provider,
                                                         limit=MAX_PAGE))
                result_url = gokujan_data_url(metadata, report_id)
                raw = json.loads(await read_response(session, result_url, provider))
                return extract_replay(raw)
            version = MiaiProtocol()
            version.feed((await read_response(session, origin + '/', provider, limit=MAX_PAGE)).decode('utf-8'))
            if not version.version:
                raise ReportImportError(502, 'Miai의 응답 형식을 확인하지 못했습니다.')
            raw = json.loads(await read_response(session, f'{origin}/api/reviews/{report_id}', provider,
                                                 headers={'X-Miai-Protocol': version.version}))
            if raw.get('status') != 'done':
                raise ReportImportError(409, '분석이 끝난 Miai 결과 링크를 붙여넣어 주세요.')
            record = from_miai_review(raw['review'])
            if len(json.dumps(record, ensure_ascii=False, allow_nan=False).encode('utf-8')) > MAX_REPLAY_BYTES:
                raise ValueError('Replay too large')
            return record
    except ReportImportError:
        raise
    except (AttributeError, IndexError, KeyError, TypeError, ValueError, RecursionError, MortalImportError):
        raise ReportImportError(422, f'{provider} 결과에 완전한 4인 패보가 없습니다.') from None
    except TimeoutError:
        raise ReportImportError(504, f'{provider}에서 결과를 가져오는 데 시간이 초과됐습니다.') from None
    except aiohttp.ClientError:
        raise ReportImportError(502, f'{provider}에 연결하지 못했습니다.') from None


class SharedReportImporter:
    def __init__(self, download=download_report, clock=time.monotonic):
        self.download, self.clock = download, clock
        self.lock = threading.Lock()
        self.active = set()
        self.next_read = {}
        self.cache = OrderedDict()

    def load(self, link):
        return self._load(*report_location(link))

    def load_majsoul(self, normalized_url):
        return self._load(RICOCHET, normalized_url)

    def _load(self, origin, report_id):
        key = (origin, report_id)
        with self.lock:
            now = self.clock()
            cached = self.cache.get(key)
            if cached and cached[0] > now:
                self.cache.move_to_end(key)
                return cached[1]
            wait = self.next_read.get(origin, 0) - now
            if origin in self.active or wait > 0:
                raise ReportImportError(429, '패보를 가져오는 중입니다. 잠시 후 다시 시도해 주세요.',
                                        wait=max(1, math.ceil(wait)))
            self.active.add(origin)
            self.next_read[origin] = now + (RICOCHET_INTERVAL if origin == RICOCHET else 5)
        try:
            record = asyncio.run(self.download(origin, report_id))
            with self.lock:
                ttl = RICOCHET_CACHE_TTL if origin == RICOCHET else 600
                self.cache[key] = (self.clock() + ttl, record)
                self.cache.move_to_end(key)
                if len(self.cache) > CACHE_LIMIT:
                    self.cache.popitem(last=False)
            return record
        except ReportImportError as failure:
            if failure.wait:
                with self.lock:
                    self.next_read[origin] = max(self.next_read[origin], self.clock() + failure.wait)
            raise
        finally:
            with self.lock:
                self.active.remove(origin)
