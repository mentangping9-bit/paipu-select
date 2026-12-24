"""Exercise a synthetic Jade Room replay through the production PF3 converter."""
import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
import subprocess

import pytest
from ms import protocol_pb2 as pb

import majsoul_client as game
from server import check_tenhou
from paipu_vendor.mahjong_url_parser.models import InvalidTenhouJson
from paipu_vendor.mahjong_url_parser.tenhou import validate_tenhou_json


def sanma_fixture():
    record = pb.ResGameRecord()
    head = record.head
    head.uuid = 'test-sanma'
    head.config.meta.mode_id = 24
    head.config.mode.mode = 2
    for i in range(3):
        account = head.accounts.add(seat=i, nickname=f'Player {i}')
        account.level.id = 10101
        account.level3.id = 20401
        account.level3.score = 777 + i
        head.result.players.add(seat=i, part_point_1=35000)
    details = pb.GameDetailRecords(version=210715)

    def add(event):
        details.actions.add(result=pb.Wrapper(
            name='.lq.' + event.DESCRIPTOR.name, data=event.SerializeToString()
        ).SerializeToString())

    for wind in (0, 1):
        add(pb.RecordNewRound(
            chang=wind, ju=0, scores=[35000]*3, doras=['2s'],
            tiles0='1m 1m 9m 9m 1p 2p 3p 1s 2s 3s 6s 7s 8s 4z'.split(),
            tiles1='1p 2p 3p 4p 5p 6p 7p 8p 9p 1z 1z 2z 2z'.split(),
            tiles2='4s 4s 5s 6s 7s 8s 9s 3z 3z 5z 5z 6z 6z'.split(),
        ))
        add(pb.RecordBaBei(seat=0, moqie=True))
        add(pb.RecordDealTile(seat=0, tile='9m'))
        if wind == 0:
            draw = pb.RecordNoTile()
            draw.scores.add(delta_scores=[0, 0, 0])
            add(draw)
        else:
            win = pb.RecordHule()
            h = win.hules.add(seat=0, zimo=True, qinjia=True, count=2,
                              fu=30, point_zimo_xian=1000)
            h.fans.add(id=1, val=1)
            h.fans.add(id=34, val=1)
            add(win)
    record.data = pb.Wrapper(name='.lq.GameDetailRecords',
                             data=details.SerializeToString()).SerializeToString()
    return record


def read(record):
    lobby = SimpleNamespace(fetch_game_record=AsyncMock(return_value=record))
    return asyncio.run(game._read_record(lobby, 'test-sanma', game.profile_for('jp')))


def test_jade_pf3_full_match_and_browser(tmp_path):
    record = sanma_fixture()
    match = check_tenhou(read(record))
    assert validate_tenhou_json(match).player_count == 3
    assert match['name'] == ['Player 0', 'Player 1', 'Player 2']
    assert match['rate'] == [777, 778, 779]
    assert record.head.accounts[0].level.id == 10101
    assert match['ratingc'] == 'PF3' and len(match['sc']) == 6
    assert [row[0][0] for row in match['log']] == [0, 4]
    for row in match['log']:
        assert len(row) == 14 and row[1] == [35000, 35000, 35000, 0]
        assert row[6] == ['f44']
    assert match['log'][0][13][0] == '流局'
    assert match['log'][1][13][0] == '和了'
    assert match['log'][1][13][1] == [2000, -1000, -1000, 0]
    assert '抜きドラ' in str(match['log'][1][13])
    path = tmp_path / 'pf3.json'
    path.write_text(json.dumps(match), encoding='utf-8')
    subprocess.run(['node', str(Path(__file__).with_name('check-sanma.js')), str(path)], check=True)


def test_missing_account_does_not_change_seat_count():
    record = sanma_fixture()
    del record.head.accounts[-1]
    assert check_tenhou(read(record))['name'] == ['Player 0', 'Player 1', 'AI']


def test_reject_unrelated_replay_and_invalid_seats():
    record = sanma_fixture()
    record.head.uuid = 'another-game'
    with pytest.raises(game.GameError, match='record_id'):
        read(record)
    record.head.uuid = 'test-sanma'
    record.head.result.players[2].seat = 1
    with pytest.raises(game.GameError, match='record_shape'):
        read(record)


def test_reject_mixed_record_and_invalid_padding():
    match = check_tenhou(read(sanma_fixture()))
    match['log'][1][1][3] = 1000
    with pytest.raises(InvalidTenhouJson):
        check_tenhou(match)
    match['log'][1][1][3] = 0
    match['log'][1][13:13] = [[], [], []]
    with pytest.raises(InvalidTenhouJson):
        check_tenhou(match)
