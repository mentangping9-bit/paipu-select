/* Read completed Mortal reports, with no server-side fetch or analysis. */
(() => {
 'use strict';
 const origin='https://mjai.ekyu.moe';
 const pathPattern=/^\/report\/[0-9a-f]{16}\.json$/;
 const invalidLink='모탈의 KillerDucky (beta) 분석 결과 링크를 붙여넣어 주세요.';
 const invalidReport='모탈 결과에 변환할 수 있는 4인 패보가 없습니다.';
 const tooBig='모탈 결과 파일이 너무 큽니다.';
 const maxBytes=5*1024*1024;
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
 function parseReport(text){
  if(typeof text!=='string'||text.length>maxBytes)throw Error(tooBig);
  let report;try{report=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error(invalidReport);}
  const hands=report?.split_logs;
  if(!Array.isArray(hands)||!hands.length||hands.length>120)throw Error(invalidReport);
  const {name,rule,title}=hands[0]||{};
  if(!Array.isArray(name)||name.length!==4||!name.every(x=>typeof x==='string')||
      !rule||typeof rule!=='object'||Array.isArray(rule))throw Error(invalidReport);
  const names=JSON.stringify(name);
  const log=hands.map(part=>{
   if(JSON.stringify(part?.name)!==names||part?.log?.length!==1)throw Error(invalidReport);
   const row=part.log[0], header=row?.[0];
   if(!Array.isArray(row)||row.length!==17||!Array.isArray(header)||header.length!==3||
       header.some(n=>!Number.isSafeInteger(n)||n<0)||header[0]>=16||
       !Array.isArray(row[1])||row[1].length!==4||!row[1].every(Number.isSafeInteger)||
       !row.slice(2).every(Array.isArray)||typeof row[16][0]!=='string')throw Error(invalidReport);
   return row;
  });
  return {title:Array.isArray(title)?title:[typeof rule.disp==='string'?rule.disp:'Mortal',''],name,rule,log};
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
  const reader=response.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder(), chunks=[];
  let size=0;
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>maxBytes){await reader.cancel();throw Error(tooBig);}
    chunks.push(decoder.decode(value,{stream:true}));
   }
  }finally{reader.releaseLock();}
  chunks.push(decoder.decode());
  const record=parseReport(chunks.join(''));
  recent={url,record,until:Date.now()+600000};
  return record;
 }
 globalThis.PaipuMortal=Object.freeze({reportUrl,readReport,parseReport});
})();
