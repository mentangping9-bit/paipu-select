(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const t=globalThis.PaipuI18n.t;
 const panel=$('invitePanel'), form=$('inviteIssueForm'), list=$('inviteList'), field=$('inviteLink');
 const copy=$('inviteCopy'), submit=$('inviteIssue'), linkBox=$('inviteLinkResult');
 let active=null;

 function reset(){
  active=null;
  panel.hidden=true;
  panel.open=false;
  list.replaceChildren();
  form.reset();
  field.value='';
  linkBox.hidden=true;
  submit.disabled=false;
 }

 async function refresh(session){
  const data=await session.request('/api/operator/invites',{action:'list'});
  if(active!==session)return;
  const formatter=new Intl.DateTimeFormat(globalThis.PaipuI18n.language,{dateStyle:'short'});
  list.replaceChildren(...data.invites.map(invite=>{
   const row=document.createElement('li');
   const name=document.createElement('span');
   name.textContent=[invite.label,t(invite.used?'입장 완료':'입장 대기'),
    formatter.format(new Date(invite.expires_at*1000))].filter(Boolean).join(' / ');
   const button=document.createElement('button');
   button.type='button';
   button.className='btn outline';
   button.textContent=t('초대 해제');
   button.onclick=async()=>{
    button.disabled=true;
    try{
     await session.request('/api/operator/invites',{action:'revoke',id:invite.id});
     if(active===session){field.value='';linkBox.hidden=true;await refresh(session);}
    }catch(error){if(active===session)session.showError(error);}
    finally{button.disabled=false;}
   };
   row.append(name,button);
   return row;
  }));
 }

 async function open(request,showError,notify){
  const session=active={request,showError,notify};
  panel.hidden=false;
  await refresh(session);
 }

 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!active||submit.disabled)return;
  const session=active;
  submit.disabled=true;
  try{
   const data=await session.request('/api/operator/invites',{action:'issue',label:$('inviteLabel').value});
   if(active!==session)return;
   field.value=new URL('/join#'+data.code,location.origin).href;
   linkBox.hidden=false;
   form.reset();
   await refresh(session);
  }catch(error){if(active===session)session.showError(error);}
  finally{submit.disabled=false;}
 });
 copy.onclick=async()=>{
  if(active&&await globalThis.PaipuClipboard.copyText(field.value,field))active?.notify('초대 링크를 복사했어요.');
 };
 window.addEventListener('pagehide',reset);
 globalThis.PaipuOperatorInvites=Object.freeze({open,reset});
})();
