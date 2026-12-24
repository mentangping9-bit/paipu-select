const fs = require('node:fs');
const assert = require('node:assert/strict');
require('../public/converter.js');
require('../public/sanma-jsonl.js');
const parser = globalThis.NagaParser;
const match = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const original = JSON.stringify(match);
assert.equal(parser.sanmaRecord(match), match);
assert.equal(JSON.stringify(match), original);
assert.throws(() => parser.parseText(original), 'PF3 must not generate NAGA submissions');
assert.equal(parser.sanmaRecord({ratingc:'PF4'}), null);
assert.throws(() => parser.sanmaRecord({...match, name:['A','B','C','D']}));
assert.throws(() => parser.sanmaRecord({...match, log:[match.log[0].slice(0, 13)]}));

const exportEvents = (record, anonymous=false) =>
  PaipuSanma.convert(record, anonymous).trimEnd().split('\n').map(JSON.parse);
const events = exportEvents(match);
assert.deepEqual(events[0], {type:'start_game', names:match.name});
const starts = events.filter(e => e.type === 'start_kyoku');
assert.deepEqual(starts.map(e => [e.bakaze, e.kyoku]), [['E',1], ['S',1]]);
for (const start of starts) {
  assert.deepEqual(start.scores, [35000, 35000, 35000]);
  assert.deepEqual(start.tehais.map(tiles => tiles.length), [13, 13, 13]);
}
assert.deepEqual(events.filter(e => e.type === 'kita'), Array(2).fill({type:'kita', actor:0, pai:'N'}));
assert.deepEqual(events.find(e => e.type === 'ryukyoku').deltas, [0, 0, 0]);
assert.deepEqual(events.find(e => e.type === 'hora').deltas, [2000, -1000, -1000]);
assert.deepEqual(events.at(-1), {type:'end_game', scores:[35000, 35000, 35000]});
assert.deepEqual(exportEvents(match, true)[0].names, ['A','B','C']);
assert.equal(JSON.stringify(match), original);

// South calls East's riichi discard, then deals into West.
const hand = JSON.parse(JSON.stringify(match.log[0]));
hand[5] = [42]; hand[6] = ['r60'];
hand[8] = ['p424242']; hand[9] = [22];
hand[13] = ['和了', [0,-1000,2000,0], [2,1,2]];
const called = exportEvents({...match, log:[hand]});
assert.deepEqual(called.slice(2,9).map(e => e.type),
  ['tsumo','reach','dahai','reach_accepted','pon','dahai','hora']);
assert.deepEqual(called[6], {type:'pon', actor:1, target:0, pai:'S', consumed:['S','S']});
assert.equal(called[8].target, 1);
hand[5] = [52];
assert.throws(() => exportEvents({...match, log:[hand]}), 'unmatched pon');

// For a closed kan, the new dora marker precedes the replacement draw.
hand[2] = [32, 53]; hand[5] = [11, 52]; hand[6] = ['111111a11'];
hand[8] = []; hand[9] = []; hand[13] = match.log[1][13];
const kan = exportEvents({...match, log:[hand]});
assert.deepEqual(kan.slice(2,7).map(e => e.type), ['tsumo','ankan','dora','tsumo','hora']);
assert.equal(kan[4].dora_marker, '5sr');
assert.equal(kan[5].pai, '5pr');
