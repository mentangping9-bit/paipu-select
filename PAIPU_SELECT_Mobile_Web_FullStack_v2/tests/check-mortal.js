const assert=require('node:assert/strict');
const original=require('./fixture.json');
require('../public/converter.js');
require('../public/mortal-import.js');
const p=globalThis.PaipuMortal;
const parser=globalThis.NagaParser;
const direct='https://mjai.ekyu.moe/report/a1234567890bcdef.json';
const viewer='https://mjai.ekyu.moe/killerducky/?data=%2Freport%2Fa1234567890bcdef.json&hand=2';
const source=JSON.stringify({
 split_logs:original.log.map(hand=>({...original,log:[hand]})),
 review:{rating:50},mjai_log:[{type:'start_game'}],
});
async function check(){
 assert.equal(p.reportUrl(viewer),direct);
 for(const value of [
  'https://mjai.ekyu.moe.example.com/report/a1234567890bcdef.json',
  'https://mjai.ekyu.moe/killerducky/?data=https://example.com/report.json',
  viewer+'&data=/report/a1234567890bcdef.json',
  direct+'?id=1',
 ])assert.throws(()=>p.reportUrl(value),/KillerDucky/);
 assert.deepEqual(p.parseReport(source),original);
 assert.throws(()=>p.parseReport('{"split_logs":[null]}'),/4인 패보/);
 const rounds=parser.parseText(JSON.stringify(p.parseReport(source)));
 const links=parser.urlsForSelection(rounds,new Set([1,8]),true).split('\n');
 assert.deepEqual(links.map(x=>parser.parseUrlJSON(x).log[0][0]),[original.log[1][0],original.log[8][0]]);
 let requests=0;
 globalThis.fetch=async (url,opts)=>{
  requests++;
  assert.equal(url,direct);
  assert.equal(opts.mode,'cors');
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.referrerPolicy,'no-referrer');
  return new Response(source,{headers:{'Content-Type':'application/json'}});
 };
 assert.deepEqual(await p.readReport(viewer),original);
 assert.deepEqual(await p.readReport(direct),original);
 assert.equal(requests,1);
 const blocked=direct.replace('a123','b123');
 globalThis.fetch=async ()=>{requests++;throw TypeError('CORS failed');};
 assert.equal(await p.readReport(blocked),null);
 assert.equal(await p.readReport(blocked),null);
 assert.equal(requests,2);
 console.log('PASS: accepted report links, exact hands and settlements, selected editor URLs, and no retry when cross-origin access fails.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
