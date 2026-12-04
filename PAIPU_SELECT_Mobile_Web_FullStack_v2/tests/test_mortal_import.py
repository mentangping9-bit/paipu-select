import asyncio
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import threading
from unittest.mock import MagicMock, patch

import pytest

from mortal_import import (
    API_PATH, CACHE_SECONDS, MIN_INTERVAL, MortalImporter, MortalImportError,
    download_report, extract_replay, report_id,
)

ID = 'a1234567890bcdef'
DIRECT = f'https://mjai.ekyu.moe/report/{ID}.json'
VIEWER = f'https://mjai.ekyu.moe/killerducky/?data=%2Freport%2F{ID}.json&hand=2&ply=5'
OTHER = DIRECT.replace(ID, 'b1234567890bcdef')
GAME = json.loads((Path(__file__).parent / 'fixture.json').read_text())
REPORT = {
    'review': {'rating': 58},
    'mjai_log': [{'type': 'start_game'}],
    'split_logs': [{**GAME, 'log': [hand]} for hand in GAME['log']],
}


def test_known_report_links_only():
    assert report_id(DIRECT) == report_id(VIEWER) == ID
    for value in (None, 'https://mjai.ekyu.moe/', DIRECT.replace('https:', 'http:'),
                  DIRECT.replace('mjai.ekyu.moe', 'example.com'),
                  DIRECT.replace('mjai.ekyu.moe', 'mjai.ekyu.moe.example.com'),
                  DIRECT + '?query=x', VIEWER + '&data=/report/' + ID + '.json',
                  'https://mjai.ekyu.moe/killerducky/?data=https://example.com/report.json'):
        with pytest.raises(MortalImportError) as failure:
            report_id(value)
        assert failure.value.status == 400


def test_original_hands_and_settlements_preserved_but_ai_review_not_returned():
    assert extract_replay(REPORT) == GAME
    with pytest.raises(MortalImportError, match='4인 패보'):
        extract_replay({'split_logs': [{'log': [{}]}]})


def test_cache_and_global_admission():
    now = [1000]
    requested = []

    async def get(identifier):
        requested.append(identifier)
        return REPORT

    service = MortalImporter(download=get, clock=lambda: now[0])
    assert service.load(VIEWER) == GAME
    assert service.load(DIRECT) == GAME
    with pytest.raises(MortalImportError) as failure:
        service.load(OTHER)
    assert (failure.value.status, failure.value.retry_after) == (429, MIN_INTERVAL)
    assert requested == [ID]
    now[0] += CACHE_SECONDS
    assert service.load(DIRECT) == GAME
    assert requested == [ID, ID]


def test_provider_pause_does_not_send_a_second_request():
    requested = []

    async def get(identifier):
        requested.append(identifier)
        raise MortalImportError(503, 'MORTAL_UPSTREAM_LIMITED', 'Unavailable', 600)

    now = [1000]
    service = MortalImporter(download=get, clock=lambda: now[0])
    with pytest.raises(MortalImportError):
        service.load(DIRECT)
    now[0] += MIN_INTERVAL
    with pytest.raises(MortalImportError) as failure:
        service.load(OTHER)
    assert failure.value.retry_after == 600 - MIN_INTERVAL
    assert requested == [ID]


def test_transport_requests_only_report_json_and_does_not_follow_redirects():
    response = MagicMock(status=302, headers={'Location': 'https://example.com/'})
    with patch('mortal_import.aiohttp.ClientSession') as client:
        session = MagicMock()
        client.return_value.__aenter__.return_value = session
        session.get.return_value.__aenter__.return_value = response
        with pytest.raises(MortalImportError) as failure:
            asyncio.run(download_report(ID))
        assert failure.value.status == 502
        assert session.get.call_count == 1
        args, kwargs = session.get.call_args
        assert args == (DIRECT,) and kwargs['allow_redirects'] is False
        assert client.call_args.kwargs['trust_env'] is False
        response.content.iter_chunked.assert_not_called()


def test_public_report_is_read_from_the_response_stream():
    raw = json.dumps(REPORT, ensure_ascii=False).encode('utf-8')

    async def chunks(size):
        yield raw[:17]
        yield raw[17:]

    response = MagicMock(status=200, content_type='application/json', headers={})
    response.content.iter_chunked = chunks
    with patch('mortal_import.aiohttp.ClientSession') as client:
        session = MagicMock()
        client.return_value.__aenter__.return_value = session
        session.get.return_value.__aenter__.return_value = response
        assert extract_replay(asyncio.run(download_report(ID))) == GAME


def test_public_http_fallback_keeps_mahjong_soul_in_maintenance():
    import server

    async def get(identifier):
        assert identifier == ID
        return REPORT

    service = MortalImporter(download=get)
    with ThreadingHTTPServer(('127.0.0.1', 0), server.Handler) as api:
        worker = threading.Thread(target=api.serve_forever, daemon=True)
        worker.start()
        try:
            def request(method, path, *, cross=False, preflight=False):
                conn = HTTPConnection('127.0.0.1', api.server_port, timeout=5)
                headers = {'Content-Type': 'application/json'} if method == 'POST' else {}
                if cross:
                    headers['Origin'] = 'https://paipu-select-web.onrender.com'
                    headers['Sec-Fetch-Site'] = 'cross-site'
                if preflight:
                    headers.update({'Access-Control-Request-Method': 'POST',
                                    'Access-Control-Request-Headers': 'content-type'})
                conn.request(method, path, json.dumps({'url': VIEWER}) if method == 'POST' else None, headers)
                response = conn.getresponse()
                result = (response.status, response.getheader('Access-Control-Allow-Origin'), response.read())
                conn.close()
                return result

            with patch.object(server, 'maintenance_enabled', return_value=True), \
                    patch.object(server, 'mortal_importer', service), \
                    patch.object(server, 'fetch_from_mahjongsoul') as mahjong_soul:
                assert b'?source=mortal' in request('GET', '/')[2]
                assert b'mortalInput' in request('GET', '/?source=mortal')[2]
                assert request('POST', '/api/convert')[0] == 503
                assert request('OPTIONS', API_PATH, cross=True, preflight=True)[0] == 204
                status, origin, body = request('POST', API_PATH, cross=True)
                assert (status, origin, json.loads(body)) == (200, 'https://paipu-select-web.onrender.com', GAME)
                mahjong_soul.assert_not_called()
        finally:
            api.shutdown()
            worker.join(timeout=2)
