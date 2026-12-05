// The ID stays in the fragment until the import page consumes it.
(() => {
 'use strict';
 const form=document.getElementById('mortalHomeForm');
 if(!form)return;
 const input=document.getElementById('mortalHomeInput'), error=document.getElementById('mortalHomeError');
 let opening=false;
 function openReport(){
  if(opening)return;
  try{
   const value=input.value.trim(), local=globalThis.PaipuMortal.localRecord(value);
   if(local){
    const encoded=encodeURIComponent(JSON.stringify(local));
    if(encoded.length>524288)throw Error('링크 목록이 너무 큽니다. 파일에서 열어 주세요.');
    const fragment=/^https?:/i.test(value)?'#json=':'#classic-data=';
    opening=true;location.assign('./?source=mortal'+fragment+encoded);return;
   }
   const classic=globalThis.PaipuClassic.url(value);
   if(classic){opening=true;location.assign('./?source=mortal#classic='+encodeURIComponent(classic));return;}
   const url=new URL(globalThis.PaipuMortal.reportUrl(value));
   if(document.documentElement.dataset.mortalRemote!=='ready')throw Error('현재 PAIPU에서 모탈 결과 링크를 직접 조회할 수 없습니다.');
   opening=true;
   location.assign('./?source=mortal#report='+url.pathname.slice('/report/'.length));
  }catch(e){error.hidden=false;error.textContent=globalThis.PaipuI18n.error(e.message);}
 }
 form.addEventListener('submit',e=>{e.preventDefault();openReport();});
 input.addEventListener('input',()=>{error.hidden=true;});
 window.addEventListener('pageshow',()=>{opening=false;});
 globalThis.PaipuMortal.onPaste(input,openReport);
})();
