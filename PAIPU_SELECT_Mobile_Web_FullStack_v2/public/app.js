(() => {
'use strict';
const $ = id => document.getElementById(id);
const parser = globalThis.NagaParser;
const mortal=globalThis.PaipuMortal, classic=globalThis.PaipuClassic;
const backend=globalThis.PaipuBackend, fetch=backend.request;
let serverState='starting';
function renderServerState(){const el=$('serverStatus');el.hidden=mode!=='url'||serverState==='ready';el.textContent=t(serverState==='failed'?'서버 준비에 시간이 걸립니다. 잠시 후 다시 시도해 주세요.':'변환 서버를 준비하고 있습니다. 링크를 붙여넣거나 JSON 파일을 먼저 사용할 수 있습니다.');}
document.addEventListener('paipu-server-state',e=>{serverState=e.detail;renderServerState();});
const i18n=globalThis.PaipuI18n, t=i18n.t;
let authSnapshot=null;
let retryUntil=0, retryTimer=0;
function updateConvertButton(){
 const btn=$('convertUrlBtn');
 const remaining=sharedMode?0:Math.max(0,Math.ceil((retryUntil-Date.now())/1000));
 btn.disabled=busy||remaining>0;
 if(busy){btn.textContent=t('패보를 가져오는 중…');return;}
 if(remaining){const time=remaining>=60?t('{n}분',{n:Math.ceil(remaining/60)}):t('{n}초',{n:remaining});btn.textContent=t('{time} 후 다시 시도',{time});return;}
 clearInterval(retryTimer);retryTimer=0;btn.textContent=t('불러오기');
}
function setReplayCooldown(data,response){
 if(data.code==='ACCOUNT_LOAD_LIMITED')return; // Local budgeting must not block cached replays.
 if(['SERVER_CONGESTED','OPERATOR_REPLAY_PAUSED'].includes(data.code)){globalThis.PaipuServiceStatus.pause(data);return;}
 if(data.code==='OPERATOR_REPLAY_INTERVAL')return; // A change to the server's interval applies to the next request.
 const seconds=Number(data.retry_after||response.headers.get('Retry-After'));
 if(!Number.isFinite(seconds)||seconds<1||seconds>3600)return;
 retryUntil=Date.now()+Math.ceil(seconds)*1000;clearInterval(retryTimer);
 retryTimer=setInterval(updateConvertButton,1000);updateConvertButton();
}

let rounds = []; let chosen = new Set(); let mode = 'url'; let latestFile = ''; let busy = false, mortalBusy = false;
let koreanServerReady = null; let authenticated = false; let sharedReady = false; let serviceSetup = false;
let managedAccounts=false, accountSnapshot=null, authBusy=false, editing=false;
let operatorReplay=null, operatorReplayId=0, operatorPreview=false;
let operatorLimits=null, operatorLimitTimer=0, manualUntil=0, providerUntil=0;
const pageParameters = new URL(location.href).searchParams;
const privateAccess = document.documentElement.dataset.privateAccess === 'true';
const scope = document.documentElement.dataset.replayScope;
const sharedMode = scope === 'public';
const operatorMode = scope === 'operator' || (!privateAccess && pageParameters.get('setup') === '1');
const mortalOnly = !operatorMode && pageParameters.get('source') === 'mortal';
document.documentElement.classList.toggle('operator-mode',operatorMode);
function showMaintenance(enabled){
 if(operatorMode)return;
 if(mortalOnly){
  document.body.dataset.siteMode='mortal';
  $('siteMaintenance').hidden=true;
  return;
 }
 if(privateAccess){
  document.body.dataset.siteMode='operation';
  $('siteMaintenance').hidden=true;
  return;
 }
 document.body.dataset.siteMode=enabled?'maintenance':'operation';
 $('siteMaintenance').hidden=!enabled;
}
document.addEventListener('paipu-maintenance-mode',event=>showMaintenance(event.detail));
document.addEventListener('paipu-service-status-unavailable',()=>{
 if(backend.origin&&document.body.dataset.siteMode==='loading')showMaintenance(true);
});
// Hidden entry is navigation only; server-side operator authorization is unchanged.
const openOperator=()=>location.assign((backend.origin||location.origin)+'/?setup=1');
document.addEventListener('keydown',event=>{if(event.altKey&&event.shiftKey&&event.code==='KeyA'){event.preventDefault();openOperator();}});
const brand=document.querySelector('.mark');
let holdTimer=0;
const cancelHold=()=>{clearTimeout(holdTimer);holdTimer=0;};
if(!sharedMode){
 brand.addEventListener('pointerdown',event=>{if(event.button!==0)return;cancelHold();holdTimer=setTimeout(openOperator,2000);});
 for(const event of ['pointerup','pointercancel','pointerleave'])brand.addEventListener(event,cancelHold);
 brand.addEventListener('contextmenu',event=>event.preventDefault());
}
function alertError(message){const el=$('errorBox');el.textContent=message;el.hidden=false;}
function clearClassicRecovery(){$('classicRecovery').hidden=true;$('classicOriginal').removeAttribute('href');}
function clearError(){$('errorBox').hidden=true;$('authFeedback').hidden=true;$('backendInfo').hidden=true;clearClassicRecovery();}
let toastTimer=0;
function toast(message){const el=$('toast');el.textContent=t(message);el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3500);}
const inputTitles={url:sharedMode?'패보 불러오기':'작혼 패보 불러오기', mortal:'모탈 결과 불러오기', file:'패보 파일 불러오기'};
function switchTab(to){
 mode=mortalOnly&&to==='url'?'mortal':to;
 clearError();
 for(const key of ['url','mortal','file']){
  const active=key===mode;
  $(key+'Mode').hidden=!active;
  $(key+'Tab').classList.toggle('active',active);
  $(key+'Tab').setAttribute('aria-selected',String(active));
 }
 $('inputHeading').textContent=t(inputTitles[mode]);
 $('usageGuide').hidden=privateAccess||mode!=='url';
 renderServerState();
}
function normalizeRecord(v){if(typeof v==='string'){try{return JSON.parse(v);}catch{throw new Error(t('서버가 올바른 JSON을 반환하지 않았습니다.'));}}
 if(v&&typeof v==='object'){for(const prop of ['tenhou','result','data','json','record','payload']){if(v[prop]&&typeof v[prop]==='object'&&Array.isArray(v[prop].log))return v[prop];}return v;}
 throw new Error(t('서버 응답에 천봉 JSON이 없습니다.'));}
let instantOutput=false;
let classicToSave=null;
let sanma=null;
function clearSanma(){
 sanma=null;
 $('sanmaPanel').hidden=true;
 $('sanmaError').hidden=true;
 for(const id of ['sanmaTitle','sanmaNames','sanmaRounds'])$(id).textContent='';
}
function showSanma(record,title){
 sanma=record;
 rounds=[];chosen.clear();instantOutput=false;latestFile='';
 $('roundPanel').hidden=true;$('resultPanel').hidden=true;
 $('roundList').replaceChildren();$('matchNames').textContent='';
 $('outputArea').value='';updateTextView('');
 $('copyCheckInput').value='';$('copyCheckStatus').textContent='';
 $('errorBox').hidden=true;
 $('sanmaTitle').textContent=record.rule?.disp||t(title);
 $('sanmaNames').textContent=record.name.join(' · ');
 $('sanmaRounds').textContent=String(record.log.length);
 $('sanmaPanel').hidden=false;
 $('sanmaPanel').scrollIntoView({behavior:'smooth',block:'start'});
}
function importData(data,title,instant=false){
 clearSanma();
 classicToSave=null;
 $('classicSaveBtn').hidden=true;
 try{
  const source=typeof data==='string'?data:JSON.stringify(normalizeRecord(data));
  if(source.length>parser.MAX_BYTES)throw Error(t('10MB를 넘는 파일은 지원하지 않습니다.'));
  let dataObj;
  try{dataObj=normalizeRecord(typeof data==='string'?JSON.parse(data.replace(/^\uFEFF/,'')):data);}catch{dataObj={};}
  const three=parser.sanmaRecord(dataObj);
  if(three){showSanma(three,title);return true;}
  const parsed=parser.parseText(source);
  if(!parsed.length)throw Error(t('대국 기록을 찾지 못했습니다.'));
  rounds=parsed;
  latestFile=title;
  instantOutput=instant;
  chosen=new Set(instant?rounds.map(r=>r.id):[]);
  $('inputPanel').hidden=false;
  $('roundPanel').hidden=false;
  $('resultPanel').hidden=true;
  $('matchTitle').textContent=t(title);
  $('totalRounds').textContent=String(rounds.length);
  const name=Array.isArray(dataObj)?dataObj[0]?.name:dataObj?.name;
  $('matchNames').textContent=Array.isArray(name)?name.join(' · '):'';
  $('errorBox').hidden=true;
  $('epsilonError').hidden=true;
  renderRounds();
  if(instant)buildOutput(false);
  $(instant&&rounds.length===1?'resultPanel':'roundPanel').scrollIntoView({behavior:'smooth',block:'start'});
  return true;
 }catch(err){
  alertError(t('패보를 해석하지 못했습니다: ')+i18n.error(err.message));
  return false;
 }
}
function importClassic(data,original,title='모탈 Classic 패보'){
 const success=importData(data,title,true);
 if(success&&original){
  classicToSave={original,data};
  $('classicSaveBtn').hidden=false;
 }
 return success;
}
function countReplay(source,success,limited=false){globalThis.PaipuUsage?.replay(source,success,limited);}
function humanResult(str){if(str==='和了')return t('화료');if(str==='流局')return t('유국');if(str==='不明')return t('종료 기록 불명');return str||t('결과 미상');}
function renderRounds(){
 const box=$('roundList');box.replaceChildren();
 for(const r of rounds){
  const label=document.createElement('label');label.className='round-card'+(chosen.has(r.id)?' checked':'');
  const inp=document.createElement('input');inp.type='checkbox';inp.checked=chosen.has(r.id);inp.setAttribute('aria-label',i18n.roundName(r.roundNo,r.honba));
  inp.addEventListener('change',()=>{if(inp.checked)chosen.add(r.id);else chosen.delete(r.id);selectionChanged();});
  const wind=document.createElement('span');const windIndex=Math.min(3,Math.floor(r.roundNo/4));wind.className='wind-badge wind-'+windIndex;wind.textContent=t(['동','남','서','북'][windIndex]);wind.setAttribute('aria-hidden','true');
  const name=document.createElement('strong');name.className='round-name';name.textContent=i18n.roundName(r.roundNo,r.honba);
  const sub=document.createElement('span');sub.className='round-result';const record=parser.parseUrlJSON(r.url);sub.textContent=parser.winSummary(record.log[0],record.name,i18n.language)||humanResult(r.result)+(r.incompleteWin?t(' · 점수 정보 부족'):'');
  label.append(inp,wind,name,sub);box.append(label);
 }
 const n=chosen.size;$('selectedCount').textContent=t('{n}국 선택',{n});$('summaryCount').textContent=String(n);$('costCount').textContent=String(n);$('generateBtn').disabled=n===0;
}
function selectionChanged(){
 $('resultPanel').hidden=true;renderRounds();
 if((instantOutput||privateAccess)&&chosen.size)buildOutput(false);
 else if(!chosen.size){$('outputArea').value='';updateTextView('');}
}
function setChosen(predicate){chosen=new Set(rounds.filter(predicate).map(v=>v.id));selectionChanged();}
$('anonymousCheck').addEventListener('change',()=>{if((instantOutput||privateAccess)&&chosen.size)buildOutput(false);});
function buildOutput(scroll=true){if(chosen.size===0)return;$('copyCheckInput').value='';$('copyCheckStatus').textContent='';let output=parser.urlsForSelection(rounds,chosen,$('anonymousCheck').checked);$('outputArea').value=output;updateTextView(output);$('roundPanel').hidden=false;$('resultPanel').hidden=false;$('resultSummary').textContent=t('✓ 선택한 {n}개 국의 URL을 만들었습니다.',{n:chosen.size});const selected=rounds.filter(v=>chosen.has(v.id));const incomplete=selected.filter(v=>v.incompleteWin).length;const recovered=selected.filter(v=>v.recoveredWin&&!v.incompleteWin).length;const notes=[];if(recovered)notes.push(t('{n}개 국의 타점을 원본 점수 증감에서 복원했습니다. 원본에 없는 부수·판수·역은 추가하지 않았습니다.',{n:recovered}));if(incomplete)notes.push(t("{n}개 국은 원본의 점수 정보가 부족하거나 특수 정산을 확정할 수 없어 종료 기록을 '不明'으로 표기했습니다.",{n:incomplete}));$('convertWarnings').hidden=!notes.length;$('convertWarnings').textContent=notes.join(' ');if(scroll!==false)$('resultPanel').scrollIntoView({behavior:'smooth',block:'start'});}
async function readFile(f,original=null){
 clearError();if(!f)return;
 const html=/\.html?$/i.test(f.name)||f.type==='text/html';
 let success=false;
 try{
  if(f.size>(html?classic.maxBytes:parser.MAX_BYTES)){
   alertError(t(html?'모탈 결과 파일이 너무 큽니다.':'파일 크기는 10MB 이하여야 합니다.'));return;
  }
  const txt=await f.text();
  if(html){const data=classic.fromHTML(txt);if(!data)throw Error(classic.missing);success=importClassic(data,original,f.name);}
  else success=importData(txt,f.name);
 }catch(e){alertError(t('파일을 읽는 중 오류: ')+i18n.error(e.message));}
 finally{countReplay(html?'mortal':'json',success);}
}
function normalizedUrl(text) {
  return globalThis.MajsoulShare.extract(text);
}
function validUrl(text){try{normalizedUrl(text);return true;}catch{return false;}}
const sharedReportLink=globalThis.MajsoulShare.sharedReport;
const isLocalReplay=value=>/^(?:[\[{]|https?:\/\/tenhou\.net\/[56]\/[^\s#]*#json=)/i.test(value);
function isMortalLink(value){
 if(classic.url(value))return true;
 try{mortal.reportUrl(value);return true;}catch{return false;}
}

async function loadSharedReport(url, original){
 const gokujan=url.startsWith('https://gokujan.com/');
 let success=false;
 busy=true;clearError();updateConvertButton();
 try{
  const response=await fetch('/api/reports/import',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({url}),cache:'no-store',signal:AbortSignal.timeout(35000)});
  const data=await response.json();
  if(response.status===401){location.replace('/');return;}
  if(!response.ok||!data.record)throw Error(data.error||'공유 결과를 불러오지 못했습니다.');
  if(mode==='url'&&$('paipuInput').value.trim()===original){
   success=importData(data.record,gokujan?'고쿠잔 패보':'Miai 패보');
  }
 }catch(error){
  if(mode==='url'&&$('paipuInput').value.trim()===original)alertError(i18n.error(error.message));
 }finally{countReplay(gokujan?'gokujan':'miai',success);busy=false;updateConvertButton();}
}

let queueSnapshot=null;
function renderQueue(data){
 queueSnapshot=data;$('queuePanel').hidden=false;
 $('queueTitle').textContent=data.state==='processing'?t('패보 처리 중'):t('대기열 {n}번째',{n:data.position||1});
 $('queueOverview').textContent=t('대기 {waiting}건 · 처리 중 {processing}건',{
  waiting:data.waiting_count??0,processing:data.processing_count??0});
 $('queueDetail').textContent=data.state==='processing'?t('작혼 패보를 가져와 변환하고 있습니다.'):
  (data.cooldown?t('작혼 조회 제한으로 잠시 쉬는 중입니다. 접수된 순서대로 자동 처리합니다.'):
  data.retrying?t('연결되지 않는 조회 계정을 건너뛰고 다른 계정으로 다시 시도합니다.'):
  t('접수 순서대로 자동으로 불러옵니다. 이 화면에서 기다려 주세요.'))+
  (data.wait_seconds>0?' '+t('예상 대기 시간 약 {n}초',{n:data.wait_seconds}):'');
 $('convertUrlBtn').textContent=data.state==='processing'?t('패보 처리 중'):t('대기열 {n}번째',{n:data.position||1});
}
const queueLimits=new Set(['SERVER_CONGESTED','OPERATOR_REPLAY_PAUSED','REPLAY_BUSY','REPLAY_QUEUE_FULL']);
async function replayResponse(response){
 const data=await response.json().catch(()=>({}));
 if(!response.ok){
  const limited=response.status===429||queueLimits.has(data.code)||
   (response.status===408&&data.code==='REPLAY_QUEUE_EXPIRED')||data.server_code===540;
  const failure=message=>Object.assign(new Error(message),{limited});
  if(data.code==='ACCESS_REQUIRED')location.replace('/');
  if(data.code==='SERVICE_MAINTENANCE')showMaintenance(true);
  if(response.status===429&&sharedMode){
   const seconds=Number(response.headers.get('Retry-After'));
   if(Number.isFinite(seconds)&&seconds>0){
    const time=seconds>=60?t('{n}분',{n:Math.ceil(seconds/60)}):t('{n}초',{n:seconds});
    throw failure(t('새 작혼 패보는 {time} 후 다시 불러올 수 있습니다.',{time}));
   }
  }
  if(!sharedMode&&(response.status===429||response.status===503))setReplayCooldown(data,response);
  if(response.status===401)await refreshAuth();
  throw failure(apiError(data,response.status));
 }
 return data;
}
function updateMortalButton(){
 const button=$('mortalConvertBtn');
 button.disabled=mortalBusy;
 button.textContent=t(mortalBusy?'모탈 결과를 가져오는 중…':'불러오기');
}
let activeMortal='', queuedMortal='';
async function loadFromMortal(){
 const value=$('mortalInput').value.trim();
 if(mortalBusy){if(value!==activeMortal)queuedMortal=value;return;}
 clearError();
 if(!value){alertError(t('모탈 분석 결과 링크를 붙여넣어 주세요.'));return;}
 activeMortal=value;mortalBusy=true;instantOutput=false;$('roundPanel').hidden=true;$('resultPanel').hidden=true;$('outputArea').value='';updateMortalButton();
 let success=false, sourceType='mortal';
 try{
  if(value.length>classic.maxBytes)throw Error('모탈 결과 파일이 너무 큽니다.');
  const local=mortal.localRecord(value);
  if(local){const instant=!/^https?:/i.test(value);sourceType=instant?'mortal':'tenhou';success=importData(local,instant?'모탈 Classic 패보':'천봉 URL 패보',instant);return;}
  const classicUrl=classic.url(value);
  const saved=classicUrl&&mortal.readSavedClassic(classicUrl);
  if(saved){success=importData(saved,'모탈 Classic 패보',true);return;}
  const source=classicUrl||mortal.reportUrl(value);
  let record;
  if(new URL(source).origin==='https://mjai.ekyu.moe'){
   if(backend.origin)await backend.ready();
   record=await mortal.readReport(source,backend.request);
  }else{
   record=await classic.read(source);
  }
  if($('mortalInput').value.trim()===value&&mode==='mortal'){
   success=importData(record,classicUrl?'모탈 Classic 패보':'모탈 분석 패보',Boolean(classicUrl));
  }
 }catch(e){
  if($('mortalInput').value.trim()===value && mode==='mortal'){
   if(e.code==='MORTAL_ACCESS_DENIED'||e.code==='MORTAL_IMPORT_PAUSED')document.documentElement.dataset.mortalRemote='paused';
   let message=i18n.error(e.message||'모탈 서버에서 결과를 받지 못했습니다.');
   if(e.upstream)message+=' (Mortal HTTP '+e.upstream+')';
   if(e.retryAfter)message+=' '+t('{time} 후 다시 시도할 수 있습니다.',{time:t('{n}초',{n:e.retryAfter})});
   alertError(message);
   const original=classic.url(value);
   if(original){
    $('classicOriginal').href=original;
    $('classicRecovery').hidden=false;
   }
  }
 }finally{
  countReplay(sourceType,success);
  mortalBusy=false;activeMortal='';updateMortalButton();
  const next=queuedMortal;queuedMortal='';
  if(next&&mode==='mortal'&&next===$('mortalInput').value.trim()&&next!==value)loadFromMortal();
 }
}
async function loadFromUrl(){
 const raw=$('paipuInput').value.trim();
 if(busy)return;
 clearSanma();
 if(sharedMode){
  const shared=sharedReportLink(raw);
  if(shared)return loadSharedReport(shared,raw);
  if(isLocalReplay(raw)){
   clearError();
   return countReplay(/^https?:/i.test(raw)?'tenhou':'json',importData(raw,'천봉 패보'));
  }
 }
 if(!sharedMode&&isMortalLink(raw)){$('mortalInput').value=raw;switchTab('mortal');return loadFromMortal();}
 if(Date.now()<retryUntil)return;
 clearError();let value;
 try{value=normalizedUrl(raw);}catch(e){
  alertError(sharedMode?t('지원하는 패보 링크나 JSON을 붙여넣어 주세요.'):i18n.error(e.message));return;
 }
 let success=false, limited=false;
 busy=true;updateConvertButton();
 try{
  const health=await backend.ready();
  const timeout=health.replay_provider==='ricochet'?35000:health.replay_queue_enabled===false?110000:30000;
  const response=await fetch('/api/convert',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:value}),signal:AbortSignal.timeout(timeout)});
  let data=await replayResponse(response);
  const deadline=Date.now()+35*60*1000;
  let pollFailures=0;
  while(data.job){
   renderQueue(data);
   if(Date.now()>deadline)throw Error(t('대기 시간이 길어졌습니다. 잠시 후 다시 접수해 주세요.'));
   await new Promise(resolve=>setTimeout(resolve,Math.min(5,Math.max(2,Number(data.poll_after)||2))*1000));
   // A mobile connection can briefly drop. Retry only the status read,
   // never another submission or a completed conversion error.
   try{
    const poll=await fetch('/api/convert/status?job='+encodeURIComponent(data.job),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    data=await replayResponse(poll);
    pollFailures=0;
   }catch(error){
    if(!(error instanceof TypeError||['TimeoutError','AbortError'].includes(error.name))||++pollFailures>2)throw error;
   }
  }
  if(!sharedMode||mode==='url'&&$('paipuInput').value.trim()===raw)success=importData(data,'작혼 공유 패보');
 }catch(e){
  limited=e.limited===true;
  if(sharedMode&&(mode!=='url'||$('paipuInput').value.trim()!==raw))return;
  const msg=e.name==='TimeoutError'||e.name==='AbortError'?t('서버 응답을 기다리는 중 연결이 끊겼습니다. 잠시 후 다시 접수해 주세요.'):i18n.error(e.message);
  if(e instanceof TypeError){$('backendDetail').textContent=t('변환 서버에 연결할 수 없습니다.');$('backendInfo').hidden=false;}
  alertError(msg);
 }finally{countReplay('majsoul',success,limited);busy=false;queueSnapshot=null;$('queuePanel').hidden=true;updateConvertButton();}
}
async function copyOutput(){
 const el=$('outputArea');
 $('copyCheckInput').value='';$('copyCheckStatus').textContent='';
 const copied=await globalThis.PaipuClipboard.copyText(el.value,el);
 toast(copied?'NAGA용 URL을 복사했어요.':'자동 복사가 허용되지 않았습니다. 선택된 URL을 직접 복사해 주세요.');
 return copied;
}
function checkCopiedText(){
 const check=globalThis.PaipuClipboard.inspectPaste($('outputArea').value,$('copyCheckInput').value);
 const keys={match:'원문과 일치합니다. {n}개 URL의 줄바꿈이 유지됐습니다.',linebreaks:'줄바꿈이 사라졌습니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.',changed:'복사한 내용이 원문과 다릅니다. 원본 {n}줄, 붙여넣기 {m}줄입니다.'};
 $('copyCheckStatus').textContent=check.state==='empty'?'':t(keys[check.state],{n:check.expectedLines,m:check.actualLines});
}
$('copyCheckInput').addEventListener('input',checkCopiedText);
// iPhone users copy the visible text themselves; never overwrite that clipboard.
$('automaticCopyActions').hidden=globalThis.PaipuClipboard.isIOS();
$('automaticCopyExtras').hidden=globalThis.PaipuClipboard.isIOS();
let textViewUrl=null;
function updateTextView(text){
 if(textViewUrl)URL.revokeObjectURL(textViewUrl);
 textViewUrl=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
 $('textViewLink').href=textViewUrl;
}
function saveJSON(){
 const selected=parser.jsonForSelection(rounds,chosen,$('anonymousCheck').checked);
 downloadReplayFile(JSON.stringify(selected.length===1?selected[0]:selected,null,2),'application/json','PAIPU_selected_rounds.json');
}
function downloadReplayFile(text,type,name){
 const url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function saveEpsilonJSONL(three){
 const match=three?sanma:rounds;
 if(!match||(!three&&!match.length))return;
 const button=$(three?'sanmaEpsilonBtn':'epsilonDownloadBtn');
 const error=$(three?'sanmaError':'epsilonError');
 const anonymous=$(three?'sanmaAnonymous':'anonymousCheck').checked;
 const current=()=>match===(three?sanma:rounds);
 error.hidden=true;
 button.disabled=true;
 button.textContent=t('JSONL 변환 중…');
 try{
  const text=three?globalThis.PaipuSanma.convert(match,anonymous):await globalThis.PaipuEpsilon.convert(match,anonymous);
  if(current())downloadReplayFile(text,'application/x-ndjson',three?'PAIPU_Epsilon_3P.jsonl':'PAIPU_Epsilon.jsonl');
 }catch(failure){
  if(current()){error.textContent=t('JSONL 변환에 실패했습니다.')+' '+i18n.error(failure.message);error.hidden=false;}
 }finally{
  button.disabled=false;button.textContent=t('Epsilon-Prism용 전체 JSONL 저장');
 }
}
async function openNaga(){
 // Keep focus until copying finishes. Same-tab navigation also works after
 // asynchronous permission checks on browsers which block delayed popups.
 // Never access NAGA cookies or call its analysis/charge API.
 if(!await copyOutput())return false;
 location.assign('https://naga.dmv.nico/naga_report/order_form/?show_tab=1');
 return true;
}
function saveOutput(){downloadReplayFile($('outputArea').value,'text/plain','NAGA_selected_rounds.txt');}
window.addEventListener('pagehide',()=>{$('operatorKeyInput').value='';});
$('nagaBtn').onclick=openNaga;
$('jsonDownloadBtn').onclick=saveJSON;
$('fullJsonDownloadBtn').onclick=()=>{
 const error=$('epsilonError');error.hidden=true;
 try{
  const match=parser.fullRecord(rounds,$('anonymousCheck').checked);
  downloadReplayFile(JSON.stringify(match,null,2),'application/json','PAIPU_yonma.json');
 }catch(failure){error.textContent=i18n.error(failure.message);error.hidden=false;}
};
$('sanmaDownloadBtn').onclick=()=>{
 if(!sanma)return;
 const match=$('sanmaAnonymous').checked?{...sanma,name:['Aさん','Bさん','Cさん']}:sanma;
 downloadReplayFile(JSON.stringify(match,null,2),'application/json','PAIPU_sanma.json');
};
$('sanmaResetBtn').onclick=()=>{clearSanma();$('resetBtn').click();};
$('sanmaEpsilonBtn').onclick=()=>saveEpsilonJSONL(true);
$('epsilonDownloadBtn').onclick=()=>saveEpsilonJSONL(false);
$('urlTab').onclick=()=>switchTab('url');$('fileTab').onclick=()=>switchTab('file');$('convertUrlBtn').onclick=loadFromUrl;const zone=$('dropzone');zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('jsonInput').click();}};zone.ondragover=e=>{e.preventDefault();zone.classList.add('hover');};zone.ondragleave=()=>zone.classList.remove('hover');zone.ondrop=e=>{e.preventDefault();zone.classList.remove('hover');readFile(e.dataTransfer?.files?.[0]);};
$('jsonInput').onchange=e=>readFile(e.target.files?.[0],$('classicOriginal').getAttribute('href'));
$('mortalTab').onclick=()=>switchTab('mortal');
$('mortalConvertBtn').onclick=loadFromMortal;
$('classicSavedFile').onclick=()=>{const picker=$('jsonInput');picker.value='';picker.click();};
$('classicSaveBtn').onclick=()=>{
 if(!classicToSave)return;
 try{
  mortal.saveClassic(classicToSave.original,classicToSave.data);
  $('classicSaveBtn').hidden=true;
  toast('저장했습니다. 같은 브라우저에서 원본 주소로 다시 열 수 있습니다.');
 }catch{toast('이 브라우저에서 패보를 저장할 수 없습니다.');}
};
$('mortalInput').addEventListener('input',()=>{if(!$('classicRecovery').hidden){clearClassicRecovery();$('errorBox').hidden=true;}});
$('mortalInput').onkeydown=event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();loadFromMortal();}};
mortal.onPaste($('mortalInput'),loadFromMortal);
if(!privateAccess)mortal.onPaste($('paipuInput'),()=>{if(mode==='url'){$('mortalInput').value=$('paipuInput').value;switchTab('mortal');loadFromMortal();}});
function renderSharedReplayEntry(){
 $('urlTabLabel').textContent=t('패보 붙여넣기');
 $('replayInputLabel').textContent=t('패보 링크 또는 JSON');
 $('replayInputHint').textContent=t('작혼 공유 링크, Miai·고쿠잔 결과 링크, 천봉 편집기 링크나 패보 JSON을 붙여넣으세요.');
 $('paipuInput').placeholder=t('작혼·Miai·고쿠잔 링크 또는 JSON');
}
if (sharedMode){
 $('mortalTab').hidden=true;
 $('miaiGuide').hidden=false;
 showMaintenance(false);
 renderSharedReplayEntry();
 switchTab('url');
 const input=$('paipuInput');
 let pasteTimer=0,lastPasted='';
 function loadPastedLink(){
  clearTimeout(pasteTimer);
  pasteTimer=setTimeout(()=>{
   const value=input.value.trim();
   if(mode==='url'&&!busy&&value&&value!==lastPasted&&
      (validUrl(value)||sharedReportLink(value)||isLocalReplay(value))){
    lastPasted=value;
    loadFromUrl();
   }
  },120);
 }
 input.addEventListener('paste',loadPastedLink);
 input.addEventListener('input',event=>{
  updateConvertButton();
  if(input.value.trim()!==lastPasted)lastPasted='';
  if(!event.isComposing&&(event.inputType==='insertFromPaste'||
     event.inputType==='insertReplacementText'||event.data?.length>1||
     (!event.data&&(!event.inputType||event.inputType==='insertText'))))loadPastedLink();
 });
}
if(mortalOnly){
 $('urlTab').hidden=true;
 showMaintenance(true);
 switchTab(pageParameters.get('input')==='file'?'file':'mortal');
}
$('resetBtn').onclick=()=>{$('inputPanel').hidden=false;$('roundPanel').hidden=true;$('resultPanel').hidden=true;clearError();$('inputPanel').scrollIntoView({behavior:'smooth'});};$('allBtn').onclick=()=>setChosen(()=>true);$('noneBtn').onclick=()=>setChosen(()=>false);$('eastBtn').onclick=()=>setChosen(r=>r.roundNo<4);$('southBtn').onclick=()=>setChosen(r=>r.roundNo>=4&&r.roundNo<8);$('generateBtn').onclick=buildOutput;$('copyBtn').onclick=copyOutput;$('downloadBtn').onclick=saveOutput;$('editBtn').onclick=()=>{$('resultPanel').hidden=true;$('roundPanel').hidden=false;};
// Server-backed Yostar authentication; no passwords and no session token in JS storage.
function apiError(data,status){
 if(['SDK_RESPONSE_ERROR','SDK_PROJECT_CONFIG_ERROR','YOSTAR_AUTH_FAILED','SDK_REFRESH_REJECTED'].includes(data.code)){
  const detail=i18n.sdkDetail(data);
  if(detail)return i18n.error(data.error)+' ('+detail+'; PAIPU HTTP '+status+')';
 }
 if(data.code==='SERVER_CONGESTED'){
  const message=t('안정적인 서비스 제공을 위해 새로운 패보 조회를 일시적으로 중단했습니다. 안내된 시간 이후 다시 이용해 주세요.');
  const retryAt=Number(data.retry_at)||(Date.now()/1000+Number(data.retry_after||0));
  const time=new Intl.DateTimeFormat({ko:'ko-KR',en:'en-GB',ja:'ja-JP'}[i18n.language],{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(retryAt*1000));
  return message+' '+t('다시 시도할 수 있는 시간: {time}',{time})+' '+t('이전에 불러온 패보와 JSON 파일은 계속 사용할 수 있습니다.');
 }
 if(data.code==='ACCOUNT_LOAD_LIMITED')return t('계정 보호를 위해 신규 조회를 조절하고 있습니다. {n}초 후 다시 시도해 주세요. 저장된 패보와 JSON 파일은 계속 이용할 수 있습니다.',{n:Math.max(1,Math.ceil(Number(data.retry_after)||1))});
 if(data.code==='UPSTREAM_REPLAY_LIMITED')return t('작혼의 패보 조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
 if(data.code==='OPERATOR_REPLAY_PAUSED'||data.code==='OPERATOR_REPLAY_INTERVAL'){
  const seconds=Math.max(1,Math.ceil(Number(data.retry_after)||1));
  return i18n.error(data.error)+' '+t('{time} 후 다시 시도할 수 있습니다.',{time:t('{n}초',{n:seconds})});
 }
 if(data.code==='REPLAY_QUEUE_EXPIRED')return t('대기 요청이 만료되었거나 서버가 재시작됐습니다. 다시 접수해 주세요.');
 if(data.code==='REPLAY_QUEUE_FULL')return t('대기열이 가득 찼습니다. 잠시 후 다시 접수해 주세요.');
 if(data.code==='REPLAY_ALREADY_QUEUED')return t('이미 접수한 패보를 처리 중입니다. 완료 후 다른 패보를 접수해 주세요.');
 if(data.code==='REPLAY_BUSY')return t('현재 다른 패보를 처리 중입니다. 잠시 후 다시 시도해 주세요.');
 if(data.code==='VISITOR_RATE_LIMITED')return t('짧은 시간에 요청이 많았습니다. 버튼의 대기 시간이 끝나면 다시 이용할 수 있습니다.');
 if(data.code==='SERVICE_RATE_LIMITED')return t('현재 패보 조회가 몰리고 있습니다. 버튼의 대기 시간이 끝나면 다시 시도해 주세요.');
 const message=i18n.error(data.error||t('요청에 실패했습니다. 잠시 후 다시 시도해 주세요.'));
 const code=typeof data.code==='string'&&/^[A-Z_]+$/.test(data.code)?data.code:'';
 return message+` (HTTP ${status}${code?' · '+code:''}${Number.isInteger(data.server_code)&&data.server_code?' · '+data.server_code:''})`;
}
async function api(path, value={}) {
  const res=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(serviceSetup?{'X-Paipu-Operator-Key':$('operatorKeyInput').value}:{})},body:JSON.stringify(value)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Object.assign(Error(apiError(data,res.status)),{data,httpStatus:res.status,
   hideCode:data.stage==='sdk_login'||['NO_PENDING_EMAIL_CODE','ACCOUNT_CHANGED'].includes(data.code)});
  return data;
}
async function refreshAuth(){
  try{
    const res=await fetch('/api/auth/status',{credentials:'same-origin',cache:'no-store'});
    const data=await res.json();
    authSnapshot=data;renderAuth(data);
  }catch(e){authenticated=false;$('backendDetail').textContent=t('계정 연결 상태를 확인하지 못했습니다. 페이지를 새로고침해 주세요.');$('backendInfo').hidden=false;}
}
function renderAuth(data){
    authenticated=!!data.authenticated;
    sharedReady=!!data.shared_ready;
    managedAccounts=operatorMode&&data.operator_manages_accounts===true;
    serviceSetup=operatorMode&&(!!data.shared_configured||!!data.operator_auth_required);
    $('personalEmailFields').hidden=serviceSetup;
    $('operatorAccess').hidden=!serviceSetup;
    $('sendCodeBtn').textContent=serviceSetup?t('공용 계정 인증 메일 발송'):t('인증 메일 발송');
    $('sharedReady').hidden=true;
    $('sharedSetup').hidden=true;
    $('authPanel').hidden=!operatorMode;
    if(data.shared_configured){
      const storageText=data.shared_session_storage==='encrypted_postgres'
        ? t(' 인증 정보는 외부 DB에 암호화 저장되며 서버 재시작 후 복원됩니다.')
        : data.shared_session_storage==='encrypted_file'
        ? t(' 세션은 서버의 암호화 저장 파일에서 복원됩니다.')
        : t(' 현재 메모리 저장 모드이므로 서버 재시작 후에는 운영자 재인증이 필요합니다.');
      $('sharedSetupDetail').textContent=operatorMode
        ? t('서버에 지정한 공용 계정 이메일로 인증하면 방문자가 로그인 없이 패보를 조회할 수 있습니다.')+storageText
        : t('공용 계정의 최초 인증 또는 재인증이 필요합니다. 운영자 설정 화면에서 연결해 주세요.');
      if(data.shared_storage_available===false)$('sharedSetupDetail').textContent=t('인증 저장소에 연결할 수 없습니다. 인증 정보는 보존되어 있으며 서버의 저장소 설정 확인이 필요합니다. JSON 업로드는 계속 사용할 수 있습니다.');
      if(operatorMode)$('authInfo').textContent=t('지정된 공용 계정만 등록됩니다. 일반 방문자에게 이메일·토큰은 공개되지 않습니다. 인증이 만료되면 운영자가 다시 인증해야 합니다.');
    }
    $('accountSlotField').hidden=!serviceSetup;
    if(serviceSetup)fillAccountOptions();
    $('authLoggedOut').hidden=authenticated&&!serviceSetup;
    $('authLoggedIn').hidden=!authenticated||serviceSetup;
    $('signedInEmail').textContent=(data.email||t('로그인됨'))+' · '+String(data.region||'kr').toUpperCase();
    if(authenticated){$('regionSelect').value=data.region||'kr';$('regionSelect').disabled=true;}else{$('regionSelect').disabled=serviceSetup;}
    updateAccountSelection();
    $('authStatus').textContent=operatorMode&&data.shared_configured?(sharedReady?t('공용 조회 계정 연결됨'):t('공용 계정 최초 인증 필요')):authenticated?(data.game_authenticated?t('게임 로그인 및 패보 조회 확인됨'):t('이메일 인증 완료 · 게임 로그인은 조회 시 확인')):t('작혼 패보를 읽기 위한 이메일 인증');
}
function hidePendingCode(){$('verifyRow').hidden=true;$('codeInput').value='';}
function optionAccounts(){
 return managedAccounts ? accountSnapshot?.accounts||[] : authSnapshot?.shared_accounts||[{slot:1,ready:sharedReady}];
}
function fillAccountOptions(preferred){
 const picker=$('accountSlot');
 const selected=String(preferred??picker.value);
 const before=picker.selectedOptions[0]?.dataset.revision;
 picker.replaceChildren();
 for(const account of optionAccounts()){
  const option=document.createElement('option');
  option.value=String(account.slot);
  if(account.revision)option.dataset.revision=account.revision;
  const ready=account.authenticated??account.ready;
  option.textContent=t('조회 계정 {n}',{n:account.slot})+' · '+String(account.region||'kr').toUpperCase()+' · '+(ready?t('연결됨'):t('최초 인증 필요'));
  picker.append(option);
 }
 if([...picker.options].some(o=>o.value===selected))picker.value=selected;
 if(managedAccounts&&before!==picker.selectedOptions[0]?.dataset.revision)hidePendingCode();
 updateAccountSelection();
}
function updateAccountSelection(){
 const picker=$('accountSlot');
 const selected=optionAccounts().find(a=>String(a.slot)===picker.value);
 if(serviceSetup&&selected)$('regionSelect').value=selected.region||'kr';
 picker.disabled=authBusy||!selected;
 $('sendCodeBtn').disabled=authBusy||(serviceSetup&&!selected);
 $('operatorSettings').hidden=managedAccounts&&!accountSnapshot;
}
function enrollmentTarget(){
 const slot=$('accountSlot');
 return {account_slot:Number(slot.value),...(managedAccounts?{revision:slot.selectedOptions[0]?.dataset.revision}:{})};
}
function authError(e){
 if(e.hideCode)hidePendingCode();
 const el=$('authFeedback');el.textContent=e.message;el.hidden=false;el.scrollIntoView({behavior:'smooth',block:'nearest'});
}
$('sendCodeBtn').onclick=async()=>{
  const btn=$('sendCodeBtn');authBusy=true;updateAccountSelection();
  hidePendingCode();clearError();btn.textContent=t('발송 중…');
  try{
    await api('/api/auth/send-code',serviceSetup?{service_account:true,...enrollmentTarget()}:{email:$('emailInput').value.trim(),region:$('regionSelect').value});
    $('operatorSettings').open=true;$('verifyRow').hidden=false;toast('Yostar 인증 메일을 확인해 주세요.');$('codeInput').focus();
  }catch(e){authError(e);}
  finally{authBusy=false;updateAccountSelection();btn.textContent=serviceSetup?t('공용 계정 인증 메일 발송'):t('인증 메일 발송');}
};
function renderAccounts(data, preferred){
 accountSnapshot=data;
 if(serviceSetup)fillAccountOptions(preferred);
 globalThis.PaipuOperatorDashboard.render(data);
 renderOperatorReplay();
 renderOperatorLimits(data.protection?.operator_limits);
}
function updateOperatorLimitTimer(){
 if(!operatorLimits)return;
 const now=performance.now(), remain=until=>Math.max(0,Math.ceil((until-now)/1000));
 const manual=remain(manualUntil), provider=remain(providerUntil);
 const badge=$('operatorLimitBadge');
 badge.textContent=manual?t('수동 중단 {n}초 남음',{n:manual}):t('수동 중단 없음');
 badge.className='operator-badge '+(manual?'warn':'');
 $('operatorPauseRelease').disabled=!manual||editing;
 $('operatorProviderHold').hidden=!provider;
 $('operatorProviderHold').textContent=provider?t('작혼 보호 대기 {n}초 남음',{n:provider}):'';
 if(!manual&&!provider){clearInterval(operatorLimitTimer);operatorLimitTimer=0;}
}
function renderOperatorLimits(data){
 $('operatorLimitPanel').hidden=!operatorMode||!accountSnapshot?.controls||!data;
 if(data!==operatorLimits){
  clearInterval(operatorLimitTimer);operatorLimitTimer=0;
  operatorLimits=data;
  if(data){
   const now=performance.now();
   manualUntil=now+data.manual_retry_after*1000;
   providerUntil=now+data.provider_retry_after*1000;
   const interval=$('operatorIntervalInput');
   interval.value=String(data.interval_seconds);
   interval.min=String(data.default_interval_seconds);interval.max=String(data.max_interval_seconds);
   $('operatorPauseInput').max=String(data.max_pause_seconds);
   if(data.manual_retry_after||data.provider_retry_after)operatorLimitTimer=setInterval(updateOperatorLimitTimer,1000);
  }
 }
 updateOperatorLimitTimer();
}
function changeOperatorLimit(action,button,seconds){
 if(!operatorLimits)return;
 return editOperator('replay-limits',{action,seconds},button,result=>{
  renderAccounts({...accountSnapshot,protection:{...accountSnapshot.protection,operator_limits:result.operator_limits}});
  toast(action==='interval'?'조회 간격을 저장했습니다.':action==='pause'?'신규 조회를 일시 중단했습니다.':'수동 중단을 해제했습니다.');
 });
}
$('operatorIntervalForm').onsubmit=event=>{
 event.preventDefault();
 if(event.currentTarget.reportValidity())return changeOperatorLimit('interval',$('operatorIntervalSave'),$('operatorIntervalInput').valueAsNumber);
};
$('operatorIntervalReset').onclick=()=>changeOperatorLimit('interval',$('operatorIntervalReset'),operatorLimits?.default_interval_seconds);
$('operatorPauseForm').onsubmit=event=>{
 event.preventDefault();
 if(event.currentTarget.reportValidity())return changeOperatorLimit('pause',$('operatorPauseApply'),$('operatorPauseInput').valueAsNumber);
};
$('operatorPauseRelease').onclick=()=>changeOperatorLimit('resume',$('operatorPauseRelease'));
function clearOperatorPreview(){
 if(!operatorPreview)return;
 clearSanma();
 operatorPreview=false;rounds=[];chosen=new Set();latestFile='';
 $('roundPanel').hidden=true;$('resultPanel').hidden=true;
 $('roundList').replaceChildren();$('matchNames').textContent='';$('outputArea').value='';updateTextView('');
 $('copyCheckInput').value='';$('copyCheckStatus').textContent='';
}
function renderOperatorReplay(){
 $('operatorReplayPanel').hidden=!operatorMode||!accountSnapshot?.controls;
 $('operatorReplayOutcome').hidden=!operatorReplay;
 $('operatorReplayBtn').disabled=operatorReplay?.phase==='running';
 $('operatorReplayBtn').textContent=t('실제 조회 테스트');
 $('operatorReplayOpen').hidden=operatorReplay?.phase!=='success';
 const phase=operatorReplay?.phase||'';
 $('operatorReplayOutcome').dataset.result=phase;
 let title='', message='';
 if(phase==='running')title=t('작혼에 패보를 요청하는 중…');
 if(phase==='success'){
  const d=operatorReplay.data;
  title=t('실제 조회 성공: {n}국 변환',{n:d.rounds});
  message=t('조회 계정 {n} / {seconds}초',{n:d.account_slot,seconds:(d.elapsed_ms/1000).toFixed(1)});
 }
 if(phase==='failure'){
  const error=operatorReplay.error,d=error.data;
  const didNotStart=!operatorReplay.submitted||d?.account_slot===null||
    ['OPERATOR_REPLAY_BUSY','OPERATOR_AUTH_REQUIRED','OPERATOR_STORAGE_REQUIRED'].includes(d?.code);
  title=d?.account_slot?t('조회 계정 {n}에서 실패했습니다.',{n:d.account_slot}):
        didNotStart?t('조회가 시작되지 않았습니다.'):t('조회 결과를 확인하지 못했습니다.');
  if(d?.code==='SERVER_CONGESTED')message=t('전체 조회가 일시 중단돼 테스트할 수 없습니다.');
  else if(d?.code==='ACCOUNT_LOAD_LIMITED')message=t('보호 대기');
  else if(d?.code==='OPERATOR_REPLAY_PAUSED'||d?.code==='OPERATOR_REPLAY_INTERVAL')message=i18n.error(d.error);
  else message=d?apiError(d,error.httpStatus):operatorReplay.submitted?
       t('변환 서버에 연결할 수 없습니다.'):i18n.error(error.message);
  if(d?.server_code===540)message+=' ('+t('코드 {n}',{n:540})+')';
  if(Number.isFinite(d?.retry_after)&&d.retry_after>0){
   const time=d.retry_after>=60?t('{n}분',{n:Math.ceil(d.retry_after/60)}):t('{n}초',{n:Math.ceil(d.retry_after)});
   message+=' '+t('{time} 후 다시 시도할 수 있습니다.',{time});
  }
 }
 $('operatorReplaySummary').textContent=title;
 $('operatorReplayDetail').textContent=message;
 $('operatorReplayDetail').hidden=!message;
}
$('operatorReplayForm').onsubmit=async event=>{
 event.preventDefault();
 if(!operatorMode||!accountSnapshot?.controls||operatorReplay?.phase==='running')return;
 clearOperatorPreview();
 let url;
 try{url=normalizedUrl($('operatorReplayInput').value);}
 catch(error){operatorReplay={phase:'failure',error};renderOperatorReplay();return;}
 const id=++operatorReplayId;
 operatorReplay={phase:'running'};renderOperatorReplay();
 try{
  const data=await api('/api/operator/replay-test',{url});
  if(id!==operatorReplayId)return;
  if(!data.ok||!Number.isInteger(data.rounds)||data.rounds<1||data.replay?.log?.length!==data.rounds)
   throw Error('Invalid replay test response');
  operatorReplay={phase:'success',data};
 }catch(error){if(id===operatorReplayId)operatorReplay={phase:'failure',error,submitted:true};}
 finally{if(id===operatorReplayId)renderOperatorReplay();}
};
$('operatorReplayOpen').onclick=()=>{
 if(!accountSnapshot?.controls||operatorReplay?.phase!=='success')return;
 operatorPreview=true;importData(operatorReplay.data.replay,'테스트 패보');
};
async function readAccounts(preferred){
 const key=$('operatorKeyInput').value;
 const data=await api('/api/auth/accounts');
 if(key!==$('operatorKeyInput').value)return false;
 renderAccounts(data, preferred);
 return true;
}
async function refreshAccounts(){
 if(!serviceSetup||editing)return;
 const key=$('operatorKeyInput').value,button=$('accountStatusBtn');
 button.disabled=true;button.textContent=t('불러오는 중…');
 clearError();
 const usage=refreshUsage(key);
 try{await readAccounts();}catch(e){if(key===$('operatorKeyInput').value)authError(e);}
 finally{await usage;button.disabled=false;button.textContent=t('조회·새로고침');}
}
async function refreshUsage(key){
 let data;
 try{data=await api('/api/operator/usage');}
 catch(error){
  if(key===$('operatorKeyInput').value)globalThis.PaipuOperatorDashboard.renderUsage(null,error.httpStatus!==403);
  return;
 }
 if(key===$('operatorKeyInput').value)globalThis.PaipuOperatorDashboard.renderUsage(data);
}
$('accountStatusBtn').onclick=refreshAccounts;
$('operatorKeyInput').addEventListener('keydown',event=>{if(event.key==='Enter'&&!$('accountStatusBtn').disabled)refreshAccounts();});
$('operatorKeyInput').addEventListener('input',()=>{
 $('operatorUsage').hidden=true;
 accountSnapshot=null;clearError();hidePendingCode();globalThis.PaipuOperatorDashboard.clear();
 operatorReplayId++;operatorReplay=null;clearOperatorPreview();$('operatorReplayForm').reset();renderOperatorReplay();
 renderOperatorLimits(null);$('operatorLimitPanel').open=false;$('operatorPauseForm').reset();
 $('operatorAddForm').reset();$('operatorAddAccount').open=false;
 if(managedAccounts)fillAccountOptions();
});
$('accountSlot').onchange=()=>{hidePendingCode();clearError();updateAccountSelection();globalThis.PaipuOperatorDashboard.selectedAccount();};
async function editOperator(path, data, button, after){
 if(editing||authBusy||!accountSnapshot?.controls)return;
 editing=true;button.disabled=true;clearError();
 const key=$('operatorKeyInput').value;
 try{
  const result=await api('/api/operator/'+path,data);
  if(key===$('operatorKeyInput').value)await after(result);
 }catch(e){if(key===$('operatorKeyInput').value)authError(e);}
 finally{
  editing=false;
  button.disabled=button===$('operatorAddBtn')&&accountSnapshot?.accounts.length>=accountSnapshot?.controls?.capacity;
  updateOperatorLimitTimer();
 }
}
$('operatorModeBtn').onclick=()=>{
 const enabled=accountSnapshot?.controls?.maintenance===false;
 return editOperator('mode',{maintenance:enabled},$('operatorModeBtn'),result=>{
  // This response is sent only after the mode has committed to storage.
  renderAccounts({...accountSnapshot,controls:{...accountSnapshot.controls,maintenance:result.maintenance}});
  toast(result.maintenance?'점검 모드로 바꿨어요.':'운영 모드로 바꿨어요.');
 });
};
$('operatorAddForm').onsubmit=event=>{
 event.preventDefault();
 if(!event.currentTarget.reportValidity())return;
 return editOperator('accounts/add',{email:$('operatorNewEmail').value,region:$('operatorNewRegion').value},$('operatorAddBtn'),async result=>{
  $('operatorAddForm').reset();$('operatorAddAccount').open=false;
  toast('계정을 등록했습니다.');
  if(await readAccounts(result.slot)){
   $('operatorSettings').open=true;$('accountSlot').focus();
  }
 });
};
document.addEventListener('paipu-delete-account',event=>{
 const a=event.detail,button=$('account-detail-'+a.slot)?.querySelector('.operator-delete');
 if(!button||editing||authBusy||!accountSnapshot?.controls||
    !window.confirm(t('{email} 계정을 삭제할까요? 저장된 로그인이 삭제됩니다.',{email:a.email})))return;
 return editOperator('accounts/delete',{slot:a.slot,revision:a.revision},button,async()=>{
  if($('accountSlot').value===String(a.slot))hidePendingCode();
  toast('계정을 삭제했습니다.');await readAccounts();$('accountStateSummary').querySelector('[aria-pressed=true]')?.focus();
 });
});
$('verifyBtn').onclick=async()=>{
  const btn=$('verifyBtn');authBusy=true;updateAccountSelection();btn.disabled=true;btn.textContent=t('인증 중…');clearError();
  try{
    await api('/api/auth/verify',{code:$('codeInput').value.trim(),...(serviceSetup?enrollmentTarget():{})});
    hidePendingCode();await refreshAuth();if(serviceSetup)await refreshAccounts();toast('인증 성공.');
    if(!serviceSetup && $('paipuInput').value.trim() && validUrl($('paipuInput').value))await loadFromUrl();
  }catch(e){authError(e);}
  finally{authBusy=false;updateAccountSelection();btn.disabled=false;btn.textContent=t('로그인');}
};
$('logoutBtn').onclick=async()=>{
  try{await api('/api/auth/logout');await refreshAuth();toast('로그아웃했습니다.');}
  catch(e){authError(e);}
};
async function detectKoreanProvider(){
  try{
    const data=await backend.ready();
    document.documentElement.dataset.mortalRemote=data.mortal_link_import_available===true?'ready':'paused';
    $('buildVersion').textContent=` · ${data.version||''} · ${(data.build_commit||'local').slice(0,7)}`;
    if(mortalOnly||sharedMode)return;
    koreanServerReady=data.kr_fetch_available===true;
    if(!koreanServerReady){$('backendDetail').textContent=t('패보 변환 라이브러리 로딩에 실패했습니다. 서버 설치 상태를 확인해 주세요.');$('backendInfo').hidden=false;}
    await refreshAuth();
  }catch(e){if(mortalOnly||sharedMode)return;if(backend.origin)showMaintenance(true);$('backendDetail').textContent=t('패보 서버가 실행되고 있지 않습니다. 웹서버로 사이트를 열어야 합니다.');$('backendInfo').hidden=false;}
}
document.addEventListener('paipu-language-change',()=>{
 clearError();$('toast').hidden=true;renderServerState();
 if(sharedMode)renderSharedReplayEntry();
 if(authSnapshot)renderAuth(authSnapshot);
 updateConvertButton();
 updateMortalButton();$('inputHeading').textContent=t(inputTitles[mode]);
 if(queueSnapshot)renderQueue(queueSnapshot);
 if(accountSnapshot)renderAccounts(accountSnapshot);
 if(!$('verifyBtn').disabled)$('verifyBtn').textContent=t('로그인');
 if(rounds.length){renderRounds();$('matchTitle').textContent=t(latestFile);if(!$('resultPanel').hidden)buildOutput();}
});
detectKoreanProvider();
// Support opening this website with a replay ID in the page URL, e.g.
// https://host.example/?paipu=261014-xxx_a123. No conversion is claimed without a provider.
const externalPaipu = new URL(location.href).searchParams.get('paipu');
if (!sharedMode && externalPaipu && /^[A-Za-z0-9_-]{12,160}$/.test(externalPaipu)) {
  $('paipuInput').value='https://game.mahjongsoul.com/?paipu='+externalPaipu;
}
// Allow an external converter to link directly to this page with a Tenhou JSON URL in the hash.
// Never auto-submit a NAGA request (NP charge).
const classicTransfer=mortalOnly&&/^#classic-replay=([a-f0-9]{16})\./.exec(location.hash);
if(classicTransfer){
 const fragment=location.hash;
 history.replaceState(history.state,'',location.pathname+location.search);
 const original='https://mjai.ekyu.moe/report/'+classicTransfer[1]+'.html';
 $('mortalInput').value=original;
 mortal.unpackRecord(mortal.transferPrefix+fragment.slice(classicTransfer[0].length))
  .then(record=>{if(mode==='mortal'&&$('mortalInput').value===original)countReplay('mortal',importClassic(record,original));})
  .catch(()=>{countReplay('mortal',false);alertError(t('모탈 결과를 가져오지 못했습니다. 원본 JSON을 이용해 주세요.'));});
}else if(mortalOnly&&(location.hash.startsWith('#classic=')||location.hash.startsWith('#classic-data='))){
 const fragment=location.hash;history.replaceState(history.state,'',location.pathname+location.search);
 try{
  if(fragment.startsWith('#classic=')){
   const url=classic.url(decodeURIComponent(fragment.slice('#classic='.length)));
   if(!url)throw Error('모탈 분석 결과 링크를 붙여넣어 주세요.');
   $('mortalInput').value=url;loadFromMortal();
  }else{
   if(fragment.length>524320)throw Error('모탈 결과 파일이 너무 큽니다.');
   const record=mortal.localRecord(decodeURIComponent(fragment.slice('#classic-data='.length)));
   if(!record)throw Error(classic.missing);
   countReplay('mortal',importData(record,'모탈 Classic 패보',true));
  }
 }catch(e){alertError(i18n.error(e.message));}
}else if(mortalOnly&&/^#report=[a-f0-9]{16}\.(?:json|html)$/.test(location.hash)){
 const source='https://mjai.ekyu.moe/report/'+location.hash.slice(8);
 history.replaceState(history.state,'',location.pathname+location.search);
 $('mortalInput').value=source;
 loadFromMortal();
}else if(mortalOnly&&location.hash.startsWith(mortal.transferPrefix)){
 const fragment=location.hash;
 history.replaceState(history.state,'',location.pathname+location.search);
 mortal.unpackRecord(fragment).then(record=>countReplay('mortal',importData(record,'모탈 분석 패보')))
  .catch(()=>{countReplay('mortal',false);alertError(t('모탈 결과를 가져오지 못했습니다. 원본 JSON을 이용해 주세요.'));});
}else if(!operatorMode&&location.hash.startsWith('#json=')){
 let success=false;
 try{
  const encoded=location.hash.slice(6);
  if(mortalOnly)history.replaceState(history.state,'',location.pathname+location.search);
  success=importData(JSON.parse(decodeURIComponent(encoded)),'천봉 URL 패보');
 }catch(e){alertError(t('URL JSON을 읽을 수 없습니다: ')+i18n.error(e.message));}
 finally{countReplay('tenhou',success);}
}
})();
