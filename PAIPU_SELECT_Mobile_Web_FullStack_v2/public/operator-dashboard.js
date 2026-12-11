/* Private dashboard presentation. Data arrives only through the existing
   operator-authorized endpoint; this module never fetches or stores credentials. */
(() => {
'use strict';
const $=id=>document.getElementById(id), I=globalThis.PaipuI18n, t=(s,v)=>I.t(s,v);
const locale=()=>({ko:'ko-KR',en:'en-GB',ja:'ja-JP'}[I.language]);
const number=n=>new Intl.NumberFormat(locale()).format(n??0);
const date=n=>n?new Intl.DateTimeFormat(locale(),{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(n*1000)):t('없음');
const shortDay=s=>s?s.slice(5).replace('-','/'):t('없음');
let snapshot=null, usageSnapshot=null, selectedUsageDay=null, expanded=null;
const trendSeries=[
 ['visitors','chart-visit','순 방문 브라우저'],
 ['attempts','chart-attempt','입력 시도'],
 ['successes','chart-success','불러오기 성공'],
];
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function badge(text,kind=''){return el('span',text,'operator-badge '+kind);}
function state(a){
 if(!a.authenticated)return [t('인증 필요'),'warn',true];
 if(a.unavailable_reason)return [t('로그인 확인'),'warn',true];
 if(a.rate_limit_seconds>0)return [t('540 휴식'),'warn',true];
 if(a.cooldown_seconds>0)return [t('휴식 중'),'wait',true];
 if(snapshot.active_slot===a.slot)return [t('처리 중'),'active',false];
 const budget=snapshot.scheduler?.accounts?.[String(a.slot)];
 if(budget?.retry_after>0)return [t('보호 대기'),'wait',false];
 return [t('정상'),'ok',false];
}
function selectedAccount(){
 const account=snapshot?.accounts.find(a=>String(a.slot)===$('accountSlot').value);
 $('selectedAccountEmail').textContent=account?account.email+' · '+account.region.toUpperCase():'';
}
function pair(parent,label,value){const item=el('div');item.append(el('dt',t(label)),el('dd',value));parent.append(item);}
function detail(a){
 const box=el('div',undefined,'operator-account-detail'), list=el('dl');
 const b=snapshot.scheduler?.accounts?.[String(a.slot)];
 pair(list,'이메일',a.email);pair(list,'인증 지역',a.region.toUpperCase());
 pair(list,'오늘 성공 / 실패',number(a.usage?.today?.successes)+' / '+number(a.usage?.today?.failures));
 pair(list,'누적 성공 / 실패',number(a.usage?.total?.successes)+' / '+number(a.usage?.total?.failures));
 pair(list,'마지막 조회',date(a.usage?.last_attempt_at));
 pair(list,'최근 실패',a.usage?.last_failure_at?date(a.usage.last_failure_at)+' · '+t('코드 {n}',{n:a.usage.last_error_code??'—'}):t('없음'));
 pair(list,'진행 중·결과 미확인',number(a.usage?.unfinished));
 if(b){pair(list,'최근 10분 / 6시간',number(b.short_attempts)+' / '+number(b.long_attempts));pair(list,'보호 대기',t('{n}초',{n:Math.max(a.cooldown_seconds||0,b.retry_after||0)}));pair(list,'조회 여유 회복 간격',t('{n}초',{n:b.refill_seconds}));}
 if(a.unavailable_reason)pair(list,'로그인 확인',a.unavailable_reason);
 box.append(list);
 if(snapshot.controls&&a.revision){
  const button=el('button',t('계정 삭제'),'btn outline operator-delete');
  button.type='button';
  button.onclick=()=>document.dispatchEvent(new CustomEvent('paipu-delete-account',{detail:a}));
  box.append(button);
 }
 return box;
}
function renderAccounts(){
 const table=el('table',undefined,'operator-accounts'), head=table.createTHead().insertRow();
 for(const [i,label] of ['계정','상태','오늘','누적','최근 조회'].entries()){const th=el('th',t(label),i===4?'operator-last':'');th.scope='col';head.append(th);}
 const body=table.createTBody();
 const rows=snapshot.accounts.filter(a=>$('accountFilter').value!=='attention'||state(a)[2]);
 for(const a of rows){
  const row=body.insertRow(), [label,kind]=state(a), cell=el('th');cell.scope='row';
  const button=el('button',String(a.slot),'operator-account-button');button.type='button';
  button.setAttribute('aria-label',t('계정 {n} 상세',{n:a.slot}));button.setAttribute('aria-expanded',String(expanded===a.slot));
  button.setAttribute('aria-controls','account-detail-'+a.slot);
  button.onclick=()=>{expanded=expanded===a.slot?null:a.slot;renderAccounts();$('account-toggle-'+a.slot)?.focus();};button.id='account-toggle-'+a.slot;
  cell.append(button);row.append(cell);row.insertCell().append(badge(label,kind));
  row.insertCell().textContent=number(a.usage?.today?.attempts);row.insertCell().textContent=number(a.usage?.total?.attempts);
  const last=row.insertCell();last.className='operator-last';last.textContent=date(a.usage?.last_attempt_at);
  const more=body.insertRow();more.id='account-detail-'+a.slot;more.hidden=expanded!==a.slot;more.className='operator-detail-row';
  if(expanded===a.slot){const d=more.insertCell();d.colSpan=5;d.append(detail(a));}
 }
 $('usageCards').replaceChildren(table);$('accountFilterEmpty').hidden=rows.length!==0;
 $('accountFilterEmpty').textContent=t(snapshot.accounts.length?'확인이 필요한 계정이 없습니다.':'등록된 조회 계정이 없습니다.');
}
function sumDays(list){
 const sources={};
 let visitors=0,attempts=0,successes=0;
 for(const d of list||[]){
  visitors+=d.visitors||0;
  attempts+=d.attempts||0;
  successes+=d.successes||0;
  for(const [name,counts] of Object.entries(d.sources||{})){
   const entry=sources[name]||(sources[name]={attempts:0,successes:0});
   entry.attempts+=counts.attempts||0;
   entry.successes+=counts.successes||0;
  }
 }
 return {days:(list||[]).length,visitors,attempts,successes,sources};
}
function allTotals(data){
 return data?.totals||sumDays(data?.history);
}
function renderUsageSummary(days){
 if(!usageSnapshot){
  for(const id of ['usageTodayVisitors','usagePeriodVisitors','usageAllVisitors','usageAllSuccesses'])$(id).textContent='—';
  for(const id of ['usageTodayReplays','usagePeriodReplays','usageAllVisitorsSince','usageAllReplaysDetail'])$(id).textContent='';
  return;
 }
 const history=usageSnapshot.history||[];
 const latest=history[history.length-1]||null;
 const todayVisitors=usageSnapshot.visitors??latest?.visitors??0;
 const todayAttempts=latest?latest.attempts:Object.values(usageSnapshot.sources||{}).reduce((s,r)=>s+(r.attempts||0),0);
 const todaySuccesses=latest?latest.successes:Object.values(usageSnapshot.sources||{}).reduce((s,r)=>s+(r.successes||0),0);
 const period=sumDays(days);
 const total=allTotals(usageSnapshot);
 $('usageTodayVisitors').textContent=number(todayVisitors);
 $('usageTodayReplays').textContent=t('패보 입력 {a} · 성공 {s}',{a:number(todayAttempts),s:number(todaySuccesses)});
 $('usagePeriodVisitors').textContent=number(period.visitors);
 $('usagePeriodReplays').textContent=days.length
  ?t('{n}일 합산 · 입력 {a} · 성공 {s}',{n:number(days.length),a:number(period.attempts),s:number(period.successes)})
  :t('선택한 기간의 기록이 없습니다.');
 $('usageAllVisitors').textContent=number(total.visitors);
 $('usageAllVisitorsSince').textContent=usageSnapshot.first_day
  ?t('{day}부터 {n}일 합산',{day:usageSnapshot.first_day,n:number(total.days||history.length)})
  :t('기록 없음');
 $('usageAllSuccesses').textContent=number(total.successes);
 $('usageAllReplaysDetail').textContent=t('입력 {a} · 작혼(리코셰) {r}',{a:number(total.attempts),r:number(total.sources?.majsoul?.successes||0)});
}
function renderUsageDay(day,isAggregate=false){
 $('operatorUsageVisitorsLabel').textContent=t(isAggregate?'일별 순 방문 합산':'순 방문 브라우저');
 $('operatorUsageVisitors').textContent=day?number(day.visitors):'';
 let attempts=0,successes=0;
 for(const row of $('operatorUsage').querySelectorAll('[data-usage-source]')){
  const counts=day?.sources?.[row.dataset.usageSource];
  attempts+=counts?.attempts||0;
  successes+=counts?.successes||0;
  row.cells[1].textContent=day?number(counts?.attempts):'';
  row.cells[2].textContent=day?number(counts?.successes):'';
 }
 $('usageSourceTotalAttempts').textContent=day?number(day.attempts??attempts):'';
 $('usageSourceTotalSuccesses').textContent=day?number(day.successes??successes):'';
}
function renderTrend(){
 const days=(usageSnapshot?.history||[]).slice(-Number($('usagePeriod').value||30));
 renderUsageSummary(days);
 const picker=$('usageDaySelect');
 picker.replaceChildren();
 picker.disabled=!days.length;
 picker.onchange=null;
 if(!days.length){
  $('usageChart').replaceChildren();
  $('usageDailyTable').replaceChildren();
  $('usageTrendNote').textContent=usageSnapshot?t('선택한 기간의 기록이 없습니다.'):'';
  renderUsageDay(null);
  return;
 }
 const period=sumDays(days);
 const total=allTotals(usageSnapshot);
 const max=Math.max(1,...days.flatMap(d=>trendSeries.map(([metric])=>d[metric])));
 const top=Math.ceil(max/4)*4, w=720,h=222,left=55,right=690,base=174,plot=148;
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('role','img');svg.setAttribute('aria-label',t('일별 방문·패보 추이'));
 function shape(tag,attrs,text){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;svg.append(node);return node;}
 const x=i=>left+(right-left)*(days.length<=1?.5:i/(days.length-1)), y=v=>base-plot*v/top;
 for(const v of [0,top/2,top]){shape('line',{x1:left,y1:y(v),x2:right,y2:y(v),class:'chart-grid'});shape('text',{x:left-9,y:y(v)+4,'text-anchor':'end',class:'chart-label'},number(v));}
 const cursor=shape('line',{y1:y(top),y2:base,class:'chart-cursor'});
 const ticks=Math.min(days.length,5);
 for(let tick=0;tick<ticks;tick++){
  const i=ticks===1?0:Math.round(tick*(days.length-1)/(ticks-1));
  shape('text',{x:x(i),y:201,'text-anchor':'middle',class:'chart-label'},shortDay(days[i].day));
 }
 for(const [metric,cls,label] of trendSeries){
  const points=days.map((d,i)=>[x(i),y(d[metric])]);
  if(points.length>1)shape('polyline',{points:points.map(p=>p.join(',')).join(' '),class:'chart-series '+cls});
  days.forEach((d,i)=>{
   if(days.length>30&&i!==days.length-1)return;
   const dot=shape('circle',{cx:x(i),cy:y(d[metric]),r:3.5,class:'chart-dot '+cls});
   const title=document.createElementNS(ns,'title');title.textContent=d.day+' · '+t(label)+' '+number(d[metric]);dot.append(title);
  });
 }
 const markers=trendSeries.map(([,cls])=>shape('circle',{r:5,class:'chart-marker '+cls}));
 function setCursorVisible(visible){
  const state=visible?'visible':'hidden';
  cursor.setAttribute('visibility',state);
  for(const marker of markers)marker.setAttribute('visibility',state);
 }
 function selectAggregate(key,entry){
  selectedUsageDay=key;
  picker.value=key;
  setCursorVisible(false);
  renderUsageDay(entry,true);
 }
 function selectDay(index){
  if(index<0||index>=days.length)return;
  const day=days[index], px=String(x(index));
  selectedUsageDay=day.day;
  picker.value=day.day;
  setCursorVisible(true);
  cursor.setAttribute('x1',px);cursor.setAttribute('x2',px);
  trendSeries.forEach(([metric],i)=>{
   markers[i].setAttribute('cx',px);markers[i].setAttribute('cy',String(y(day[metric])));
  });
  renderUsageDay(day,false);
 }
 for(const [value,label] of [['all','전체 누적 합산'],['period','선택 기간 합산']]){
  const option=el('option',t(label));
  option.value=value;
  picker.append(option);
 }
 for(const day of days){
  const option=el('option',day.day);
  option.value=day.day;
  picker.append(option);
 }
 picker.onchange=()=>{
  if(picker.value==='all')selectAggregate('all',total);
  else if(picker.value==='period')selectAggregate('period',period);
  else selectDay(days.findIndex(day=>day.day===picker.value));
 };
 svg.onclick=event=>{
  const bounds=svg.getBoundingClientRect();
  if(!bounds.width)return;
  const px=(event.clientX-bounds.left)*w/bounds.width;
  const index=Math.round((px-left)*(days.length-1)/(right-left));
  selectDay(Math.max(0,Math.min(days.length-1,index)));
 };
 if(selectedUsageDay==='all')selectAggregate('all',total);
 else if(selectedUsageDay==='period')selectAggregate('period',period);
 else{
  const previous=days.findIndex(day=>day.day===selectedUsageDay);
  selectDay(previous>=0?previous:days.length-1);
 }
 $('usageChart').replaceChildren(svg);
 $('usageTrendNote').textContent=t('그래프에서 날짜를 누르면 출처별 건수가 표시됩니다.')+' '+
  t('일별 기록: {day}부터 · 이전 기록 없음',{day:usageSnapshot.first_day});
 const table=el('table',undefined,'operator-daily'), header=table.createTHead().insertRow();
 for(const label of ['날짜',...trendSeries.map(([, ,label])=>label)]){const th=el('th',t(label));th.scope='col';header.append(th);}
 const body=table.createTBody();
 for(let i=days.length-1;i>=0;i--){
  const d=days[i], row=body.insertRow(),th=el('th');th.scope='row';row.append(th);
  const button=el('button',d.day,'usage-day-button');button.type='button';
  button.onclick=()=>selectDay(i);th.append(button);
  for(const [metric] of trendSeries)row.insertCell().textContent=number(d[metric]);
 }
 $('usageDailyTable').replaceChildren(table);
}
function renderUsage(data){usageSnapshot=data;if(!data)selectedUsageDay=null;renderTrend();}
function render(data){
 snapshot=data;
 const controls=data.controls;
 $('operatorModeControls').hidden=!controls;
 $('operatorAddAccount').hidden=!controls;
 if(controls){
  const paused=controls.maintenance===true;
  $('operatorModeBadge').textContent=t(paused?'점검 모드':'운영 모드');
  $('operatorModeBadge').className='operator-badge '+(paused?'warn':'ok');
  $('operatorModeBtn').textContent=t(paused?'운영 모드로 전환':'점검 모드로 전환');
  $('operatorModeNote').textContent=t(paused?'방문자에게 점검 안내를 표시하고 패보 조회를 받지 않습니다.':'패보 조회를 받고 있습니다. 작혼 연결 상태는 계정 현황에서 확인할 수 있습니다.');
  $('operatorAccountCount').textContent=t('{n} / {capacity}개 등록',{n:data.accounts.length,capacity:controls.capacity});
  $('operatorAddBtn').disabled=data.accounts.length>=controls.capacity;
 }
 const list=$('sdkIncidentList');list.replaceChildren();
 for(const event of [...(data.sdk_failures||[])].sort((a,b)=>b.at-a.at)){
  const detail=I.sdkDetail(event);
  if(detail)list.append(el('li',date(event.at)+'  #'+event.slot+'  '+detail));
 }
 $('sdkIncidentPanel').hidden=!list.children.length;
 const summary=data.usage_summary;
 const total=summary?{today:summary.today.attempts,total:summary.total.attempts,success:summary.today.successes,
                       failure:summary.today.failures,last:summary.last_attempt_at}
      :data.accounts.reduce((s,a)=>({today:s.today+(a.usage?.today?.attempts||0),total:s.total+(a.usage?.total?.attempts||0),success:s.success+(a.usage?.today?.successes||0),failure:s.failure+(a.usage?.today?.failures||0),last:Math.max(s.last,a.usage?.last_attempt_at||0)}),{today:0,total:0,success:0,failure:0,last:0});
 $('usageTodayTotal').textContent=number(total.today);$('usageAllTotal').textContent=number(total.total);
 $('usageTodayOutcomes').textContent=t('성공 {s} · 실패 {f}',{s:number(total.success),f:number(total.failure)});
 const ready=data.accounts.filter(a=>a.authenticated&&!a.unavailable_reason&&!(a.cooldown_seconds>0)&&!(data.scheduler?.accounts?.[String(a.slot)]?.retry_after>0)).length;
 $('usageReadyTotal').textContent=ready+' / '+data.accounts.length;
 $('usageRestTotal').textContent=t('540 휴식 {n}개',{n:data.accounts.filter(a=>a.rate_limit_seconds>0).length});
 $('usageLastAttempt').textContent=date(total.last);
 const flow=$('operatorFlow');flow.replaceChildren();
 if(data.protection?.paused)flow.append(badge(t('신규 조회 중단 · {n}분',{n:Math.ceil(data.protection.retry_after/60)}),'warn'));
 flow.append(badge(t('처리 {slot}',{slot:data.active_slot?'#'+data.active_slot:'—'})),badge(t('다음 {slot}',{slot:data.next_slot?'#'+data.next_slot:'—'})));
 const interval=Math.max(data.scheduler?.interval_seconds||0,data.protection?.operator_limits?.interval_seconds||0);
 if(interval)flow.append(badge(t('조회 간격 {n}초',{n:interval})));
 $('usageInfo').textContent=(data.usage_started_at?t('집계 시작: {time} · 한국시간 기준',{time:date(data.usage_started_at)}):t('첫 조회부터 집계됩니다.'))+' '+t('캐시 재사용·대기열 확인·이메일 인증은 제외됩니다. 성공·실패는 처리 완료일 기준입니다.')+(data.usage_persistent?'':' '+t('메모리 통계: 서버 재시작 시 초기화됩니다.'));
 $('accountUsage').hidden=false;renderAccounts();selectedAccount();
}
$('usagePeriod').onchange=renderTrend;
document.addEventListener('paipu-language-change',renderTrend);
$('accountFilter').onchange=()=>{if(snapshot)renderAccounts();};
function clear(){snapshot=null;expanded=null;renderUsage(null);$('accountUsage').hidden=true;$('usageCards').replaceChildren();$('selectedAccountEmail').textContent='';$('sdkIncidentList').replaceChildren();$('sdkIncidentPanel').hidden=true;}
globalThis.PaipuOperatorDashboard={render,renderUsage,selectedAccount,clear};
})();
