// The ID stays in the fragment until the import page consumes it.
(() => {
 'use strict';
 const form=document.getElementById('mortalHomeForm');
 if(!form)return;
 const input=document.getElementById('mortalHomeInput'), error=document.getElementById('mortalHomeError');
 const button=document.getElementById('mortalHomeSubmit'), status=document.getElementById('mortalHomeStatus');
 const mortal=globalThis.PaipuMortal;
 let opening=false;
 let active='', queued='';
 function openRecord(record, fragment){
  const encoded=encodeURIComponent(JSON.stringify(record));
  if(encoded.length>524288)throw Error('링크 목록이 너무 큽니다. 파일에서 열어 주세요.');
  opening=true;
  location.assign('./?source=mortal'+fragment+encoded);
 }
 async function openReport(){
  if(opening)return;
  const value=input.value.trim();
  if(active){if(value!==active)queued=value;return;}
  try{
   const local=mortal.localRecord(value);
   if(local){
    openRecord(local,/^https?:/i.test(value)?'#json=':'#classic-data=');
    return;
   }
   if(mortal.shareReplayUrl(value)){
    active=value;
    error.hidden=true;
    button.disabled=true;
    status.hidden=false;
    status.textContent=globalThis.PaipuI18n.t('작혼 패보를 가져오는 중…');
    const record=await mortal.readSharedReplay(value);
    if(input.value.trim()===value)openRecord(record,'#shared-replay=');
    return;
   }
   const classic=globalThis.PaipuClassic.url(value);
   if(classic){opening=true;location.assign('./?source=mortal#classic='+encodeURIComponent(classic));return;}
   const url=new URL(mortal.reportUrl(value));
   if(document.documentElement.dataset.mortalRemote!=='ready')throw Error('현재 PAIPU에서 모탈 결과 링크를 직접 조회할 수 없습니다.');
   opening=true;
   location.assign('./?source=mortal#report='+url.pathname.slice('/report/'.length));
  }catch(e){
   if(input.value.trim()===value){error.hidden=false;error.textContent=globalThis.PaipuI18n.error(e.message);}
  }finally{
   if(active&&active===value){
    active='';
    button.disabled=false;
    status.hidden=true;
    const next=queued;
    queued='';
    if(next&&next===input.value.trim()&&next!==value)openReport();
   }
  }
 }
 form.addEventListener('submit',e=>{e.preventDefault();openReport();});
 input.addEventListener('input',()=>{error.hidden=true;});
 window.addEventListener('pageshow',()=>{opening=false;});
 mortal.onPaste(input,openReport);
})();
