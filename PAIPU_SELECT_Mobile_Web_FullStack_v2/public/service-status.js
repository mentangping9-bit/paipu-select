/* Public pause notice. Countdown is local; status reads never query the game. */
(() => {
'use strict';
const card=document.getElementById('servicePause');
const timer=document.getElementById('servicePauseTimer');
const checking=document.getElementById('servicePauseChecking');
const title=document.getElementById('servicePauseTitle');
const notice=document.querySelector('.service-notice');
let until=0, paused=false, maintenance=false, pending=null, timerId=0, pollId=0;
let manualPause=false;
let lastRead=-Infinity, ready=false;
const clock=()=>performance.now();
function render(){
 card.hidden=!paused;
 if(notice)notice.hidden=paused;
 if(title&&globalThis.PaipuI18n)title.textContent=globalThis.PaipuI18n.t(
  manualPause?'운영자가 신규 패보 조회를 일시 중단했습니다.':'이용량 증가로 신규 패보 조회가 잠시 중단되었습니다.');
 const seconds=Math.max(0,Math.ceil((until-clock())/1000));
 timer.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
 checking.hidden=!paused||seconds>0;
}
function apply(data){
 if(typeof data.paused!=='boolean'||!Number.isFinite(data.retry_after)||data.retry_after<0||data.retry_after>18000)return;
 paused=data.paused&&data.maintenance!==true;until=clock()+data.retry_after*1000;
 manualPause=data.pause_reason==='operator';
 clearInterval(timerId);timerId=0;
 if(paused)timerId=setInterval(()=>{
  render();
  if(until<=clock()){clearInterval(timerId);timerId=0;refresh(true);}
 },1000);
 render();
}
async function refresh(force=false){
 if(!ready||document.hidden)return;
 if(pending)return pending;
 if(!force&&clock()-lastRead<60000)return;
 lastRead=clock();
 pending=(async()=>{
  try{
   const response=await globalThis.PaipuBackend.request('/api/service/status',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(response.ok){
    const data=await response.json();
    if(typeof data.paused==='boolean'){
     maintenance=data.maintenance===true;
     document.dispatchEvent(new CustomEvent('paipu-maintenance-mode',{detail:maintenance}));
     schedulePolling();
    }
    apply(data);
   }else{
    document.dispatchEvent(new CustomEvent('paipu-service-status-unavailable',{detail:null}));
   }
  }catch{document.dispatchEvent(new CustomEvent('paipu-service-status-unavailable',{detail:null}));}
 })();
 try{await pending;}finally{pending=null;}
}
function schedulePolling(){
 clearInterval(pollId);pollId=0;
 if(ready&&!document.hidden&&!maintenance)pollId=setInterval(()=>refresh(),60000);
}
function schedule(){schedulePolling();if(ready&&!document.hidden)refresh();}
document.addEventListener('paipu-server-state',event=>{if(event.detail==='ready'){ready=true;schedule();}});
document.addEventListener('visibilitychange',()=>{render();schedule();});
document.addEventListener('paipu-language-change',render);
globalThis.PaipuServiceStatus=Object.freeze({pause(data){
 const seconds=Number(data.retry_after);
 if(Number.isFinite(seconds)&&seconds>0)apply({paused:true,retry_after:seconds,
  pause_reason:data.code==='OPERATOR_REPLAY_PAUSED'?'operator':data.pause_reason});
}});
})();
