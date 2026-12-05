/* Read the replay exports in mjai-reviewer's Classic HTML. Never render the report. */
(() => {
 'use strict';
 const maxBytes=16*1024*1024, maxParts=120;
 const missing='Classic 결과에서 국별 패보 JSON을 찾지 못했습니다.';
 const bad='국별 패보 JSON이 잘렸거나 형식이 올바르지 않습니다.';
 const tooBig='모탈 결과 파일이 너무 큽니다.';
 const unreadable='이 브라우저에서 결과를 직접 읽지 못했습니다.';
 const published='https://mjai.ekyu.moe', archive='https://gh.ekyu.moe';
 function url(value){
  if(typeof value!=='string'||value.length>2048)return null;
  let candidate=value.trim(),u;
  // Mobile share sheets and Markdown can put a title next to the single URL.
  if(!/^https?:\/\/[^\s<>]+$/i.test(candidate)){
   if(/[{}]/.test(candidate))return null;
   const urls=candidate.match(/https?:\/\/[^\s<>"']+/gi);
   if(!urls||urls.length!==1)return null;
   candidate=urls[0].replace(/[)\],.。]+$/u,'');
  }
  candidate=candidate.replace(/[)\],.。〉》」』]+$/u,'');
  try{u=new URL(candidate);}catch{return null;}
  if(u.username||u.password)return null;
  // A share sheet may add tracking. Never send those values or treat a data/URL parameter as a report.
  for(const key of u.searchParams.keys())if(!/^(?:utm_[a-z_]+|fbclid|gclid|ref_src|ref_url)$/i.test(key))return null;
  const match=u.origin===published?/^\/report\/[0-9a-f]{16}\.html$/:
              u.origin===archive?/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.html$/:null;
  return match?.test(u.pathname)?u.origin+u.pathname:null;
 }
 function probe(value){
  return typeof value==='string' && (/<textarea\b/i.test(value) ||
   (value.includes('"log"') && value.includes('"name"')) || /^\s*[\[{]/.test(value));
 }
 const isGame=o=>o && typeof o==='object' && !Array.isArray(o) && Object.hasOwn(o,'log');
 function game(obj){return globalThis.PaipuMortal.verifyRecord(obj);}
 function add(parts, obj){
  if(!isGame(obj))return;
  if(parts.length>=maxParts)throw Error(tooBig);
  parts.push(game(obj));
 }
 function finish(parts){
  if(!parts.length)return null;
  if(parts.reduce((n,p)=>n+p.log.length,0)>maxParts)throw Error(tooBig);
  return parts.length===1?parts[0]:parts;
 }
 function entities(text){
  const names={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0'};
  return text.replace(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,key)=>{
   if(key[0]!=='#')return names[key.toLowerCase()];
   const hex=key[1].toLowerCase()==='x',n=parseInt(key.slice(hex?2:1),hex?16:10);
   return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'\ufffd';
  });
 }
 // Tokenize only raw-text elements, comments and textareas. No DOM/scripting, frames or subresources.
 function fromHTML(src){
  if(typeof src!=='string'||src.length>maxBytes)throw Error(tooBig);
  if(!/<textarea\b/i.test(src))return null;
  const parts=[],token=/<!--|<(script|style|title|iframe|textarea)\b/gi;
  for(let m;(m=token.exec(src));){
   if(!m[1]){
    const end=src.indexOf('-->',token.lastIndex);if(end<0)break;token.lastIndex=end+3;continue;
   }
   const tag=m[1].toLowerCase();let j=token.lastIndex,quote='';
   for(;j<src.length;j++){const c=src[j];if(quote){if(c===quote)quote='';}
    else if(c==='"'||c==="'")quote=c;else if(c==='>')break;}
   if(j===src.length)break;
   const close=new RegExp('</'+tag+'\\s*>','ig');close.lastIndex=j+1;
   const end=close.exec(src);
   if(!end){if(tag==='textarea')throw Error(bad);break;}
   token.lastIndex=close.lastIndex;
   if(tag!=='textarea')continue;
   const raw=entities(src.slice(j+1,end.index)).trim();
   if(raw[0]!=='{')continue;
   let obj;try{obj=JSON.parse(raw);}catch{if(/"log"\s*:/.test(raw))throw Error(bad);continue;}
   add(parts,obj);
  }
  return finish(parts);
 }
 // Read full JSON objects from a plain selection, including pretty printing and incidental labels.
 // Braces inside player names and escaped quotes must not terminate a hand.
 function fromText(src){
  if(typeof src!=='string'||src.length>maxBytes)throw Error(tooBig);
  if(!src.includes('"log"'))return null;
  const parts=[];let start=-1,depth=0,str=false,esc=false;
  for(let i=0;i<src.length;i++){
   const c=src[i];
   if(!depth){if(c==='{'){start=i;depth=1;}continue;}
   if(str){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')str=false;continue;}
   if(c==='"')str=true;
   else if(c==='{')depth++;
   else if(c==='}'&&!--depth){
    const slice=src.slice(start,i+1);let obj;
    try{obj=JSON.parse(slice);}catch{if(/"log"\s*:/.test(slice))throw Error(bad);continue;}
    add(parts,obj);
   }
  }
  if(depth&&/"log"\s*:/.test(src.slice(start)))throw Error(bad);
  return finish(parts);
 }
 let last=null,active=null;
 async function fetchHtml(link,transport){
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),18000);
  try{return await readResponse(link,transport,abort.signal);}
  catch(e){if(abort.signal.aborted)throw Error('모탈 서버의 응답 시간이 초과되었습니다.');throw e;}
  finally{clearTimeout(timer);}
 }
 async function readResponse(link,transport,signal){
  let response;
  try {response=await transport(link,{mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});}
  catch{throw Error(unreadable);}
  if(!response.ok||response.type==='opaque'||response.headers.get('cf-mitigated')==='challenge'){
   const err=Error([404,410].includes(response.status)?'모탈 결과가 만료되었거나 찾을 수 없습니다.':unreadable);
   if(response.status)err.upstream=response.status;
   throw err;
  }
  if(Number(response.headers.get('Content-Length'))>maxBytes)throw Error(tooBig);
  const contentType=response.headers.get('Content-Type')||'';
  if(contentType&&!/^(text\/html|application\/xhtml\+xml|text\/plain|application\/octet-stream)(?:;|$)/i.test(contentType))throw Error(missing);
  const reader=response.body?.getReader();if(!reader)throw Error(unreadable);
  const decoder=new TextDecoder(),chunks=[];let count=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;
    count+=value.byteLength;if(count>maxBytes){await reader.cancel();throw Error(tooBig);}
    chunks.push(decoder.decode(value,{stream:true}));}
  }finally{reader.releaseLock();}
  chunks.push(decoder.decode());
  const record=fromHTML(chunks.join(''));if(!record)throw Error(missing);
  return record;
 }
 function read(value,transport=globalThis.fetch){
  const link=url(value);if(!link)return Promise.reject(Error(unreadable));
  if(last?.link===link&&last.until>Date.now())return Promise.resolve(last.record);
  if(active?.link===link)return active.promise;
  const promise=fetchHtml(link,transport).then(record=>{last={link,record,until:Date.now()+600000};return record;})
   .finally(()=>{if(active?.promise===promise)active=null;});
  active={link,promise};return promise;
 }
 globalThis.PaipuClassic=Object.freeze({url,read,probe,fromHTML,fromText,maxBytes,missing});
})();
