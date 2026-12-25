"""Exercise the actual protobuf -> tensoul -> HTTP JSON boundary, without auth.

Small anonymous protobuf fixture from honvl/Majsoul-to-NAGA, itself adapted from
AsaChiri/majsoul-naga under MIT; see LICENSE-converter-fixture. No account tokens.
"""
import base64
import json
from pathlib import Path
import subprocess
import time
import pytest

from ms.protocol_pb2 import ResGameRecord
from paipu_vendor.mahjong_url_parser.sources.majsoul import _convert_record
from server import check_tenhou
from test_sanma import sanma_fixture
from test_security import URL, endpoint, request


def test_heavens_sanma_through_public_queue_with_visitor_cookie(endpoint, monkeypatch):
    import server
    from replay_admission import ReplayQueue
    from service_account import AccountPool, ServiceAccount

    record = sanma_fixture()
    record.head.config.meta.mode_id = 504
    record.head.config.mode.mode = 12
    owner = ServiceAccount('owner@example.com', 'jp', server.Session)
    owner.enroll(server.Session(0, 0, email=owner.email, region='jp', uid='test',
                                token='test-token', device_id='test-device'))
    pool = AccountPool([owner])
    queue = ReplayQueue(server.replay_admission, server.public_fetch_error, timing=pool.queue_timing)
    monkeypatch.setattr(server, 'REPLAY_QUEUE_ENABLED', True)
    monkeypatch.setattr(server, 'REPLAY_PROVIDER', 'direct')
    monkeypatch.setattr(server, 'service_pool', pool)
    monkeypatch.setattr(server, 'replay_queue', queue)
    calls = []
    def fetch(url, session, account):
        assert account is owner
        calls.append(url)
        return check_tenhou(_convert_record(record))
    monkeypatch.setattr(server, 'fetch_from_mahjongsoul', fetch)
    status, headers, body = request(endpoint, '/api/convert', {'url': URL})
    assert status == 202 and headers['X-Paipu-Cache'] == 'QUEUED'
    cookie = headers['Set-Cookie'].split(';')[0]
    path = '/api/convert/status?job=' + json.loads(body)['job']
    assert request(endpoint, path)[0] == 404
    for _ in range(100):
        status, _, body = request(endpoint, path, headers={'Cookie': cookie})
        if status != 202:
            break
        time.sleep(.01)
    assert status == 200 and json.loads(body)['rule']['disp'] == '三天上の戦南喰'
    assert len(calls) == 1


@pytest.mark.parametrize('mode,seats,length', [(501,4,1), (502,4,2), (503,3,1), (504,3,2), (9999,4,2), (9999,3,1)])
def test_new_match_modes_preserve_replay_content_and_input(mode, seats, length):
    from tensoul.cfg import cfg
    record = sanma_fixture() if seats == 3 else ResGameRecord.FromString(
        base64.b64decode(Path(__file__).with_name('converter_record.res.b64').read_text()))
    record.head.config.mode.mode = length
    record.head.config.meta.mode_id = 24 if seats == 3 else 12
    before = check_tenhou(_convert_record(record))
    record.head.config.meta.mode_id = mode
    if mode in (503, 504):
        record.head.config.mode.mode = length + 10
    original = record.SerializeToString()
    after = check_tenhou(_convert_record(record))
    assert record.SerializeToString() == original
    assert str(mode) not in cfg['desktop']['matchmode']['map_']
    title = ('三' if seats == 3 else '') + ('天上の戦' if mode != 9999 else 'モード9999')
    title += '東喰' if length == 1 else '南喰'
    assert after['title'][0] == after['rule']['disp'] == title
    before['title'][0] = before['rule']['disp'] = title
    assert after == before


def test_actual_converter_output_is_json_normalized_and_frontend_readable(tmp_path):
    record=ResGameRecord()
    record.ParseFromString(base64.b64decode(Path(__file__).with_name('converter_record.res.b64').read_text()))
    produced=_convert_record(record)
    assert isinstance(produced['log'][0][0],tuple), 'keep a real tuple regression fixture'
    normalized=check_tenhou(produced)
    assert isinstance(normalized['log'][0][0],list)
    assert all(isinstance(hand[16],list) for hand in normalized['log'])
    assert json.dumps(normalized,ensure_ascii=False)==json.dumps(produced,ensure_ascii=False)
    payload=tmp_path/'converted.json';payload.write_text(json.dumps(normalized))
    result=subprocess.run(['node',str(Path(__file__).with_name('check.js')),str(payload)],capture_output=True,text=True)
    assert result.returncode==0,result.stdout+result.stderr
