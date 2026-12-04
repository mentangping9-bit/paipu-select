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
   const url=new URL(globalThis.PaipuMortal.reportUrl(input.value));
   opening=true;
   location.assign('./?source=mortal#report='+url.pathname.slice('/report/'.length));
  }catch(e){error.hidden=false;error.textContent=globalThis.PaipuI18n.error(e.message);}
 }
 form.addEventListener('submit',e=>{e.preventDefault();openReport();});
 input.addEventListener('input',()=>{error.hidden=true;});
 window.addEventListener('pageshow',()=>{opening=false;});
 globalThis.PaipuMortal.onPaste(input,openReport);
})();
