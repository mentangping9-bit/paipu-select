const assert=require('node:assert/strict');
require('../public/converter.js');require('../public/mortal-classic.js');require('../public/mortal-import.js');
const c=globalThis.PaipuClassic,m=globalThis.PaipuMortal,n=globalThis.NagaParser;
const game=require('./fixture.json');
const a={...game,log:[game.log[0]],name:['A{ }','B&"','C<','D']},b={...a,log:[game.log[1]]};
const jA=JSON.stringify(a),jB=JSON.stringify(b);
const escape=s=>s.replace(/&/g,'&amp;').replace(/"/g,'&#34;').replace(/</g,'&lt;');
const area=v=>'<textarea data-note="a > b" onclick="this.select()" readonly>'+escape(v)+'</textarea>';
const html='<!doctype html><html><script>const example='+JSON.stringify(area(jA))+'</script><!--'+area(jB)+'--><iframe src="https://invalid.example/"></iframe>'+area(jA)+area(jB)+'</html>';
const published='https://mjai.ekyu.moe/report/a1234567890bcdef.html', archive='https://gh.ekyu.moe/reports/exhibition.html';
async function main(){
 assert.equal(c.url(published+'#kyoku-0-1'),published);assert.equal(c.url(archive),archive);assert.equal(c.url('解析結果\n'+published),published);assert.equal(c.url('[Mortal]('+published+')'),published);assert.equal(c.url(published+' '+archive),null);
 for(const u of ['http://mjai.ekyu.moe/report/a1234567890bcdef.html',published.replace('mjai.','user@mjai.'),published+'?data=https://example.org',published.replace('.html','.json'),archive.replace('gh.ekyu.moe','gh.ekyu.moe.example.org')])assert.equal(c.url(u),null);
 assert.deepEqual(c.fromHTML(html),[a,b]);
 assert.deepEqual(m.localRecord(html),[a,b]);
 for(const s of [jA+'\n국별 패보 JSON\n'+jB,'Classic export\n'+jA+' '+jB,JSON.stringify([a,b])])assert.deepEqual(m.localRecord(s),[a,b]);
 assert.throws(()=>m.localRecord(jA+'\n{"log":['));
 assert.throws(()=>c.fromHTML(area(jA)+area('{"log":[')));
 assert.equal(c.fromHTML('<script>'+area(jA)+'</script>'),null);
 let calls=0;
 const fetchOne=async(u,options)=>{calls++;assert.equal(u,published);assert.equal(options.credentials,'omit');assert.equal(options.mode,'cors');assert.equal(options.redirect,'error');assert.equal(options.referrerPolicy,'no-referrer');return new Response(html,{headers:{'Content-Type':'text/html'}});};
 const [x,y]=await Promise.all([c.read(published,fetchOne),c.read(published+'#kyoku-0-1',fetchOne)]);
 assert.deepEqual(x,[a,b]);assert.deepEqual(x,y);assert.equal(calls,1);await c.read(published,fetchOne);assert.equal(calls,1);
 let rejected=0;await assert.rejects(c.read(archive,async()=>{rejected++;throw TypeError('origin not allowed');}),/브라우저/);assert.equal(rejected,1);
 await assert.rejects(c.read(archive,async()=>new Response('',{status:410})),/만료/);
 await assert.rejects(c.read(archive,async()=>new Response('<p>No hands</p>',{headers:{'content-type':'text/html'}})),/찾지 못/);
 const input=new EventTarget();let count=0;input.value='';m.onPaste(input,()=>count++);
 const evt=new Event('paste',{cancelable:true});evt.clipboardData={getData:t=>t==='text/html'?html:''};input.dispatchEvent(evt);
 await new Promise(r=>setTimeout(r,5));assert.ok(evt.defaultPrevented);assert.equal(count,1);assert.deepEqual(JSON.parse(input.value),[a,b]);
 console.log('PASS: Classic links, inert HTML, native rich/plain copy, concatenated JSON, metadata and no alternate fetch after rejection');
 if(process.argv[2]){
  const text=require('node:fs').readFileSync(process.argv[2],'utf8'),records=c.fromHTML(text),rounds=n.parseText(JSON.stringify(records));
  const original=Array.from(text.matchAll(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/gi),match=>JSON.parse(match[1]));
  assert.equal(rounds.length,original.length);assert.equal(records.length,original.length);
  for(const [i,r] of records.entries())assert.deepEqual(r.log,original[i].log);
  const out=n.urlsForSelection(rounds,new Set(rounds.map(r=>r.id)),false).split('\n').map(u=>n.parseUrlJSON(u).log[0]);
  assert.equal(out.length,original.length);
  out.forEach((h,i)=>{assert.deepEqual(h.slice(0,16),original[i].log[0].slice(0,16));assert.deepEqual(h[16][1],original[i].log[0][16][1]);});
  console.log('Publisher HTML:',rounds.length,'original hands and settlements checked; first result:',out[0][16][2][3]);
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
