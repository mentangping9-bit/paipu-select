import pytest

from miai_replay import from_miai_review
from shared_reports import GOKUJAN, MIAI, ReportImportError, gokujan_data_url, report_location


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
