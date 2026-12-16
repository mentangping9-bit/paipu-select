"""Security boundaries tested locally, without contacting Yostar or sending mail."""
import http.client
from http.server import ThreadingHTTPServer
import json
import socket
import threading
import time
from types import SimpleNamespace
from unittest.mock import patch

import pytest

import regional_auth
import server
from service_account import ServiceAccount, AccountPool
from private_access import ATTEMPT_LIMIT, ATTEMPT_WINDOW, SESSION_LIFETIME, AccessRateLimited, PrivateAccess, password_digest

KEY = 'test-only-operator-key-with-32-or-more-characters'
URL = 'https://game.mahjongsoul.com/?paipu=261020-f5be3e18-149e-4a08-9060-9d304e07f891_a460096575'


@pytest.fixture
def endpoint():
    server.sessions.clear()
    server.auth_attempts.clear()
    api = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
    worker = threading.Thread(target=api.serve_forever, daemon=True)
    worker.start()
    try:
        yield api.server_port
    finally:
        api.shutdown()
        worker.join()
        api.server_close()


def request(port, path, data=None, headers=None, method=None):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=3)
    hdr = {'Content-Type':'application/json', **(headers or {})}
    body = json.dumps(data).encode() if data is not None else None
    connection.request(method or ('POST' if data is not None else 'GET'), path, body, hdr)
    response = connection.getresponse()
    status, response_headers, content = response.status, dict(response.getheaders()), response.read()
    connection.close()
    return status, response_headers, content


def test_public_health_head_matches_get_without_a_body(endpoint):
    status, headers, raw = request(endpoint, '/api/health', method='HEAD')
    assert status == 200 and raw == b''
    assert headers['Content-Type'] == 'application/json; charset=utf-8'
    assert int(headers['Content-Length']) > 0
    assert json.loads(request(endpoint, '/api/health')[2])['status'] == 'ok'


def test_usage_requires_operator_key_to_read_and_rejects_cross_site_events(endpoint, monkeypatch):
    from daily_usage import usage_event

    def record(body):
        events.append(usage_event(body, '2026-12-09'))

    events = []
    totals = {'day': '2026-12-09', 'visitors': 1, 'sources': {}}
    monkeypatch.setattr(server, 'OPERATOR_KEY', KEY)
    monkeypatch.setattr(server, 'daily_usage', SimpleNamespace(record=record, today=lambda: totals))
    assert request(endpoint, '/api/operator/usage', {})[0] == 403
    assert request(endpoint, '/api/operator/usage', method='GET')[0] == 404
    assert request(endpoint, '/api/operator/usage', {}, {'X-Paipu-Operator-Key': 'wrong'})[0] == 403
    status, _, response = request(endpoint, '/api/operator/usage', {}, {'X-Paipu-Operator-Key': KEY})
    assert status == 200 and json.loads(response) == totals

    path = '/api/usage/event'
    replay = {'source': 'miai', 'success': True}
    assert request(endpoint, path, replay, {'Origin': 'https://elsewhere.example'})[0] == 400
    assert request(endpoint, path, {'source': 'miai', 'success': 1})[0] == 400
    assert request(endpoint, path, replay)[0] == 200
    browser = 'a' * 32
    visit = {'source': 'visit', 'browser': browser}
    assert request(endpoint, path, visit)[0] == 200
    assert events[0] == ('2026-12-09', 'miai', '', 1)
    assert events[1] == usage_event(visit, '2026-12-09')
    assert browser not in events[1][2] and len(events[1][2]) == 64
    assert events[1][2] != usage_event(visit, '2026-12-10')[2]


