/* Read completed Mortal reports, by link without starting an analysis. */
(() => {
 'use strict';
 const classic=globalThis.PaipuClassic;
 const origin='https://mjai.ekyu.moe';
 const pathPattern=/^\/report\/[0-9a-f]{16}\.(?:json|html)$/;
 const invalidLink='모탈 분석 결과 링크를 붙여넣어 주세요.';
 const invalidReport='모탈 결과에 변환할 수 있는 4인 패보가 없습니다.';
 const tooBig='모탈 결과 파일이 너무 큽니다.';
 const maxBytes=5*1024*1024;
 const transferMaxBytes=256*1024;
 const transferPrefix='#mortal=';
 const savedPrefix='paipu:classic:';
 const editorPattern=/^https?:\/\/tenhou\.net\/[56]\/[^\s#]*#json=/i;
 const replayConverter='https://ricochet.cn/api/naga/analyze_majsoul_step1';
 const replayUnavailable='작혼 패보를 가져오지 못했습니다. 작혼에서 열리는 공유 링크인지 확인해 주세요.';
 const replayBusy='패보 조회 요청이 많습니다. 잠시 후 다시 시도해 주세요.';
 let recent=null;
 let nextShareLookup=0;
 function reportUrl(value){
  if(typeof value!=='string'||value.length>1024)throw Error(invalidLink);
  let url;try{url=new URL(value.trim());}catch{throw Error(invalidLink);}
  if(url.origin!==origin||url.username||url.password)throw Error(invalidLink);
  let path=url.pathname;
  if(['/killerducky/','/killerducky','/killerducky/index.html'].includes(path)){
   const values=url.searchParams.getAll('data');
   if(values.length!==1)throw Error(invalidLink);
   path=values[0];
   if(path.startsWith(origin+'/'))path=path.slice(origin.length);
   if(!path.endsWith('.json'))throw Error(invalidLink);
  }else if(url.search){
   throw Error(invalidLink);
  }
  if(!pathPattern.test(path))throw Error(invalidLink);
  return origin+path;
 }
 function verifyRecord(record){
  const {title,name,rule,log}=record||{};
  if(!Array.isArray(name)||name.length!==4||!name.every(x=>typeof x==='string')||
      !rule||typeof rule!=='object'||Array.isArray(rule)||
      !Array.isArray(log)||!log.length||log.length>120)throw Error(invalidReport);
  for(const row of log){
   const header=row?.[0];
   if(!Array.isArray(row)||row.length!==17||!Array.isArray(header)||header.length!==3||
       header.some(n=>!Number.isSafeInteger(n)||n<0)||header[0]>=16||
       !Array.isArray(row[1])||row[1].length!==4||!row[1].every(Number.isSafeInteger)||
       !row.slice(2).every(Array.isArray)||typeof row[16][0]!=='string')throw Error(invalidReport);
  }
  return {title:Array.isArray(title)?title:[typeof rule.disp==='string'?rule.disp:'Mortal',''],name,rule,log};
 }
 function parseReport(text){
  if(typeof text!=='string'||text.length>maxBytes)throw Error(tooBig);
  let report;try{report=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error(invalidReport);}
  const hands=report?.split_logs;
  if(!Array.isArray(hands)||!hands.length||hands.length>120)throw Error(invalidReport);
  const {name,rule,title}=hands[0]||{};
  const names=JSON.stringify(name);
  const log=hands.map(part=>{
   if(JSON.stringify(part?.name)!==names||JSON.stringify(part?.rule)!==JSON.stringify(rule)||!Array.isArray(part?.log)||part.log.length!==1)throw Error(invalidReport);
   return part.log[0];
  });
  return verifyRecord({title,name,rule,log});
 }
 function editorList(value){
  if(!editorPattern.test(value))return null;
  if(value.length>maxBytes)throw Error(tooBig);
  const links=value.split(/\s+(?=https?:\/\/tenhou\.net\/[56]\/[^\s#]*#json=)/iu);
  if(links.length>120)throw Error(tooBig);
  return links.map(link=>verifyRecord(globalThis.NagaParser.parseUrlJSON(link)));
 }
 function shareReplayUrl(value){
  try{return globalThis.MajsoulShare.extract(value);}catch{return null;}
 }
 async function readSharedReplay(value,request=globalThis.fetch){
  const url=shareReplayUrl(value);
  if(!url)throw Error(replayUnavailable);
  if(Date.now()<nextShareLookup)throw Error(replayBusy);
  // Use the guest conversion step only. It returns the hands before any analysis order.
  nextShareLookup=Date.now()+3000;
  const body=new URLSearchParams({url,game_index:'-1',id:'-1',ret_format:'v2',src:'mjs'});
  let response;
  try{
   response=await request(replayConverter,{
    method:'POST',body,mode:'cors',credentials:'omit',redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000),
   });
  }catch{
   throw Error('작혼 패보 변환기에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
  if(response.status===429)throw Error(replayBusy);
  if(!response.ok)throw Error(replayUnavailable);
  const result=await response.json().catch(()=>null);
  const hands=result?.data;
  if(result?.status!==1||!Array.isArray(hands)||!hands.length||hands.length>120)throw Error(replayUnavailable);
  const links=hands.map(hand=>hand?.text);
  if(!links.every(link=>typeof link==='string'&&editorPattern.test(link)))throw Error(invalidReport);
  const parts=editorList(links.join('\n'));
  if(parts.length!==hands.length||parts.some(part=>part.log.length!==1))throw Error(invalidReport);
  return parts;
 }
 function localRecord(value){
  if(typeof value!=='string')return null;
  value=value.trim();
  if(value.length>classic.maxBytes)throw Error(tooBig);
  const editor=editorList(value);
  if(editor)return editor;
  if(!value||classic.url(value))return null;
  if(value[0]==='<'){
   const record=classic.fromHTML(value);
   if(!record)throw Error(classic.missing);
   return record;
  }
  if(value[0]==='{'||value[0]==='['){
   let obj,parsed=false;try{obj=JSON.parse(value);parsed=true;}catch{}
   if(parsed){
    if(Array.isArray(obj)){
     if(!obj.length||obj.length>120)throw Error(invalidReport);
     const records=obj.map(verifyRecord);
     if(records.reduce((n,r)=>n+r.log.length,0)>120)throw Error(tooBig);
     return records;
    }
    return obj&&typeof obj==='object'&&'split_logs' in obj?parseReport(value):verifyRecord(obj);
   }
   const selected=classic.fromText(value);if(selected)return selected;
   throw Error(invalidReport);
  }
  return classic.probe(value)?classic.fromText(value):null;
 }
 async function boundedText(stream,limit){
  if(!stream)throw Error(invalidReport);
  const reader=stream.getReader(), decoder=new TextDecoder(), chunks=[];
  let size=0;
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>limit){await reader.cancel();throw Error(tooBig);}
    chunks.push(decoder.decode(value,{stream:true}));
   }
  }finally{reader.releaseLock();}
  chunks.push(decoder.decode());
  return chunks.join('');
 }
 async function unpackRecord(fragment){
  const payload=fragment.slice(transferPrefix.length);
  if(!fragment.startsWith(transferPrefix)||payload.length>Math.ceil((transferMaxBytes+256)*4/3)+2||
     !/^[gu]\.[A-Za-z0-9_-]+$/.test(payload))throw Error(invalidReport);
  const bytes=Uint8Array.from(atob(payload.slice(2).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  if(bytes.length>transferMaxBytes+256)throw Error(tooBig);
  let stream=new Blob([bytes]).stream();
  if(payload[0]==='g')stream=stream.pipeThrough(new DecompressionStream('gzip'));
  return verifyRecord(JSON.parse(await boundedText(stream,transferMaxBytes)));
 }
 function readSavedClassic(url){
  try{
   const text=localStorage.getItem(savedPrefix+url);
   return text?localRecord(text):null;
  }catch{return null;}
 }
 function saveClassic(url,record){
  localStorage.setItem(savedPrefix+url,JSON.stringify(record));
 }
 // Saved PC bookmarks use unpackRecord; link input uses only our own API.
 async function readReport(value,request=globalThis.PaipuBackend.request){
  const url=reportUrl(value);
  if(recent?.url===url&&recent.until>Date.now())return recent.record;
  const response=await request('/api/mortal/import',{
   method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
   body:JSON.stringify({report:new URL(url).pathname.slice('/report/'.length)}),
   signal:AbortSignal.timeout(25000),
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   const err=Error(data.error||'모탈 서버에서 결과를 받지 못했습니다.');
   if(typeof data.code==='string')err.code=data.code;
   if(Number.isInteger(data.upstream_status))err.upstream=data.upstream_status;
   if(Number.isSafeInteger(data.retry_after)&&data.retry_after>0)err.retryAfter=data.retry_after;
   throw err;
  }
  const record=verifyRecord(data.record);
  recent={url,record,until:Date.now()+600000};
  return record;
 }
 function onPaste(input,load){
  let timer,lastAuto='';
  const schedule=(delay=0)=>{clearTimeout(timer);timer=setTimeout(()=>{
   const value=input.value.trim();
   if(!value||lastAuto===value)return;
   if(!editorPattern.test(value)&&!classic.probe(value)&&!classic.url(value)&&!shareReplayUrl(value)){try{reportUrl(value);}catch{return;}}
   lastAuto=value;
   load();
  },delay);};
  input.addEventListener('paste',e=>{
   // Some browsers copy complete form controls as HTML even when the text only has headings.
   const html=e.clipboardData?.getData('text/html');
   if(html&&html.length<=classic.maxBytes&&/<textarea\b/i.test(html)){
    try{const data=classic.fromHTML(html);if(data){e.preventDefault();input.value=JSON.stringify(data);}}
    catch{/* Keep the browser's ordinary plain-text paste. */}
   }
   lastAuto='';
   schedule();
  });
  input.addEventListener('input',e=>{
   const value=input.value.trim();
   if(value!==lastAuto)lastAuto='';
   if(!value||e.isComposing){clearTimeout(timer);return;}
   if(e.inputType==='insertFromPaste'||e.inputType==='insertFromDrop'){schedule();return;}
   // Some mobile keyboards insert a clipboard suggestion as ordinary text, with no paste event.
   // Only commit complete reports; never send a partially typed address or intermediate IME text.
   if((!e.data||e.data.length>1||e.inputType==='insertReplacementText')&&
      (shareReplayUrl(value)||editorPattern.test(value)||classic.url(value)||
       (/^[{\[]/.test(value)&&/[}\]]$/.test(value)&&value.includes('"log"'))))schedule(120);
  });
 }
 globalThis.PaipuMortal=Object.freeze({reportUrl,readReport,parseReport,editorList,verifyRecord,localRecord,shareReplayUrl,readSharedReplay,unpackRecord,readSavedClassic,saveClassic,transferPrefix,maxBytes,onPaste});
})();
