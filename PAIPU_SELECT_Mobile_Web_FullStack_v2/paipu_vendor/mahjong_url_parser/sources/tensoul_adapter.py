"""Build Tenhou metadata locally and delegate hand parsing to tensoul 0.1.8.

The downloader assumes its bundled labels are exhaustive. Keep cfg read-only
and derive seats and match length from the replay, independent of room names.
"""
from datetime import datetime

from ms import protocol_pb2 as pb
from tensoul.cfg import cfg
from tensoul.constants import JPNAME, RUNES
from tensoul.model import Yaku
from tensoul.parser import MajsoulPaipuParser

HEAVENS_MODES = {501: 1, 502: 2, 503: 1, 504: 2}


class ReplayYaku(Yaku):
    def name(self, round, seat):
        try:
            return super().name(round, seat)
        except KeyError:
            return f"役#{self.id}"


class ReplayParser(MajsoulPaipuParser):
    def _parse_hu_le(self, hule):
        win = super()._parse_hu_le(hule)
        win.yaku = [ReplayYaku(y.id, y.val) for y in win.yaku]
        return win


def hands(data, tsumoloss_off):
    details = pb.GameDetailRecords.FromString(pb.Wrapper.FromString(data).data)
    records = (details.records if details.version < 210715 and details.records
               else (action.result for action in details.actions if action.result))
    parser = ReplayParser(tsumoloss_off=tsumoloss_off)
    for raw in records:
        event = pb.Wrapper.FromString(raw)
        if not event.name.startswith(".lq.Record"):
            raise ValueError("Unexpected replay event")
        parser.feed(getattr(pb, event.name[4:]).FromString(event.data))
    return [hand.dump() for hand in parser.getvalue()]


def convert(record):
    head = record.head
    meta, mode = head.config.meta, head.config.mode
    n = len(head.result.players)
    room = meta.mode_id
    custom = not room and (meta.room_id or meta.contest_uid)
    display = RUNES["sanma"][JPNAME] if n == 3 else ""
    length = mode.mode % 10 if mode.mode in (11, 12) else mode.mode
    if room in HEAVENS_MODES:
        display += "天上の戦"
        if length not in (1, 2):
            length = HEAVENS_MODES[room]
    elif room:
        entry = cfg["desktop"]["matchmode"]["map_"].get(str(room), {})
        display += entry.get("room_name_jp") or f"モード{room}"
    elif custom:
        display += RUNES["friendly" if meta.room_id else "tournament"][JPNAME]
    if length in (1, 2):
        display += RUNES["tonpuu" if length == 1 else "hanchan"][JPNAME]

    red = bool(room or mode.detail_rule.dora_count)
    rule = {"disp": display, "aka51": int(red and n == 4),
            "aka52": 2 if custom and mode.detail_rule.dora_count == 4 else int(red),
            "aka53": int(red)}
    ranks = cfg["level_definition"]["level_definition"]["map_"]
    names, dan, rates, scores = ["AI"] * n, [""] * n, [0] * n, [0] * (2 * n)
    for account in head.accounts:
        level = account.level3 if n == 3 and account.level3.id else account.level
        names[account.seat] = account.nickname
        dan[account.seat] = ranks.get(str(level.id), {}).get("full_name_jp", "")
        rates[account.seat] = level.score
    for player in head.result.players:
        scores[2 * player.seat] = player.part_point_1
        scores[2 * player.seat + 1] = player.total_point / 1000

    title = display + (f": {custom}" if custom else "")
    return {
        "ver": "2.3", "ref": head.uuid, "ratingc": f"PF{n}", "rule": rule,
        "lobby": 0, "dan": dan, "rate": rates, "sx": ["C"] * n,
        "name": names, "sc": scores,
        "title": [title, datetime.fromtimestamp(head.end_time).strftime("%Y-%m-%d %H:%M:%S")],
        "log": hands(record.data, bool(custom and n == 3 and not mode.detail_rule.have_zimosun)),
    }
