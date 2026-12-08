import asyncio
import json
from pathlib import Path
from urllib.parse import quote

import pytest

import shared_reports
from miai_replay import from_miai_review
from shared_reports import GOKUJAN, MIAI, RICOCHET, ReportImportError, gokujan_data_url, report_location


def test_shared_link_and_download_stay_on_the_named_public_report():
    task = 'a' * 16
    assert report_location(f'{GOKUJAN}/review/{task}?round=2') == (GOKUJAN, task)
    assert report_location(f'{MIAI}/r/{"b" * 20}?at=0') == (MIAI, 'b' * 20)
    for unsafe in (f'https://gokujan.com.evil.example/review/{task}',
                   f'https://gokujan.com@evil.example/review/{task}',
                   f'{GOKUJAN}/review/{task}/other'):
        with pytest.raises(ReportImportError):
            report_location(unsafe)
    path = f'/api/v2/tasks/{task}/data?token=example.signed.token'
    assert gokujan_data_url({'data': {'jsonUrl': path}}, task) == GOKUJAN + path
    for unsafe in ('//evil.example' + path, path.replace(task, 'b' * 16), path + '&other=value'):
        with pytest.raises(ValueError):
            gokujan_data_url({'data': {'jsonUrl': unsafe}}, task)


def test_ricochet_guest_conversion_preserves_all_tenhou_hands(monkeypatch):
    record = json.loads(Path(__file__).with_name('fixture.json').read_text())
    replay = 'https://mahjongsoul.game.yo-star.com/kr/?paipu=public-match-example'
    urls = ['https://tenhou.net/6/#json=' + quote(json.dumps(dict(record, log=[hand])))
            for hand in record['log']]
    calls = []

    async def read(session, endpoint, provider, *, form):
        calls.append((endpoint, form))
        return json.dumps({'status': 1, 'data': [{'text': url} for url in urls]}).encode()

    monkeypatch.setattr(shared_reports, 'read_response', read)
    assert asyncio.run(shared_reports.download_report(RICOCHET, replay)) == record
    assert calls == [(RICOCHET + '/api/naga/analyze_majsoul_step1',
                      {'url': replay, 'game_index': '-1', 'id': '-1', 'ret_format': 'v2', 'src': 'mjs'})]
    urls[0] = urls[0].replace('tenhou.net', 'other.example')
    with pytest.raises(ReportImportError) as error:
        asyncio.run(shared_reports.download_report(RICOCHET, replay))
    assert error.value.status == 422


def test_ricochet_paces_new_replays_and_reuses_cached_results():
    now = 100
    calls = []

    async def download(origin, report_id):
        calls.append((origin, report_id))
        if report_id == 'provider-limit':
            raise ReportImportError(429, 'provider limit', wait=90)
        return {'log': [report_id]}

    importer = shared_reports.SharedReportImporter(download=download, clock=lambda: now)
    first = importer.load_majsoul('first')
    assert importer.load_majsoul('first') is first
    with pytest.raises(ReportImportError) as failure:
        importer.load_majsoul('second')
    assert (failure.value.status, failure.value.wait) == (429, 20)
    assert calls == [(RICOCHET, 'first')]

    now += 20
    with pytest.raises(ReportImportError) as failure:
        importer.load_majsoul('provider-limit')
    assert failure.value.wait == 90
    now += 20
    with pytest.raises(ReportImportError) as failure:
        importer.load_majsoul('second')
    assert failure.value.wait == 70
    assert importer.load_majsoul('first') is first
    assert importer.load(f'{MIAI}/r/{"a" * 20}') == {'log': ['a' * 20]}

    now = 1899
    assert importer.load_majsoul('first') is first
    now = 1900
    assert importer.load_majsoul('first') == first
    assert calls.count((RICOCHET, 'first')) == 2


def test_miai_turns_and_exact_score_rows_become_a_tenhou_record():
    players = ['east', 'south', 'west', 'north']
    hand = '1m 2m 3m 4m 5mr 6m 7p 8p 9p 5s 5s S F'.split()
    result = ['和了', [8000, -8000, 0, 0], [0, 1, 0, '満貫8000点', '立直(1飜)']]
    events = [
        {'type': 'start_game', 'names': players, 'rule': {'disp': '東喰赤'}},
        {'type': 'start_kyoku', 'bakaze': 'E', 'kyoku': 1, 'honba': 0, 'kyotaku': 0,
         'dora_marker': 'S', 'scores': [25000] * 4, 'tehais': [hand] * 4},
        {'type': 'tsumo', 'actor': 0, 'pai': '5p'},
        {'type': 'reach', 'actor': 0},
        {'type': 'dahai', 'actor': 0, 'pai': '5p', 'tsumogiri': True},
        {'type': 'reach_accepted', 'actor': 0},
        {'type': 'pon', 'actor': 2, 'target': 0, 'pai': '5p', 'consumed': ['5pr', '5p']},
        {'type': 'kakan', 'actor': 2, 'pai': '5p'},
        {'type': 'dora', 'dora_marker': '3p'},
        {'type': 'hora', 'actor': 0, 'target': 1, 'ura_markers': ['F']},
        {'type': 'end_kyoku'},
        {'type': 'end_game'},
    ]
    review = {'names': players, 'events': events, 'results': [result]}
    record = from_miai_review(review)
    row = record['log'][0]
    assert len(row) == 17 and row[0] == [0, 0, 0] and row[2:4] == [[42, 23], [46]]
    assert row[4][4] == 51 and row[5:7] == [[25], ['r60']]
    assert row[11:13] == [['52p2525'], ['52k252525']]
    assert record['name'] == players and row[16] == result
    events[2]['pai'] = '?'
    with pytest.raises(ValueError):
        from_miai_review(review)
