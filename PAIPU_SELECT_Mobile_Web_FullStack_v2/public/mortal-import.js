/* Read completed Mortal reports, with no server-side fetch or analysis. */
(() => {
 'use strict';
 const origin='https://mjai.ekyu.moe';
 const pathPattern=/^\/report\/[0-9a-f]{16}\.json$/;
 const invalidLink='모탈의 KillerDucky (beta) 분석 결과 링크를 붙여넣어 주세요.';
 const invalidReport='모탈 결과에 변환할 수 있는 4인 패보가 없습니다.';
 const tooBig='모탈 결과 파일이 너무 큽니다.';
 const maxBytes=5*1024*1024;
 const transferMaxBytes=256*1024;
 const transferPrefix='#mortal=';
 const editorPattern=/^https?:\/\/tenhou\.net\/[56]\/[^\s#]*#json=/i;
 let recent=null, directUnavailable=false;
 function reportUrl(value){
  if(typeof value!=='string'||value.length>1024)throw Error(invalidLink);
  let url;try{url=new URL(value.trim());}catch{throw Error(invalidLink);}
  if(url.origin!==origin||url.username||url.password)throw Error(invalidLink);
  let path=url.pathname;
  if(path==='/killerducky/'||path==='/killerducky'){
   const values=url.searchParams.getAll('data');
   if(values.length!==1)throw Error(invalidLink);
   path=values[0];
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
   if(JSON.stringify(part?.name)!==names||!Array.isArray(part?.log)||part.log.length!==1)throw Error(invalidReport);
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
 async function packRecord(record){
  let bytes=new TextEncoder().encode(JSON.stringify(record)), codec='u';
  if(bytes.length>transferMaxBytes)throw Error(tooBig);
  if(typeof CompressionStream==='function'){
   const gzip=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
   bytes=new Uint8Array(await new Response(gzip).arrayBuffer());
   codec='g';
  }
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return transferPrefix+codec+'.'+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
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
 // The saved bookmark runs only when a user invokes it in the original report tab.
 async function sendFromReport(destination,copy){
  let url;
  try{url=reportUrl(location.href);}catch{alert(copy.open);return;}
  try{
   const raw=location.pathname.startsWith('/report/')?document.querySelector('pre')?.textContent:null;
   let text=raw;
   if(!text){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),10000);
    try{
     const response=await fetch(url,{mode:'same-origin',credentials:'omit',redirect:'error',
      cache:'force-cache',referrerPolicy:'no-referrer',signal:controller.signal});
     if(!response.ok)throw Error(response.status===404||response.status===410?copy.expired:copy.failed);
     if(Number(response.headers.get('Content-Length'))>maxBytes)throw Error(tooBig);
     text=await boundedText(response.body,maxBytes);
    }finally{clearTimeout(timer);}
   }
   const fragment=await packRecord(parseReport(text));
   location.assign(destination+fragment);
  }catch(e){alert(e.message===copy.expired?copy.expired:copy.failed);}
 }
 function bookmarkUrl(site,copy){
  const target=new URL('/?source=mortal',site).href;
  const settings={origin,invalidLink,invalidReport,tooBig,maxBytes,transferMaxBytes,transferPrefix};
  const consts=Object.entries(settings).map(([key,v])=>`const ${key}=${JSON.stringify(v)};`).join('');
  const functions=[reportUrl,verifyRecord,parseReport,boundedText,packRecord].map(fn=>fn.toString()).join('\n');
  const script=`void (()=>{${consts}const pathPattern=${pathPattern};\n${functions}\n(${sendFromReport})(${JSON.stringify(target)},${JSON.stringify(copy)});})();`;
  return 'javascript:'+encodeURIComponent(script);
 }
 async function readReport(value){
  const url=reportUrl(value);
  if(recent?.url===url&&recent.until>Date.now())return recent.record;
  if(directUnavailable)return null;
  let response;
  try{
   response=await fetch(url,{method:'GET',mode:'cors',credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
  }catch{
   // Respect missing cross-origin access. Never retry or proxy the request.
   directUnavailable=true;
   return null;
  }
  if(response.status===404||response.status===410)throw Error('모탈 결과가 만료되었거나 찾을 수 없습니다.');
  if(!response.ok){directUnavailable=true;return null;}
  if(Number(response.headers.get('Content-Length'))>maxBytes)throw Error(tooBig);
  const record=parseReport(await boundedText(response.body,maxBytes));
  recent={url,record,until:Date.now()+600000};
  return record;
 }
 globalThis.PaipuMortal=Object.freeze({reportUrl,readReport,parseReport,editorList,bookmarkUrl,unpackRecord,transferPrefix,maxBytes});
})();
