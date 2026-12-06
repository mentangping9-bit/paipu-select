import asyncio
from contextlib import redirect_stdout
import gzip
import html
import io
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

import mortal_report as m

RECORD = json.loads(Path(__file__).with_name("fixture.json").read_text())
PARTS = [dict(RECORD, log=[hand]) for hand in RECORD['log']]
FILE = '0123456789abcdef.json'
OTHER = '1123456789abcdef.json'

class Response:
    def __init__(self, status, data=b'', **headers):
        self.status, self.headers, self.data = status, headers, data
        self.content = self
    async def __aenter__(self): return self
    async def __aexit__(self, *exc): pass
    async def iter_chunked(self, count):
        for start in range(0, len(self.data), 37):
            yield self.data[start:start+37]

def read(response, name=FILE):
    opts = {}
    class Session:
        def __init__(self, **kw): opts['session']=kw
        async def __aenter__(self): return self
        async def __aexit__(self, *exc): pass
        def get(self, url, **kw):
            opts.update(url=url, get=kw)
            return response
    with patch.object(m.aiohttp, 'ClientSession', Session):
        record=asyncio.run(m.download_report(name))
    return record, opts

class MortalReports(unittest.TestCase):
    def test_public_get_preserves_payments_and_strips_review(self):
        wire=gzip.compress(json.dumps({'review': {'private': 14}, 'split_logs': PARTS}).encode())
        record, opts=read(Response(200, wire, **{'Content-Encoding':'gzip'}))
        self.assertEqual(record, RECORD)
        self.assertEqual(opts['url'], 'https://mjai.ekyu.moe/report/'+FILE)
        self.assertFalse(opts['get']['allow_redirects'])
        self.assertFalse(opts['session']['trust_env'])
        self.assertIsInstance(opts['session']['cookie_jar'], m.aiohttp.DummyCookieJar)
    def test_html_and_limits(self):
        raw='<textarea>ignored</textarea>'+''.join('<textarea readonly>'+html.escape(json.dumps(p))+'</textarea>' for p in PARTS)
        self.assertEqual(read(Response(200, raw.encode()),FILE[:-4]+'html')[0],RECORD)
        with patch.object(m,'MAX_REPORT_BYTES',256), self.assertRaises(m.MortalImportError) as err:
            read(Response(200,gzip.compress(b'x'*5000),**{'Content-Encoding':'gzip'}))
        self.assertEqual(err.exception.code,'MORTAL_REPORT_TOO_LARGE')
        with self.assertRaises(m.MortalImportError):
            read(Response(200,b'<html>not a record</html>'))
    def test_disabled_survives_a_new_instance_without_a_provider_request(self):
        async def never(_): raise AssertionError('disabled importer contacted publisher')
        for _ in range(2):
            service=m.MortalImporter(never,enabled=False)
            self.assertFalse(service.available())
            with self.assertRaises(m.MortalImportError) as err: service.load(FILE)
            self.assertEqual(err.exception.code,'MORTAL_IMPORT_PAUSED')

    def test_classic_html_is_available_with_json_disabled(self):
        calls = []

        async def public(name):
            calls.append(name)
            return RECORD

        classic = FILE.removesuffix('.json') + '.html'
        service = m.MortalImporter(public, enabled=False, classic_enabled=True)
        self.assertEqual(service.load(classic), RECORD)
        self.assertEqual(service.load(classic), RECORD)
        self.assertFalse(service.available())
        with self.assertRaises(m.MortalImportError) as err:
            service.load(FILE)
        self.assertEqual(err.exception.code, 'MORTAL_IMPORT_PAUSED')
        self.assertEqual(calls, [classic])

    def test_rejections_preserved_and_do_not_retarget(self):
        for status,code in [(301,'MORTAL_UPSTREAM_ERROR'),(403,'MORTAL_ACCESS_DENIED'),(404,'MORTAL_REPORT_NOT_FOUND'),(410,'MORTAL_REPORT_NOT_FOUND'),(429,'MORTAL_RATE_LIMIT'),(503,'MORTAL_UPSTREAM_ERROR')]:
            with self.subTest(status=status), self.assertRaises(m.MortalImportError) as e:
                read(Response(status,**{'Retry-After':'123'}))
            self.assertEqual((e.exception.upstream,e.exception.code),(status,code))
            if status in (429,503): self.assertEqual(e.exception.retry_after,123)
        with self.assertRaises(m.MortalImportError) as e: read(Response(200,**{'cf-mitigated':'challenge'}))
        self.assertEqual(e.exception.code,'MORTAL_ACCESS_DENIED')
        calls=[]
        async def denied(name):
            calls.append(name);raise m.MortalImportError(503,'MORTAL_ACCESS_DENIED','denied',upstream=403)
        service=m.MortalImporter(denied)
        for invalid in ['https://example.org/report/'+FILE,'../'+FILE,'ABCD.json',None]:
            with self.assertRaises(m.MortalImportError): service.load(invalid)
        with redirect_stdout(io.StringIO()):
            for name in [FILE,OTHER]:
                with self.assertRaises(m.MortalImportError) as e: service.load(name)
                self.assertEqual(e.exception.payload()['upstream_status'],403)
        self.assertEqual(calls,[FILE])
    def test_cache_coalesces_and_limits_distinct_requests(self):
        entered,release=threading.Event(),threading.Event()
        calls,out=[],[]
        async def public(name):
            calls.append(name);entered.set();release.wait(2);return RECORD
        now=[100.]
        service=m.MortalImporter(public,lambda: now[0])
        a=threading.Thread(target=lambda:out.append(service.load(FILE)))
        b=threading.Thread(target=lambda:out.append(service.load(FILE)))
        a.start();self.assertTrue(entered.wait(1));b.start()
        try:
            with self.assertRaises(m.MortalImportError) as e: service.load(OTHER)
            self.assertEqual(e.exception.code,'MORTAL_BUSY')
        finally: release.set()
        a.join(3);b.join(3)
        self.assertEqual(out,[RECORD,RECORD]);self.assertEqual(service.load(FILE),RECORD)
        self.assertEqual(calls,[FILE])
        now[0]+=m.MIN_INTERVAL+1
        self.assertEqual(service.load(OTHER),RECORD)
        self.assertEqual(calls,[FILE,OTHER])