def test_operator_management_is_protected_without_disabling_public_replay(endpoint):
    owner = ServiceAccount('owner@example.com', 'kr', server.Session)
    owner.enroll(server.Session(0, 0, email='owner@example.com', uid='secret-user',
                               token='secret-token', device_id='secret-device'))
    with patch.object(server, 'service_account', owner), patch.object(server, 'OPERATOR_KEY', KEY), patch.object(
            regional_auth, 'regional_client') as provider, patch.object(server, 'fetch_from_mahjongsoul', return_value={'log':[]}) as fetch:
        for path, data in [('/api/auth/send-code', {'service_account':True}),
                           ('/api/auth/send-code', {'email':'owner@example.com'}),
                           ('/api/auth/verify', {'code':'123456'}), ('/api/auth/logout', {}), ('/api/auth/accounts', {})]:
            for candidate in ['', 'wrong-key']:
                status, _, raw = request(endpoint, path, data, {'X-Paipu-Operator-Key':candidate})
                assert status == 403
                assert json.loads(raw)['code'] == 'OPERATOR_AUTH_REQUIRED'
                assert KEY.encode() not in raw and b'secret-token' not in raw
        with patch.object(server, 'service_pool', AccountPool([owner])):
            status, _, raw = request(endpoint, '/api/auth/accounts', {}, {'X-Paipu-Operator-Key':KEY})
            assert status == 200 and json.loads(raw)['accounts'][0]['email'] == owner.email
            assert b'secret-token' not in raw and b'secret-device' not in raw and b'secret-user' not in raw
            assert owner.email.encode() not in request(endpoint, '/api/auth/status')[2]
        provider.assert_not_called()
        status, _, _ = request(endpoint, '/api/convert', {'url':URL})
        assert status == 200
        fetch.assert_called_once()
        assert request(endpoint, '/api/auth/logout', {}, {'X-Paipu-Operator-Key':KEY})[0] == 401
        with patch.object(server, 'OPERATOR_KEY', ''):
            assert request(endpoint, '/api/auth/send-code', {'service_account':True})[0] == 403
        assert owner.ready_session().token == 'secret-token'


def test_public_responses_do_not_expose_credentials_and_include_browser_policies(endpoint):
    for path in ['/', '/app.js', '/api/auth/status', '/.env', '/../../server.py', '/public/']:
        status, headers, raw = request(endpoint, path)
        assert headers['X-Frame-Options'] == 'DENY'
        assert headers['Referrer-Policy'] == 'no-referrer'
        assert "frame-ancestors 'none'" in headers['Content-Security-Policy']
        assert "script-src 'self'" in headers['Content-Security-Policy']
        assert "'unsafe-inline'" not in headers['Content-Security-Policy']
        assert 'Python' not in headers['Server']
        if path in ['/.env', '/../../server.py', '/public/']:
            assert status == 404
    for path in ['/server.py', '/%2e%2e/server.py', '/.env']:
        assert request(endpoint, path, method='HEAD')[0] == 404
    with patch.dict('os.environ', {'PUBLIC_HTTPS':'1'}):
        assert request(endpoint, '/')[1]['Strict-Transport-Security'] == 'max-age=15552000'


def test_embedded_mascot_policy_is_limited_to_the_trusted_favicon(endpoint):
    import base64
    from pathlib import Path
    import xml.etree.ElementTree as ET
    status, headers, raw = request(endpoint, '/assets/favicon.svg')
    assert status == 200 and {k.lower():v for k,v in headers.items()}['content-type'].startswith('image/svg+xml')
    assert "default-src 'none'" in headers['Content-Security-Policy']
    assert 'img-src data:' in headers['Content-Security-Policy']
    assert 'script-src' not in headers['Content-Security-Policy']
    image = ET.fromstring(raw).find('{http://www.w3.org/2000/svg}image')
    assert base64.b64decode(image.attrib['href'].split(',',1)[1]) == (Path(server.PUBLIC)/'assets/mascot.webp').read_bytes()
    for path in ['/', '/app.js', '/api/auth/status', '/assets/mascot.webp']:
        policy = request(endpoint,path)[1]['Content-Security-Policy']
        assert "img-src 'self';" in policy and 'data:' not in policy


def test_cross_site_body_type_and_oversize_are_rejected_before_fetch(endpoint):
    with patch.object(server, 'fetch_from_mahjongsoul') as fetch:
        for headers in [{'Origin':'https://evil.example'}, {'Origin':'null'},
                        {'Sec-Fetch-Site':'cross-site'}, {'Content-Type':'text/plain'},
                        {'Content-Type':'application/json-evil'}]:
            assert request(endpoint, '/api/convert', {'url':URL}, headers)[0] == 400
        assert request(endpoint, '/api/convert', {'url':'x'*17000})[0] == 400
        fetch.assert_not_called()


