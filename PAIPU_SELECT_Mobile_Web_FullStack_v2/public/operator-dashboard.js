/* Private dashboard presentation. Data arrives only through the existing
   operator-authorized endpoint; this module never fetches or stores credentials. */
(() => {
'use strict';
const $=id=>document.getElementById(id), I=globalThis.PaipuI18n, t=(s,v)=>I.t(s,v);
const locale=()=>({ko:'ko-KR',en:'en-GB',ja:'ja-JP'}[I.language]);
const number=n=>new Intl.NumberFormat(locale()).format(n??0);
const date=n=>n?new Intl.DateTimeFormat(locale(),{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(n*1000)):t('없음');
const clockTime=n=>new Intl.DateTimeFormat(locale(),{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(n));
const shortDay=s=>s?s.slice(5).replace('-','/'):t('없음');
const rate=(successes,attempts)=>{
 if(!attempts||attempts<=0)return '—';
 const pct=Math.max(0,Math.min(100,(successes/attempts)*100));
 return (pct===0||pct===100?String(Math.round(pct)):pct.toFixed(1))+'%';
};
const limitLabel=n=>n?' · '+t('조회 제한 {n}건',{n:number(n)}):'';
const loadedRate=row=>rate(row.successes,row.attempts-(row.limited||0));
let snapshot=null, usageSnapshot=null, selectedUsageDay=null, expanded=null, refreshedAt=0;
let currentView='direct', accountFilter='all', usageFailed=false;
const directSeries=[
 ['attempts','chart-attempt','조회 시도'],
 ['successes','chart-success','성공'],
 ['failures','chart-failure','실패'],
];
const siteSeries=[
 ['visitors','chart-visit','순 방문 브라우저'],
 ['attempts','chart-attempt','입력 시도'],
 ['successes','chart-success','불러오기 성공'],
];
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function badge(text,kind=''){return el('span',text,'operator-badge '+kind);}
function state(a){
 if(!a.authenticated)return [t('인증 필요'),'warn','attention'];
 if(a.unavailable_reason)return [t('로그인 확인'),'warn','attention'];
 if(a.rate_limit_seconds>0)return [t('540 휴식'),'warn','resting'];
 if(a.cooldown_seconds>0)return [t('휴식 중'),'wait','resting'];
 if(snapshot.active_slot===a.slot)return [t('처리 중'),'active','ready'];
 const budget=snapshot.scheduler?.accounts?.[String(a.slot)];
 if(budget?.retry_after>0)return [t('보호 대기'),'wait','resting'];
 return [t('정상'),'ok','ready'];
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
 pair(list,'누적 성공 / 실패',number(a.usage?.total?.successes)+' / '+number(a.usage?.total?.failures)+' ('+loadedRate(a.usage?.total||{})+')');
 if(a.usage?.total?.limited)pair(list,'누적 조회 제한',number(a.usage.total.limited));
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
function matchesFilter(a,filter){
 return filter==='all'||state(a)[2]===filter;
}
function renderAccountChips(){
 const wrap=$('accountStateSummary');
 wrap.replaceChildren();
 const accounts=snapshot.accounts;
 const counts={ready:0,resting:0,attention:0};
 for(const account of accounts)counts[state(account)[2]]++;
 $('usageReadyTotal').textContent=counts.ready+' / '+accounts.length;
 $('usageRestTotal').textContent=t('대기 {r} · 확인 필요 {a}',{r:counts.resting,a:counts.attention});
 if(!accounts.length)return;
 const specs=[
  ['all',t('전체 계정'),accounts.length,''],
  ['ready',t('정상'),counts.ready,'ok'],
  ['resting',t('휴식·대기'),counts.resting,'wait'],
  ['attention',t('확인 필요'),counts.attention,''],
 ];
 for(const [index,[value,label,count,tone]] of specs.entries()){
  const btn=el('button',`${label} ${number(count)}`,'state-chip'+(tone?' '+tone:'')+(accountFilter===value?' active':''));
  btn.type='button';
  btn.setAttribute('aria-pressed',String(accountFilter===value));
  btn.onclick=()=>{accountFilter=value;renderAccounts();wrap.children[index].focus();};
  wrap.append(btn);
 }
}
function renderAccounts(){
 renderAccountChips();
 const table=el('table',undefined,'operator-accounts'), head=table.createTHead().insertRow();
 for(const [i,label] of ['계정','지역','상태','오늘','누적','최근 조회'].entries()){const th=el('th',t(label),i===5?'operator-last':'');th.scope='col';head.append(th);}
 const body=table.createTBody();
 const rows=snapshot.accounts.filter(a=>matchesFilter(a,accountFilter));
 for(const a of rows){
  const row=body.insertRow(), [label,kind]=state(a), cell=el('th');cell.scope='row';
  const button=el('button',String(a.slot),'operator-account-button');button.type='button';
  button.setAttribute('aria-label',t('계정 {n} 상세',{n:a.slot}));button.setAttribute('aria-expanded',String(expanded===a.slot));
  button.setAttribute('aria-controls','account-detail-'+a.slot);
  button.onclick=()=>{expanded=expanded===a.slot?null:a.slot;renderAccounts();$('account-toggle-'+a.slot)?.focus();};button.id='account-toggle-'+a.slot;
  cell.append(button);row.append(cell);
  row.insertCell().append(el('span',(a.region||'').toUpperCase(),'region-pill'));
  row.insertCell().append(badge(label,kind));
  row.insertCell().textContent=number(a.usage?.today?.attempts);
  row.insertCell().textContent=number(a.usage?.total?.attempts);
  const last=row.insertCell();last.className='operator-last';last.textContent=date(a.usage?.last_attempt_at);
  const more=body.insertRow();more.id='account-detail-'+a.slot;more.hidden=expanded!==a.slot;more.className='operator-detail-row';
  if(expanded===a.slot){const d=more.insertCell();d.colSpan=6;d.append(detail(a));}
 }
 $('usageCards').replaceChildren(table);$('accountFilterEmpty').hidden=rows.length!==0;
 $('accountFilterEmpty').textContent=t(snapshot.accounts.length?'조건에 맞는 계정이 없습니다.':'등록된 조회 계정이 없습니다.');
}
function showStats(view){
 currentView=view;
 const direct=view==='direct';
 $('operatorViews').hidden=!snapshot&&!usageSnapshot&&!usageFailed;
 $('directViewBtn').setAttribute('aria-pressed',String(direct));
 $('siteViewBtn').setAttribute('aria-pressed',String(!direct));
 $('accountUsage').hidden=!direct||!snapshot;
 $('operatorUsage').hidden=direct||(!usageSnapshot&&!usageFailed);
 $('siteViewBtn').disabled=!usageSnapshot&&!usageFailed;
 $('directViewBtn').disabled=!snapshot;
}
function sumDays(days){
 const totals={days:days.length,visitors:0,attempts:0,successes:0,sources:{}};
 for(const day of days){
  totals.visitors+=day.visitors;
  totals.attempts+=day.attempts;
  totals.successes+=day.successes;
  if(day.limited!=null)totals.limited=(totals.limited||0)+day.limited;
  for(const [name,counts] of Object.entries(day.sources||{})){
   const entry=totals.sources[name]||={attempts:0,successes:0};
   entry.attempts+=counts.attempts;
   entry.successes+=counts.successes;
   if(counts.limited!=null)entry.limited=(entry.limited||0)+counts.limited;
  }
 }
 return totals;
}
function renderUsageSummary(period,total){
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
 $('usageTodayVisitors').textContent=number(todayVisitors);
 $('usageTodayReplays').textContent=todayAttempts>0
  ?t('패보 입력 {a} · 성공 {s} ({rate})',{a:number(todayAttempts),s:number(todaySuccesses),rate:rate(todaySuccesses,todayAttempts-(latest?.limited||0))})+limitLabel(latest?.limited)
  :t('패보 입력 {a} · 성공 {s}',{a:number(todayAttempts),s:number(todaySuccesses)});
 $('usagePeriodVisitors').textContent=number(period.visitors);
 $('usagePeriodReplays').textContent=period.days
  ?t('{n}일 합산 · 입력 {a} · 성공 {s}',{n:number(period.days),a:number(period.attempts),s:number(period.successes)})+limitLabel(period.limited)
  :t('선택한 기간의 기록이 없습니다.');
 $('usageAllVisitors').textContent=number(total.visitors);
 const visitorSince=usageSnapshot.first_day;
 const visitorDays=total.days??history.length;
 $('usageAllVisitorsSince').textContent=visitorSince
  ?t('{day}부터 {n}일 합산',{day:visitorSince,n:number(visitorDays)})
  :t('기록 없음');
 $('usageAllSuccesses').textContent=number(total.successes);
 $('usageAllReplaysDetail').textContent=t('입력 {a} · 성공률 {rate}',{a:number(total.attempts),rate:loadedRate(total)})+limitLabel(total.limited);
}
function renderShareCell(cell,count,total){
 if(!cell)return;
 if(!total||total<=0){cell.textContent='—';return;}
 const pct=Math.round((count/total)*100);
 const wrap=el('span',undefined,'usage-share-wrap');
 const bar=el('span',undefined,'usage-share-bar');
 const fill=el('span',undefined,'usage-share-fill');
 if(fill.style)fill.style.width=pct+'%';
 bar.append(fill);
 wrap.append(bar,el('span',pct+'%'));
 cell.replaceChildren(wrap);
}
function renderUsageDay(day,isAggregate=false){
 $('operatorUsageVisitorsLabel').textContent=t(isAggregate?'일별 순 방문 합산':'순 방문 브라우저');
 $('operatorUsageVisitors').textContent=day?number(day.visitors):'';
 let attempts=0,successes=0;
 const rows=[...$('operatorUsage').querySelectorAll('[data-usage-source]')];
 for(const row of rows){
  const counts=day?.sources?.[row.dataset.usageSource];
  attempts+=counts?.attempts||0;
  successes+=counts?.successes||0;
 }
 const totalAttempts=day?(day.attempts??attempts):0;
 const totalSuccesses=day?(day.successes??successes):0;
 const resolved=totalAttempts-(day?.limited||0);
 $('usageSelectedFailures').textContent=day?number(resolved-totalSuccesses):'';
 $('usageSelectedLimited').textContent=day?.limited==null?'—':number(day.limited);
 for(const row of rows){
  const counts=day?.sources?.[row.dataset.usageSource];
  const a=counts?.attempts||0, s=counts?.successes||0;
  row.cells[1].textContent=day?number(a):'';
  row.cells[2].textContent=day?number(s):'';
  if(row.cells[3])row.cells[3].textContent=day?rate(s,a-(counts?.limited||0)):'';
  if(row.cells[4]){
   if(day)renderShareCell(row.cells[4],a,totalAttempts);
   else row.cells[4].textContent='';
  }
 }
 $('usageSourceTotalAttempts').textContent=day?number(totalAttempts):'';
 $('usageSourceTotalSuccesses').textContent=day?number(totalSuccesses):'';
 if($('usageSourceTotalRate'))$('usageSourceTotalRate').textContent=day?rate(totalSuccesses,resolved):'';
 if($('usageSourceTotalShare'))$('usageSourceTotalShare').textContent=day?(totalAttempts>0?'100%':'—'):'';
 const ratePill=$('usageSelectedRatePill');
 if(ratePill&&$('usageSelectedRate')){
  ratePill.hidden=!day||totalAttempts<=0;
  $('usageSelectedRate').textContent=rate(totalSuccesses,resolved);
 }
}

// Both charts use the same interaction, but their rows come from independent counters.
function drawTrend(host,days,series,title,onPick){
 const max=Math.max(1,...days.flatMap(day=>series.map(([metric])=>day[metric])));
 const top=Math.ceil(max/4)*4, w=globalThis.innerWidth<=650?380:720,h=210,left=44,right=w-24,base=172,plot=150;
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('role','img');svg.setAttribute('aria-label',t(title));
 function shape(tag,attrs,text){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;svg.append(node);return node;}
 const x=i=>left+(right-left)*(days.length<=1?.5:i/(days.length-1)), y=v=>base-plot*v/top;
 for(const v of [0,top/2,top]){shape('line',{x1:left,y1:y(v),x2:right,y2:y(v),class:'chart-grid'});shape('text',{x:left-9,y:y(v)+4,'text-anchor':'end',class:'chart-label'},number(v));}
 const cursor=shape('line',{y1:y(top),y2:base,class:'chart-cursor'});
 const ticks=Math.min(days.length,days.length===7?(w===380?4:7):5);
 for(let tick=0;tick<ticks;tick++){
  const i=ticks===1?0:Math.round(tick*(days.length-1)/(ticks-1));
  shape('text',{x:x(i),y:201,'text-anchor':'middle',class:'chart-label'},shortDay(days[i].day));
 }
 for(const [metric,cls,label] of series){
  const points=days.map((day,i)=>[x(i),y(day[metric])]);
  if(points.length>1)shape('polyline',{points:points.map(p=>p.join(',')).join(' '),class:'chart-series '+cls});
  days.forEach((day,i)=>{
   if(days.length>30&&i!==days.length-1)return;
   const dot=shape('circle',{cx:x(i),cy:y(day[metric]),r:3.5,class:'chart-dot '+cls});
   const caption=document.createElementNS(ns,'title');
   caption.textContent=day.day+' · '+t(label)+' '+number(day[metric]);
   dot.append(caption);
  });
 }
 const markers=series.map(([,cls])=>shape('circle',{r:5,class:'chart-marker '+cls}));
 svg.onclick=event=>{
  const bounds=svg.getBoundingClientRect();
  if(!bounds.width)return;
  const px=(event.clientX-bounds.left)*w/bounds.width;
  const index=Math.round((px-left)*(days.length-1)/(right-left));
  onPick(Math.max(0,Math.min(days.length-1,index)));
 };
 host.replaceChildren(svg);
 return function mark(index){
  const day=days[index];
  const visibility=day?'visible':'hidden';
  cursor.setAttribute('visibility',visibility);
  for(const dot of markers)dot.setAttribute('visibility',visibility);
  if(!day)return;
  cursor.setAttribute('x1',x(index));
  cursor.setAttribute('x2',x(index));
  series.forEach(([metric],i)=>{
   markers[i].setAttribute('cx',x(index));
   markers[i].setAttribute('cy',y(day[metric]));
  });
 };
}

function addChoice(picker,value,label){
 const option=el('option',label);
 option.value=value;
 picker.append(option);
}
function renderDirectTrend(){
 const picker=$('directDay'), host=$('directChart'), output=$('directDayCounts');
 const previous=picker.value;
 const period=Number($('directPeriod').value||7);
 const days=(snapshot?.daily_usage?.days||[]).slice(-period).filter(day=>day.known);
 picker.replaceChildren();
 picker.disabled=!days.length;
 picker.onchange=null;
 if(!days.length){
  host.replaceChildren();
  output.textContent=snapshot?t('선택한 기간의 기록이 없습니다.'):'';
  return;
 }
 const mark=drawTrend(host,days,directSeries,'일별 직접 조회',selectDay);
 function selectDay(index){
  const day=days[index];
  picker.value=day.day;
  mark(index);
  output.textContent=t('시도 {a} · 성공 {s} · 실패 {f}',{
   a:number(day.attempts),s:number(day.successes),f:number(day.failures),
  })+limitLabel(day.limited);
 }
 for(const day of days)addChoice(picker,day.day,day.day);
 picker.onchange=()=>selectDay(picker.selectedIndex);
 const previousIndex=days.findIndex(day=>day.day===previous);
 selectDay(previousIndex<0?days.length-1:previousIndex);
}

function renderTrend(){
 const history=usageSnapshot?.history||[];
 const days=history.slice(-Number($('usagePeriod').value||30));
 const period=sumDays(days);
 const total=usageSnapshot?.totals||sumDays(history);
 renderUsageSummary(period,total);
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
 const mark=drawTrend($('usageChart'),days,siteSeries,'일별 방문·패보 추이',selectDay);
 function selectDay(index){
  const day=days[index];
  selectedUsageDay=picker.value=day.day;
  mark(index);
  renderUsageDay(day);
 }
 function selectEntry(key){
  if(key==='all'||key==='period'){
   selectedUsageDay=picker.value=key;
   mark(-1);
   renderUsageDay(key==='all'?total:period,true);
   return;
  }
  const index=days.findIndex(day=>day.day===key);
  selectDay(index<0?days.length-1:index);
 }
 addChoice(picker,'all',t('전체 누적 합산'));
 addChoice(picker,'period',t('선택 기간 합산'));
 for(const day of days)addChoice(picker,day.day,day.day);
 picker.onchange=()=>selectEntry(picker.value);
 selectEntry(selectedUsageDay);
 $('usageTrendNote').textContent=t('그래프에서 날짜를 누르면 출처별 건수가 표시됩니다.');
 const table=el('table',undefined,'operator-daily'), header=table.createTHead().insertRow();
 for(const label of ['날짜','순 방문 브라우저','입력 시도','불러오기 성공','실패','조회 제한','성공률']){
  const th=el('th',t(label));th.scope='col';header.append(th);
 }
 const body=table.createTBody();
 for(let i=days.length-1;i>=0;i--){
  const day=days[i], row=body.insertRow(),th=el('th');th.scope='row';row.append(th);
  const button=el('button',day.day,'usage-day-button');button.type='button';
  button.onclick=()=>selectDay(i);th.append(button);
  row.insertCell().textContent=number(day.visitors);
  row.insertCell().textContent=number(day.attempts);
  row.insertCell().textContent=number(day.successes);
  row.insertCell().textContent=number(day.attempts-day.successes-(day.limited||0));
  row.insertCell().textContent=day.limited==null?'—':number(day.limited);
  row.insertCell().textContent=loadedRate(day);
 }
 $('usageDailyTable').replaceChildren(table);
}
function renderUsage(data,failed=false){
 usageSnapshot=data;
 usageFailed=failed;
 if(!data)selectedUsageDay=null;
 $('operatorUsageError').hidden=!failed;
 $('operatorUsageData').hidden=!data;
 renderTrend();
 showStats(currentView);
}
function renderRuntimeBadges(data){
 const host=$('operatorRuntimeBadges'), updated=$('operatorUpdatedAt');
 if(host){
  host.replaceChildren();
  if(data.replay_provider){
   const isDirect=data.replay_provider==='direct';
   host.append(badge(isDirect?t('직접 조회'):data.replay_provider,isDirect?'ok':'wait'));
  }
  const ws=data.game_connection_reuse;
  if(ws&&(ws.active||ws.opened||ws.reused)){
   host.append(badge(t('WS 활성 {active} · 재사용 {reused}',{active:number(ws.active),reused:number(ws.reused)}),'active'));
  }
  const versions=data.resolved_versions;
  if(versions&&typeof versions==='object'){
   for(const [region,info] of Object.entries(versions)){
    if(info?.resource)host.append(badge(`${region.toUpperCase()} v${info.resource}`));
   }
  }
  if(data.replay_cache_storage){
   host.append(badge(t(data.replay_cache_storage==='encrypted_postgres'?'DB 캐시':'메모리 캐시')));
  }
  host.hidden=!host.children.length;
 }
 if(updated){
  updated.textContent=refreshedAt?t('최근 갱신 {time} KST',{time:clockTime(refreshedAt)}):'';
  updated.hidden=!refreshedAt;
 }
}
function render(data, opts){
 snapshot=data;
 if(!opts?.keepTimestamp)refreshedAt=Date.now();
 renderRuntimeBadges(data);
 const controls=data.controls;
 $('operatorModeControls').hidden=!controls;
 $('operatorAddAccount').hidden=!controls;
 $('operatorTools').hidden=!controls;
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
                       failure:summary.today.failures,totalSuccess:summary.total.successes,last:summary.last_attempt_at}
      :data.accounts.reduce((s,a)=>({today:s.today+(a.usage?.today?.attempts||0),total:s.total+(a.usage?.total?.attempts||0),success:s.success+(a.usage?.today?.successes||0),failure:s.failure+(a.usage?.today?.failures||0),totalSuccess:s.totalSuccess+(a.usage?.total?.successes||0),last:Math.max(s.last,a.usage?.last_attempt_at||0)}),{today:0,total:0,success:0,failure:0,totalSuccess:0,last:0});
 $('usageTodayTotal').textContent=number(total.today);$('usageAllTotal').textContent=number(total.total);
 $('usageTodayRate').textContent=rate(total.success,total.success+total.failure);
 $('usageTodayOutcomes').textContent=t('성공 {s} · 실패 {f}',{s:number(total.success),f:number(total.failure)})+limitLabel(summary?.today?.limited);
 if($('usageAllRate'))$('usageAllRate').textContent=total.total>0
  ?t('성공률 {rate}',{rate:rate(total.totalSuccess,total.total-(summary?.total?.limited||0))})+limitLabel(summary?.total?.limited)
  :t('집계 시작 이후');
 $('usageLastAttempt').textContent=date(total.last);
 const flow=$('operatorFlow');flow.replaceChildren();
 if(data.protection?.paused)flow.append(badge(t('신규 조회 중단 · {n}분',{n:Math.ceil(data.protection.retry_after/60)}),'warn'));
 flow.append(badge(t('처리 {slot}',{slot:data.active_slot?'#'+data.active_slot:'—'})),badge(t('다음 {slot}',{slot:data.next_slot?'#'+data.next_slot:'—'})));
 const interval=Math.max(data.scheduler?.interval_seconds||0,data.protection?.operator_limits?.interval_seconds||0);
 if(interval)flow.append(badge(t('조회 간격 {n}초',{n:interval})));
 $('usageInfo').textContent=(data.usage_started_at?t('집계 시작: {time} · 한국시간 기준',{time:date(data.usage_started_at)}):t('첫 조회부터 집계됩니다.'))+' '+t('캐시 재사용·대기열 확인·이메일 인증은 제외됩니다. 성공·실패는 처리 완료일 기준입니다.')+(data.usage_persistent?'':' '+t('메모리 통계: 서버 재시작 시 초기화됩니다.'));
 renderDirectTrend();renderAccounts();selectedAccount();showStats(currentView);
}
$('directViewBtn').onclick=()=>showStats('direct');
$('siteViewBtn').onclick=()=>showStats('site');
$('directPeriod').onchange=renderDirectTrend;
$('usagePeriod').onchange=renderTrend;
document.addEventListener('paipu-language-change',()=>{renderTrend();if(snapshot)render(snapshot,{keepTimestamp:true});});
function clear(){
 snapshot=null;expanded=null;refreshedAt=0;
 currentView='direct';accountFilter='all';
 renderUsage(null);
 renderDirectTrend();
 $('operatorModeControls').open=false;
 $('operatorTools').open=false;
 $('operatorSettings').open=false;
 if($('operatorModeControls'))$('operatorModeControls').hidden=true;
 if($('operatorRuntimeBadges')){$('operatorRuntimeBadges').replaceChildren();$('operatorRuntimeBadges').hidden=true;}
 if($('operatorUpdatedAt')){$('operatorUpdatedAt').textContent='';$('operatorUpdatedAt').hidden=true;}
 if($('accountStateSummary'))$('accountStateSummary').replaceChildren();
 $('operatorFlow').replaceChildren();
 $('usageCards').replaceChildren();$('selectedAccountEmail').textContent='';$('sdkIncidentList').replaceChildren();$('sdkIncidentPanel').hidden=true;
}
globalThis.PaipuOperatorDashboard={render,renderUsage,selectedAccount,clear};
})();
