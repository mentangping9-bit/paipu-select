const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL, fileURLToPath} = require('node:url');

const assets = path.join(__dirname, '..', 'public');
globalThis.document = {currentScript: {src: pathToFileURL(path.join(assets, 'epsilon-jsonl.js')).href}};
let downloads = 0;
globalThis.fetch = async url => {
  assert.equal(fileURLToPath(url), path.join(assets, 'epsilon-convlog_bg.wasm'));
  downloads++;
  return new Response(fs.readFileSync(fileURLToPath(url)), {headers: {'Content-Type': 'application/wasm'}});
};
require('../public/converter.js');
require('../public/epsilon-jsonl.js');

(async () => {
  const input = fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8');
  const source = JSON.parse(input);
  const rounds = NagaParser.parseText(input);
  assert.deepEqual(NagaParser.fullRecord(rounds, false), source);
  assert.deepEqual(NagaParser.fullRecord(rounds, true),
    {...source, name:['Aさん','Bさん','Cさん','Dさん']});
  const split = source.log.map(hand => ({...source, log:[hand]}));
  assert.deepEqual(NagaParser.fullRecord(NagaParser.collect(split), false), source);
  assert.throws(() => NagaParser.fullRecord(NagaParser.collect([source, {...source}]), false));
  split[1].ref = 'unrelated';
  assert.throws(() => NagaParser.fullRecord(NagaParser.collect(split), false));
  assert.deepEqual(NagaParser.fullRecord(rounds, false), JSON.parse(input));
  const output = await PaipuEpsilon.convert(rounds, false);
  const events = output.trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(events[0].names, source.name);
  assert.equal(events[0].type, 'start_game');
  assert.equal(events.at(-1).type, 'end_game');
  assert.deepEqual(events.filter(event => event.type === 'start_kyoku').map(event => event.scores),
                   source.log.map(hand => hand[1]));
  assert.equal(events.filter(event => event.type === 'end_kyoku').length, rounds.length);
  const anonymous = await PaipuEpsilon.convert(rounds, true);
  assert.deepEqual(JSON.parse(anonymous.split('\n')[0]).names, ['A', 'B', 'C', 'D']);
  const tenkaitenSouth = JSON.parse(input);
  tenkaitenSouth.rule = {...tenkaitenSouth.rule, disp: '天上の戦南喰'};
  const tenkaitenOutput = await PaipuEpsilon.convert(NagaParser.parseText(JSON.stringify(tenkaitenSouth)), false);
  assert.equal(JSON.parse(tenkaitenOutput.split('\n')[0]).type, 'start_game');
  assert.equal(downloads, 1);
  await assert.rejects(PaipuEpsilon.convert([...rounds, rounds[0]], false));
  console.log('PASS: browser JSONL export preserves match order, scores and optional anonymization');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