def test_ambiguous_http_framing_is_rejected(endpoint):
    for headers in [b'Content-Length: 2\r\nContent-Length: 2',
                    b'Content-Length: 2\r\nTransfer-Encoding: chunked']:
        with socket.create_connection(('127.0.0.1', endpoint), timeout=3) as connection:
            connection.sendall(b'POST /api/convert HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n'+headers+b'\r\nConnection: close\r\n\r\n{}')
            assert b'400' in connection.recv(4096).split(b'\r\n',1)[0]


def test_rate_limit_memory_is_bounded():
    server.auth_attempts.clear()
    try:
        for _ in range(3):
            server._throttle('same-client', 3, 60)
        with pytest.raises(server.RateLimited):
            server._throttle('same-client', 3, 60)
        now=time.monotonic()
        server.auth_attempts.update({f'client-{i}':[now] for i in range(4096)})
        with pytest.raises(server.RateLimited):
            server._throttle('another-client')
        assert len(server.auth_attempts) <= 4097
    finally:
        server.auth_attempts.clear()


def test_overloaded_server_rejects_extra_connection_and_recovers():
    api=server.BoundedHTTPServer(('127.0.0.1',0),server.Handler,max_connections=2)
    worker=threading.Thread(target=api.serve_forever,daemon=True)
    worker.start()
    clients=[]
    try:
        for _ in range(2):
            connection=socket.create_connection(('127.0.0.1',api.server_port),timeout=3)
            connection.sendall(b'GET / HTTP/1.1\r\n')  # Deliberately unfinished local request.
            clients.append(connection)
        assert request(api.server_port,'/')[0] == 503
        for connection in clients:
            connection.close()
        clients.clear()
        for _ in range(20):
            status=request(api.server_port,'/')[0]
            if status==200:
                break
            threading.Event().wait(0.01)
        assert status == 200
    finally:
        for connection in clients:
            connection.close()
        api.shutdown()
        worker.join()
        api.server_close()

FRONTEND = 'https://paipu-select-web.onrender.com'


def test_static_frontend_cors_does_not_open_operator_apis(endpoint):
    for origin in [FRONTEND, 'https://evil.example', FRONTEND+'.evil.example']:
        status, headers, _ = request(endpoint, '/api/convert', headers={
            'Origin':origin,'Access-Control-Request-Method':'POST',
            'Access-Control-Request-Headers':'content-type,x-paipu-visitor'},method='OPTIONS')
        assert status == (204 if origin==FRONTEND else 403)
        assert headers.get('Access-Control-Allow-Origin') == (FRONTEND if origin==FRONTEND else None)
    status, headers, _ = request(endpoint, '/api/auth/accounts', headers={
        'Origin':FRONTEND,'Access-Control-Request-Method':'POST'},method='OPTIONS')
    assert status==403 and 'Access-Control-Allow-Origin' not in headers
    status, _, _ = request(endpoint, '/api/auth/accounts', {}, {
        'Origin':FRONTEND,'Sec-Fetch-Site':'cross-site','X-Paipu-Operator-Key':KEY})
    assert status==400


def test_static_frontend_queue_ownership_without_cookies(endpoint):
    owner = ServiceAccount('owner@example.com','jp',server.Session)
    owner.enroll(server.Session(0,0,email=owner.email,region='jp',uid='secret-id',
                               token='secret-token',device_id='secret-device'))
    common={'Origin':FRONTEND,'Sec-Fetch-Site':'cross-site'}
    with patch.object(server,'service_account',owner), patch.object(server,'service_pool',AccountPool([owner])), patch.object(
            server,'fetch_from_mahjongsoul',return_value={'log':[]}) as fetch:
        status, headers, raw = request(endpoint,'/api/convert',{'url':URL},common)
        assert status==202
        token=headers['X-Paipu-Visitor']
        assert len(token)==57 and 'secret' not in token
        assert headers['Access-Control-Allow-Origin']==FRONTEND
        assert 'Access-Control-Allow-Credentials' not in headers
        job=json.loads(raw)['job']
        path='/api/convert/status?job='+job
        assert request(endpoint,path,headers=common)[0]==404
        for _ in range(30):
            status, _, raw=request(endpoint,path,headers={**common,'X-Paipu-Visitor':token})
            if status!=202:break
            time.sleep(.01)
        assert status==200 and json.loads(raw)=={'log':[]}
        assert request(endpoint,path,headers={**common,'X-Paipu-Visitor':token[:-1]+'x'})[0]==404
        fetch.assert_called_once()


