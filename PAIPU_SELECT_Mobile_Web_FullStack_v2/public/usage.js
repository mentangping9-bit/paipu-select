(() => {
 'use strict';
 const operator = new URLSearchParams(location.search).get('setup') === '1';
 const enabled = !operator && !globalThis.PaipuBackendOrigin && /^https?:$/.test(location.protocol);
 const storageKey = 'paipu-daily-browser';
 let dailyBrowser;

 function browserId(){
  const day = new Date(Date.now()+9*3600*1000).toISOString().slice(0,10);
  if(dailyBrowser?.day === day)return dailyBrowser.id;
  let saved;
  try{saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
  dailyBrowser = saved?.day === day && /^[a-f0-9]{32}$/.test(saved.id)
   ? saved : {day,id:[...crypto.getRandomValues(new Uint8Array(16))]
    .map(byte=>byte.toString(16).padStart(2,'0')).join('')};
  try{localStorage.setItem(storageKey,JSON.stringify(dailyBrowser));}catch{}
  return dailyBrowser.id;
 }

 function send(event){
  if(!enabled)return;
  fetch('/api/usage/event',{
   method:'POST', credentials:'same-origin', keepalive:true,
   headers:{'Content-Type':'application/json'}, body:JSON.stringify(event),
  }).catch(()=>{});
 }

 globalThis.PaipuUsage = Object.freeze({
  replay(source,success,limited=false){
   send(limited ? {source,success,limited:true} : {source,success});
   return success;
  },
 });
 if(enabled && globalThis.crypto){
  const visit=()=>{
   if(document.visibilityState==='hidden')return;
   document.removeEventListener('visibilitychange',visit);
   send({source:'visit',browser:browserId()});
  };
  document.addEventListener('visibilitychange',visit);
  visit();
 }
})();
