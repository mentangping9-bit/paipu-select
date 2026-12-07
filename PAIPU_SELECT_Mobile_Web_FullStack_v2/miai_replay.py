"""Build a Tenhou record from the complete moves and score rows in a Miai review."""
import re

from tensoul.model import ChiSymbol, DaiminkanSymbol, DiscardSymbol, KakanSymbol, PonSymbol, Tile
from tensoul.utils import relative_seating


WINDS = ('E', 'S', 'W', 'N')
HONORS = 'ESWNPFC'
TILE = re.compile(r'[1-9][mps]|5[mps]r|[ESWNPFC]')


def tile(value):
    if not isinstance(value, str) or not TILE.fullmatch(value):
        raise ValueError('Incomplete replay tile')
    if value in HONORS:
        return Tile.parse(f'{HONORS.index(value) + 1}z')
    if value.endswith('r'):
        return Tile.parse('0' + value[1])
    return Tile.parse(value)


def seat(value):
    if type(value) is not int or not 0 <= value < 4:
        raise ValueError('Invalid seat')
    return value


class Hand:
    def __init__(self, event):
        kyoku, honba, sticks = event['kyoku'], event['honba'], event['kyotaku']
        if (type(kyoku) is not int or not 1 <= kyoku <= 4 or
                any(type(n) is not int or n < 0 for n in (honba, sticks)) or event['bakaze'] not in WINDS):
            raise ValueError('Invalid round')
        self.round = [WINDS.index(event['bakaze']) * 4 + kyoku - 1, honba, sticks]
        self.scores = event['scores']
        if len(self.scores) != 4 or any(type(score) is not int for score in self.scores):
            raise ValueError('Incomplete scores')
        self.hands = [[tile(p).encode_tenhou() for p in hand] for hand in event['tehais']]
        if len(self.hands) != 4 or any(len(hand) != 13 for hand in self.hands):
            raise ValueError('Incomplete starting hands')
        self.dora = [tile(event['dora_marker']).encode_tenhou()]
        self.ura = []
        self.draws = [[], [], [], []]
        self.discards = [[], [], [], []]
        self.reaches = set()
        self.pons = [{}, {}, {}, {}]

    def add(self, event):
        kind = event['type']
        if kind in ('reach_accepted', 'ryukyoku'):
            return  # The provider's Tenhou score row already records the result.
        if kind == 'dora':
            self.dora.append(tile(event['dora_marker']).encode_tenhou())
            return
        if kind == 'hora':
            markers = [tile(p).encode_tenhou() for p in event['ura_markers']]
            if self.ura and markers and self.ura != markers:
                raise ValueError('Inconsistent ura dora')
            if markers:
                self.ura = markers
            return
        actor = seat(event['actor'])
        draws, discards = self.draws[actor], self.discards[actor]
        if kind == 'tsumo':
            draws.append(tile(event['pai']).encode_tenhou())
        elif kind == 'reach':
            self.reaches.add(actor)
        elif kind == 'dahai':
            if type(event['tsumogiri']) is not bool:
                raise ValueError('Invalid discard')
            discards.append(DiscardSymbol(tile(event['pai']), event['tsumogiri'], actor in self.reaches).encode_tenhou())
            self.reaches.discard(actor)
        elif kind == 'ankan':
            consumed = [tile(p) for p in event['consumed']]
            if len(consumed) != 4 or len({p.deaka() for p in consumed}) != 1:
                raise ValueError('Invalid closed kan')
            a, b, c, d = [p.encode_tenhou() for p in consumed]
            discards.append(f'{a}{b}{c}a{d}')
        elif kind == 'kakan':
            added = tile(event['pai'])
            pon = self.pons[actor].pop(added.deaka())
            discards.append(KakanSymbol(pon.a, pon.b, pon.tile, added, pon.feeder_relative).encode_tenhou())
        elif kind in ('chi', 'pon', 'daiminkan'):
            called = tile(event['pai'])
            consumed = [tile(p) for p in event['consumed']]
            target = seat(event['target'])
            if target == actor or (kind == 'chi' and (actor - target) % 4 != 1):
                raise ValueError('Invalid caller')
            relative = relative_seating(actor, target)
            if kind == 'chi':
                call = ChiSymbol(*consumed, called)
            elif kind == 'pon':
                call = PonSymbol(*consumed, called, relative)
                self.pons[actor][called.deaka()] = call
            else:
                call = DaiminkanSymbol(*consumed, called, relative)
                discards.append(0)
            draws.append(call.encode_tenhou())
        else:
            raise ValueError('Unsupported replay event')

    def finish(self, result):
        if self.reaches or not isinstance(result, list) or not result or not isinstance(result[0], str):
            raise ValueError('Incomplete round')
        row = [self.round, self.scores, self.dora, self.ura]
        for hand, draws, discards in zip(self.hands, self.draws, self.discards, strict=True):
            row.extend((hand, draws, discards))
        row.append(result)
        return row


def from_miai_review(review):
    names, events, results = review['names'], review['events'], review['results']
    if (not isinstance(names, list) or len(names) != 4 or not all(isinstance(n, str) for n in names) or
            not isinstance(events, list) or not 2 < len(events) <= 18000 or
            not isinstance(results, list) or not 1 <= len(results) <= 120 or
            events[0]['type'] != 'start_game' or events[-1]['type'] != 'end_game'):
        raise ValueError('Unsupported match')
    rule = events[0]['rule']
    if not isinstance(rule, dict) or events[0]['names'] != names:
        raise ValueError('Missing replay metadata')
    rounds, hand = [], None
    for event in events[1:-1]:
        kind = event['type']
        if kind == 'start_kyoku' and hand is None:
            hand = Hand(event)
        elif hand is None:
            raise ValueError('Move outside of a round')
        elif kind == 'end_kyoku':
            rounds.append(hand.finish(results[len(rounds)]))
            hand = None
        else:
            hand.add(event)
    if hand is not None or len(rounds) != len(results):
        raise ValueError('Incomplete review')
    return {'title': [rule.get('disp', 'Miai'), ''], 'name': names, 'rule': rule, 'log': rounds}
