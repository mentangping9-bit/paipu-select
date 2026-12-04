const assert=require('node:assert/strict');
const {runInNewContext}=require('node:vm');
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
async function useBookmark(href,fetchReport,{raw=null,compress=true}={}){
 const bookmark=p.bookmarkUrl('https://paipu-select.onrender.com/',{open:'wrong page',expired:'report expired',failed:'import failed'});
 assert.match(bookmark,/^javascript:/);
 let complete;
 const result=new Promise(resolve=>{complete=resolve;});
 runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
  location:{href,pathname:new URL(href).pathname,assign:destination=>complete({destination})},
  document:{querySelector:()=>raw===null?null:{textContent:raw}},
  fetch:fetchReport,alert:message=>complete({message}),
  URL,Response,TextDecoder,TextEncoder,Blob,CompressionStream:compress?CompressionStream:undefined,
  AbortController,setTimeout,clearTimeout,btoa,
 });
 return result;
}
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
 const exported=[1,8].map(i=>'https://tenhou.net/5/#json='+encodeURIComponent(JSON.stringify({...original,log:[original.log[i]]})));
 for(const separator of ['\n','\r\n',' ']){
  const fromCopy=p.editorList(exported.join(separator));
  assert.deepEqual(fromCopy.map(x=>x.log[0]),[original.log[1],original.log[8]]);
 }
 assert.equal(p.editorList(viewer),null);
 const sent=await useBookmark(viewer,async (url,options)=>{
  assert.equal(url,direct);
  assert.equal(options.mode,'same-origin');
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  return new Response(source);
 });
 const landing=new URL(sent.destination);
 assert.equal(landing.origin,'https://paipu-select.onrender.com');
 assert.equal(landing.search,'?source=mortal');
 assert.match(landing.hash,/^#mortal=g\./);
 assert.deepEqual(await p.unpackRecord(landing.hash),original);
 const never=()=>{throw Error('unexpected network request');};
 const fromRaw=await useBookmark(direct,never,{raw:source,compress:false});
 assert.deepEqual(await p.unpackRecord(new URL(fromRaw.destination).hash),original);
 assert.deepEqual(await useBookmark('https://example.com/',never),{message:'wrong page'});
 assert.deepEqual(await useBookmark(viewer,async ()=>new Response('',{status:410})),{message:'report expired'});
 await assert.rejects(p.unpackRecord('#mortal=u.<invalid>'));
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
 console.log('PASS: Mortal bookmark handoff, original settlements, expired/invalid reports, Combo URL lists, and no cross-origin retry.');
}
const timeout=setTimeout(()=>{console.error('Mortal checks timed out');process.exitCode=1;},12000);
check().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>clearTimeout(timeout));
