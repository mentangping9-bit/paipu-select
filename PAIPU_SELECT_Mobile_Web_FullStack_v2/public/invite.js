(() => {
 'use strict';
 const form=document.getElementById('inviteForm');
 const input=document.getElementById('inviteInput');
 const button=document.getElementById('inviteEnter');
 const error=document.getElementById('inviteError');
 const i18n=globalThis.PaipuI18n;
 const pattern=/^[a-zA-Z0-9_-]{32}$/;

 function codeFrom(text){
  const value=text.trim();
  if(pattern.test(value))return value;
  try{
   const link=new URL(value);
   if(link.origin===location.origin&&link.pathname==='/join'&&pattern.test(link.hash.slice(1)))return link.hash.slice(1);
  }catch{}
  return '';
 }

 const code=location.hash.slice(1);
 if(pattern.test(code)){
  input.value=code;
  history.replaceState(null,'',location.pathname);
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(button.disabled)return;
  error.hidden=true;
  button.disabled=true;
  try{
   const code=codeFrom(input.value);
   if(!code)throw Error('유효한 초대 링크를 입력해 주세요.');
   const response=await fetch('/api/invites/redeem',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code}),cache:'no-store',
   });
   const data=await response.json();
   if(!response.ok||data.ok!==true)throw Error(data.error||'초대 입장이 아직 준비되지 않았습니다.');
   location.replace('/');
  }catch(reason){
   error.textContent=i18n.error(reason.message);
   error.hidden=false;
  }finally{
   button.disabled=false;
  }
 });
})();