def test_maintenance_serves_notice_and_blocks_replay_before_admission(endpoint):
    with patch.object(server, 'MAINTENANCE', True), patch.object(
            server.replay_admission, 'run', side_effect=AssertionError('replay during maintenance')):
        status, headers, page = request(endpoint, '/?paipu=test')
        assert status == 200 and headers['Cache-Control'] == 'no-store'
        assert b'mascot-apology.webp' in page and b'convertUrlBtn' not in page
        for method, path, data in [('POST', '/api/convert', {'url': URL}),
                                   ('GET', '/api/convert/status', None)]:
            status, _, raw = request(endpoint, path, data, method=method)
            assert status == 503 and json.loads(raw)['code'] == 'SERVICE_MAINTENANCE'
        assert json.loads(request(endpoint, '/api/health')[2])['maintenance'] is True
        assert b'operatorKeyInput' in request(endpoint, '/?setup=1')[2]


def password_config(password):
    salt, key = b's' * 16, b'k' * 32
    return ':'.join((salt.hex(), password_digest(password, salt).hex(), key.hex()))


def test_private_session_expires_and_requires_the_same_password_config():
    now = 1_800_000_000
    password = 'fixture browser password'
    config = password_config(password)
    access = PrivateAccess(config, clock=lambda: now, monotonic=lambda: now)
    assert access.log_in('wrong password') is None
    token = access.log_in(password)
    assert access.session_id(token)
    assert PrivateAccess(config, clock=lambda: now).session_id(token)
    assert PrivateAccess(password_config('new password'), clock=lambda: now).session_id(token) is None
    assert access.session_id(token[:-1] + ('a' if token[-1] != 'a' else 'b')) is None
    for _ in range(ATTEMPT_LIMIT - 2):
        assert access.log_in('wrong password') is None
    with pytest.raises(AccessRateLimited) as limited:
        access.log_in(password)
    assert limited.value.retry_after == ATTEMPT_WINDOW
    now += ATTEMPT_WINDOW
    assert access.log_in(password)
    now += SESSION_LIFETIME - ATTEMPT_WINDOW
    assert access.session_id(token) is None


