/* Mahjong Soul PF3 (tensoul) -> three-seat mjai. All work stays in the browser. */
(() => {
  'use strict';

  const seats = [0, 1, 2];
  const honors = ['E', 'S', 'W', 'N', 'P', 'F', 'C'];
  function check(ok) {
    if (!ok) throw new Error('3인마작 패보의 진행 순서나 점수를 확인할 수 없습니다.');
  }

  function tile(n) {
    if (n === 52 || n === 53) return n === 52 ? '5pr' : '5sr';
    if (Number.isInteger(n) && n >= 41 && n <= 47) return honors[n - 41];
    check(Number.isInteger(n) && (n === 11 || n === 19 ||
      (n >= 21 && n <= 39 && n !== 30)));
    return (n % 10) + 'mps'[Math.floor(n / 10) - 1];
  }

  function points(scores) {
    check(Array.isArray(scores) && scores.every(Number.isSafeInteger) &&
      (scores.length === 3 || (scores.length === 4 && scores[3] === 0)));
    return scores.slice(0, 3);
  }

  // The position of p/m encodes the supplier in tensoul's four-position notation.
  function incoming(token, actor) {
    if (Number.isInteger(token)) return {type:'tsumo', actor, pai:tile(token)};
    check(typeof token === 'string' && /^(?:\d\d)*[pm](?:\d\d)+$/.test(token));
    const mark = token.search(/[pm]/);
    const pon = token[mark] === 'p';
    const tiles = token.match(/\d\d/g).map(n => tile(Number(n)));
    check(tiles.length === (pon ? 3 : 4) && (pon || mark !== 4));
    const [pai] = tiles.splice(mark / 2, 1);
    const relative = mark === 6 ? 2 : mark / 2;
    const target = (actor + 3 - relative) % 4;
    check(target < 3 && target !== actor);
    return {type:pon ? 'pon' : 'daiminkan', actor, target, pai, consumed:tiles};
  }

  function outgoing(token, take) {
    const {actor} = take;
    if (take.type === 'daiminkan') {
      check(token === 0);
      return null;
    }
    if (token === undefined) return null; // self-draw or abort
    if (token === 'f44') return {type:'kita', actor, pai:'N'};
    if (typeof token === 'string' && /^(?:\d\d)*[ak](?:\d\d)+$/.test(token)) {
      const consumed = token.match(/\d\d/g).map(n => tile(Number(n)));
      check(consumed.length === 4);
      if (token.includes('a')) return {type:'ankan', actor, consumed};
      const [pai] = consumed.splice(token.indexOf('k') / 2, 1);
      return {type:'kakan', actor, pai, consumed};
    }
    const reach = typeof token === 'string' && /^r\d\d$/.test(token);
    const num = reach ? Number(token.slice(1)) : token;
    check(take.type === 'tsumo' || (!reach && num !== 60));
    return {type:'dahai', actor, pai:num === 60 ? take.pai : tile(num), tsumogiri:num === 60};
  }

  // A hand stores a separate draw/discard stream for each seat. A pon can
  // interrupt normal turn order. If the same discard occurs twice, only keep
  // a traversal that consumes every stream and agrees with the recorded win.
  function turns(hand, dealer) {
    const streams = seats.map(actor => {
      const draws = hand[5 + 3 * actor], discards = hand[6 + 3 * actor];
      check(draws.length <= 80 && draws.length - discards.length >= 0 &&
        draws.length - discards.length <= 1);
      return draws.map((token, i) => {
        const take = incoming(token, actor);
        const drop = outgoing(discards[i], take);
        return {take, drop, reach:String(discards[i]).startsWith('r')};
      });
    });
    const result = hand[13];
    const total = streams.reduce((n, stream) => n + stream.length, 0);
    const index = [0, 0, 0], path = [], failed = new Set();
    const peek = seat => streams[seat][index[seat]];
    function walk(actor) {
      const move = peek(actor);
      if (!move) return false;
      const key = actor + ':' + index.join(',');
      if (failed.has(key)) return false;
      check(failed.size < 4096);
      index[actor]++;
      path.push(move);
      const {drop, take} = move;
      if (path.length === total) {
        if (result[0] !== '和了') return true;
        const [winner, target] = result[2] || [];
        if (winner === target ? actor === winner && !drop && take.type === 'tsumo'
                              : actor === target && drop) return true;
      } else if (drop?.type === 'dahai') {
        for (const seat of seats) {
          const call = peek(seat)?.take;
          if (call?.target === actor && call.pai === drop.pai && walk(seat)) return true;
        }
        const next = (actor + 1) % 3;
        if (peek(next)?.take.type === 'tsumo' && walk(next)) return true;
      } else if (drop || take.type === 'daiminkan') {
        if (peek(actor)?.take.type === 'tsumo' && walk(actor)) return true;
      }
      index[actor]--;
      path.pop();
      failed.add(key);
      return false;
    }
    check(peek(dealer)?.take.type === 'tsumo' && walk(dealer));
    return path;
  }

  function finish(hand, events) {
    const result = hand[13];
    if (result[0] === '和了') {
      check(result.length >= 3 && result.length % 2 === 1);
      for (let i = 1; i < result.length; i += 2) {
        check(Array.isArray(result[i + 1]));
        const [actor, target, liable] = result[i + 1];
        check(seats.includes(actor) && seats.includes(target));
        const win = {type:'hora', actor, target, deltas:points(result[i]), ura_markers:hand[3].map(tile)};
        if (seats.includes(liable) && liable !== actor) win.pao = liable;
        events.push(win);
      }
    } else {
      const reason = {'流局':'fanpai', '流し満貫':'nagashimangan', '九種九牌':'kyushukyuhai',
        '四槓散了':'sukaikan', '四開槓':'sukaikan'}[result[0]];
      check(typeof reason === 'string');
      events.push({type:'ryukyoku', reason, deltas:points(result[1] || [0, 0, 0])});
    }
    events.push({type:'end_kyoku'});
  }

  function addHand(hand, events) {
    const [round, honba, kyotaku] = hand[0];
    const dealer = round % 4;
    check(dealer < 3 && Number.isInteger(honba) && Number.isInteger(kyotaku));
    const tehais = seats.map(seat => hand[4 + 3 * seat].map(tile));
    check(tehais.every(tiles => tiles.length === 13));
    const markers = hand[2].map(tile);
    check(markers.length >= 1 && markers.length <= 5);
    events.push({type:'start_kyoku', bakaze:honors[Math.floor(round / 4)], kyoku:dealer + 1,
      honba, kyotaku, oya:dealer, scores:points(hand[1]), tehais, dora_marker:markers[0]});
    let marker = 1, delayed = false;
    function flip() {
      check(marker < markers.length);
      events.push({type:'dora', dora_marker:markers[marker++]});
    }
    const order = turns(hand, dealer);
    for (const [i, {take, drop, reach}] of order.entries()) {
      events.push(take);
      if (take.type === 'daiminkan') {
        delayed = true;
        continue;
      }
      if (!drop) continue;
      if (delayed && drop.type !== 'kita') flip();
      if (reach) events.push({type:'reach', actor:take.actor});
      events.push(drop);
      if (delayed && drop.type === 'kita') flip();
      delayed = drop.type === 'kakan';
      if (drop.type === 'ankan' && marker < markers.length) flip();
      if (reach && (i + 1 < order.length || hand[13][0] !== '和了')) {
        events.push({type:'reach_accepted', actor:take.actor});
      }
    }
    check(marker === markers.length);
    finish(hand, events);
  }

  function convert(match, anonymous) {
    check(globalThis.NagaParser.sanmaRecord(match));
    const events = [{type:'start_game', names:anonymous ? ['A','B','C'] : match.name}];
    for (const hand of match.log) addHand(hand, events);
    const end = {type:'end_game'};
    if (Array.isArray(match.sc) && match.sc.length === 6) {
      end.scores = points(seats.map(seat => match.sc[2 * seat]));
    }
    events.push(end);
    return events.map(event => JSON.stringify(event)).join('\n') + '\n';
  }

  globalThis.PaipuSanma = Object.freeze({convert});
})();