def test_majsoul_and_shared_reports_are_public_without_operator_access(endpoint, monkeypatch):
    password = 'local entry test password'
    access = PrivateAccess(password_config(password))
    outcome = {'log': ['replay from the shared conversion service']}
    fetches = []
    monkeypatch.setattr(server, 'PRIVATE_ACCESS', True)
    monkeypatch.setattr(server, 'REPLAY_PROVIDER', 'ricochet')
    monkeypatch.setattr(server, 'private_access', access)
    monkeypatch.setattr(server, 'service_pool', SimpleNamespace(registry=True))
    monkeypatch.setattr(server, 'service_mode', object())
    monkeypatch.setattr(server, 'maintenance_enabled', lambda: True)
    monkeypatch.setattr(server, 'report_importer', SimpleNamespace(
        load=lambda url: outcome, load_majsoul=lambda url: fetches.append(url) or outcome))
    monkeypatch.setattr(server, 'OPERATOR_KEY', KEY)
    monkeypatch.setenv('PUBLIC_HTTPS', '1')

    for page in ('/', '/index.html'):
        status, headers, body = request(endpoint, page)
        assert status == 200 and b'data-replay-scope="public"' in body
        assert b'id="accessForm"' not in body and password.encode() not in body
        assert 'X-Robots-Tag' not in headers
        assert headers['Cache-Control'] == 'no-store, private'
    for method in ('GET', 'HEAD'):
        status, headers, _ = request(endpoint, '/majsoul?setup=1', method=method)
        assert status == 303 and headers['Location'] == '/'
    assert b'operatorKeyInput' in request(endpoint, '/?setup=1')[2]
    replay = {'url': URL}
    assert request(endpoint, '/api/convert', replay, {'Origin': 'https://elsewhere.example'})[0] == 400
    assert request(endpoint, '/api/convert', {'url':'https://elsewhere.example/?paipu='+'a'*32})[0] == 400
    assert not fetches
    status, headers, payload = request(endpoint, '/api/convert', replay)
    assert status == 200 and headers['X-Paipu-Source'] == 'ricochet'
    assert json.loads(payload) == outcome and fetches == [URL]
    assert request(endpoint, '/api/convert/status?job=' + 'a'*32)[0] == 401
    assert request(endpoint, '/api/mortal/import', {'report':'example'})[0] == 401
    report = {'url':'https://gokujan.com/review/'+'a'*16}
    assert json.loads(request(endpoint, '/api/reports/import', report)[2]) == {'record': outcome}
    assert request(endpoint, '/api/reports/import', report, {'Origin': 'https://elsewhere.example'})[0] == 400
    assert request(endpoint, '/api/invites/redeem', {'code':'a'*32})[0] == 404
    assert request(endpoint, '/api/operator/invites', {'action':'issue'})[0] == 404

    assert request(endpoint, '/api/access/login', {'password':password}, {'Origin':'https://wrong.example'})[0] == 400
    status, headers, _ = request(endpoint, '/api/access/login', {'password':'wrong password'})
    assert status == 403 and 'Set-Cookie' not in headers
    status, headers, body = request(endpoint, '/api/access/login', {'password':password})
    assert status == 200 and json.loads(body) == {'ok': True}
    assert 'HttpOnly; Secure; SameSite=Lax' in headers['Set-Cookie']
    guest = {'Cookie': headers['Set-Cookie'].split(';', 1)[0]}
    status, page_headers, _ = request(endpoint, '/majsoul', headers=guest)
    assert status == 303 and page_headers['Location'] == '/'
    assert 'ricochet.cn' not in page_headers['Content-Security-Policy']
    assert request(endpoint, '/api/auth/accounts', {}, guest)[0] == 403
    assert request(endpoint, '/api/convert', report, guest)[0] == 400
    assert fetches == [URL]
    monkeypatch.setattr(server, 'private_access', PrivateAccess(''))
    assert request(endpoint, '/api/convert', replay)[0] == 200
    assert request(endpoint, '/api/access/login', {'password':password})[0] == 503
    assert request(endpoint, '/majsoul', headers=guest)[0] == 303



@pytest.mark.parametrize('private', [True, False])
def test_direct_mode_never_delegates_or_requires_report_access(endpoint, monkeypatch, private):
    monkeypatch.setattr(server, 'PRIVATE_ACCESS', private)
    monkeypatch.setattr(server, 'REPLAY_PROVIDER', 'direct')
    monkeypatch.setattr(server, 'service_pool', SimpleNamespace(registry=True))
    monkeypatch.setattr(server, 'REPLAY_QUEUE_ENABLED', False)
    monkeypatch.setattr(server, 'report_importer', None)
    with patch.object(server, 'direct_replay', return_value=(200, {'log':[1]}, {})) as direct:
        status, headers, _ = request(endpoint, '/api/convert', {'url':URL})
        assert status == 200 and headers['X-Paipu-Source'] == 'direct'
        direct.side_effect = regional_auth.YostarResponseError('sdk_refresh','http_status',http_status=403)
        status, _, data = request(endpoint, '/api/convert', {'url':URL})
        assert status == 502 and json.loads(data)['upstream_status'] == 403
        assert direct.call_count == 2
        assert request(endpoint, '/api/convert/status?job=bad')[0] == 404
        monkeypatch.setattr(server, 'MAINTENANCE', True)
        assert request(endpoint, '/api/convert', {'url':URL})[0] == 503
        assert direct.call_count == 2
