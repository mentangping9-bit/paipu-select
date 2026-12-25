// Exercise the real renderer with a minimal inert DOM; no network or credentials.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={};
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.attributes={};this.style={};this.textContent='';this.value='';this.hidden=false;}
 set id(v){this._id=v;nodes[v]=this;} get id(){return this._id;}
 append(...items){this.children.push(...items);} replaceChildren(...items){this.children=items;}
 setAttribute(k,v){this.attributes[k]=v;} focus(){this.focused=true;}
 addEventListener(){}
 createTHead(){const n=new Element('thead');this.append(n);return n;} createTBody(){const n=new Element('tbody');this.append(n);return n;}
 insertRow(){const n=new Element('tr');this.append(n);return n;} insertCell(){const n=new Element('td');this.append(n);return n;}
}
const html=fs.readFileSync('public/index.html','utf8');
for(const m of html.matchAll(/id="([^"]+)"/g)){assert.ok(!nodes[m[1]],'Duplicate HTML ID '+m[1]);const n=new Element();n.id=m[1];}
const sourceRows=[...html.matchAll(/data-usage-source="([^"]+)"/g)].map(([,source])=>({
 dataset:{usageSource:source},cells:[new Element(),new Element(),new Element(),new Element(),new Element()],
}));
nodes.operatorUsage.querySelectorAll=()=>sourceRows;
const source=(name)=>sourceRows.find(r=>r.dataset.usageSource===name).cells.slice(1,3).map(n=>n.textContent);
const sourceRate=(name)=>sourceRows.find(r=>r.dataset.usageSource===name).cells[3].textContent;
nodes.usagePeriod.value='7';nodes.directPeriod.value='7';nodes.accountSlot.value='1';
const events={};
const document={documentElement:{lang:'ko'},getElementById:id=>nodes[id],createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),querySelectorAll:()=>[],createTreeWalker:()=>({nextNode:()=>false}),addEventListener:(k,v)=>events[k]=v,dispatchEvent:e=>events[e.type]?.(e)};
const c={document,navigator:{language:'ko'},NodeFilter:{SHOW_TEXT:4},Event:class{constructor(type){this.type=type;}},localStorage:{getItem:()=>null,setItem(){}},fetch(){throw Error('Dashboard must not fetch');}};
c.globalThis=c;vm.createContext(c);vm.runInContext(fs.readFileSync('public/i18n.js','utf8'),c);vm.runInContext(fs.readFileSync('public/operator-dashboard.js','utf8'),c);
const text=n=>n.textContent+n.children.map(text).join(' ');
const all=(n,tag)=>[...(n.tag===tag?[n]:[]),...n.children.flatMap(x=>all(x,tag))];
const accounts=Array.from({length:20},(_,i)=>({slot:i+1,email:`private${i}@example.com`,region:'jp',authenticated:true,cooldown_seconds:0,rate_limit_seconds:0,usage:{today:{attempts:i,successes:i,failures:0},total:{attempts:i*1000,successes:i*1000,failures:0},last_attempt_at:1792947600-i*60,last_failure_at:1792700000,last_error_code:540}}));
accounts[3].rate_limit_seconds=1000;accounts[3].cooldown_seconds=1000;
const days=Array.from({length:30},(_,i)=>({day:`2026-10-${String(i+1).padStart(2,'0')}`,known:i===29,attempts:i===29?190:null,successes:i===29?189:null,failures:i===29?1:null}));
const data={accounts,daily_usage:{started_day:'2026-10-30',days},next_slot:5,scheduler:{enabled:true,interval_seconds:60,accounts:{}},usage_persistent:true,
 replay_provider:'direct',game_connection_reuse:{opened:3,reused:12,closed:0,active:1},resolved_versions:{jp:{resource:'0.16.302'}},replay_cache_storage:'encrypted_postgres'};
const original=JSON.stringify(data),D=c.PaipuOperatorDashboard;
D.render(data);
assert.equal(nodes.usageTodayTotal.textContent,'190');assert.equal(nodes.usageAllTotal.textContent,'190,000');assert.equal(nodes.usageReadyTotal.textContent,'19 / 20');
assert.match(text(nodes.operatorRuntimeBadges),/직접 조회/);
assert.match(text(nodes.operatorRuntimeBadges),/WS 활성 1 · 재사용 12/);
assert.match(text(nodes.operatorRuntimeBadges),/JP v0\.16\.302/);
assert.equal(all(nodes.accountStateSummary,'button').length,4);
assert.equal(all(nodes.usageCards,'button').length,20);assert.ok(!text(nodes.usageCards).includes('@example.com'),'Emails must remain folded');
assert.ok(text(nodes.usageCards).includes('정상'),'Old 540 history must not mark recovered accounts as unhealthy');
assert.equal(nodes.usageChart.children.length,0,'Account lookup counters must not render the traffic chart');
const history=Array.from({length:365},(_,i)=>({day:new Date(Date.UTC(2025,11,11+i)).toISOString().slice(0,10),visitors:i===364?14:2,attempts:18,successes:11,
 sources:i===364?{miai:{attempts:18,successes:11}}:{gokujan:{attempts:18,successes:11}}}));
const totals={days:400,visitors:1000,attempts:7200,successes:4400,sources:{majsoul:{attempts:300,successes:250},miai:{attempts:18,successes:11},gokujan:{attempts:6882,successes:4139}}};
D.renderUsage({first_day:'2025-11-06',visitors:14,totals,history});
assert.equal(all(nodes.usageChart,'polyline').length,3);
assert.equal(all(nodes.usageDailyTable,'tr').length,8);
assert.match(text(nodes.usageChart),/순 방문 브라우저 14/);
assert.match(text(nodes.usageDailyTable),/2026-12-10/);
assert.equal(nodes.usageTodayVisitors.textContent,'14');
assert.equal(nodes.usagePeriodVisitors.textContent,'26');
assert.equal(nodes.usageAllVisitors.textContent,'1,000');
assert.equal(nodes.usageAllSuccesses.textContent,'4,400');
assert.match(nodes.usageAllVisitorsSince.textContent,/2025-11-06부터 400일 합산/);
assert.match(nodes.usageAllReplaysDetail.textContent,/입력 7,200 · 성공률 61.1%/);
assert.equal(nodes.usageDaySelect.value,'2026-12-10');
assert.deepEqual(source('miai'),['18','11']);
assert.equal(nodes.usageSourceTotalAttempts.textContent,'18');
assert.equal(nodes.usageSourceTotalSuccesses.textContent,'11');
assert.equal(nodes.usageSelectedLimited.textContent,'—');
const limitedDay={day:'2026-12-10',visitors:4,attempts:9,successes:5,limited:3,
 sources:{majsoul:{attempts:9,successes:5,limited:3}}};
D.renderUsage({first_day:limitedDay.day,history:[limitedDay]});
for(const pick of [limitedDay.day,'period','all']){
 nodes.usageDaySelect.value=pick;nodes.usageDaySelect.onchange();
 assert.equal(nodes.usageSelectedLimited.textContent,'3');
 assert.equal(nodes.usageSelectedFailures.textContent,'1');
 assert.equal(nodes.usageSourceTotalRate.textContent,'83.3%');
 assert.equal(sourceRate('majsoul'),'83.3%');
}
assert.match(nodes.usageAllReplaysDetail.textContent,/83.3%/);
nodes.usageDaySelect.value=limitedDay.day;nodes.usageDaySelect.onchange();
D.renderUsage({first_day:'2025-11-06',visitors:14,totals,history});
nodes.usageDaySelect.value='all';nodes.usageDaySelect.onchange();
assert.equal(nodes.operatorUsageVisitors.textContent,'1,000');
assert.equal(nodes.operatorUsageVisitorsLabel.textContent,'일별 순 방문 합산');
assert.deepEqual(source('majsoul'),['300','250']);
assert.equal(nodes.usageSourceTotalAttempts.textContent,'7,200');
assert.equal(nodes.usageSourceTotalSuccesses.textContent,'4,400');
assert.equal(sourceRate('majsoul'),'83.3%');
assert.equal(nodes.usageSourceTotalRate.textContent,'61.1%');
nodes.usageDaySelect.value='period';nodes.usageDaySelect.onchange();
assert.equal(nodes.operatorUsageVisitors.textContent,'26');
assert.deepEqual(source('gokujan'),['108','66']);
assert.deepEqual(source('miai'),['18','11']);
assert.equal(nodes.usageSourceTotalAttempts.textContent,'126');
assert.equal(nodes.usageSourceTotalSuccesses.textContent,'77');
const chart=nodes.usageChart.children[0];
chart.getBoundingClientRect=()=>({left:10,width:360});
chart.onclick({clientX:10+55/2});
assert.equal(nodes.usageDaySelect.value,'2026-12-04');
assert.deepEqual(source('miai'),['0','0']);
assert.deepEqual(source('gokujan'),['18','11']);
assert.equal(nodes.operatorUsageVisitors.textContent,'2');
assert.equal(nodes.operatorUsageVisitorsLabel.textContent,'순 방문 브라우저');
nodes.usageDaySelect.value='2026-12-10';nodes.usageDaySelect.onchange();
assert.deepEqual(source('miai'),['18','11']);
all(nodes.usageDailyTable,'button').at(-1).onclick();
assert.equal(nodes.usageDaySelect.value,'2026-12-04');
const button=nodes['account-toggle-1'];button.onclick();
assert.equal(nodes['account-toggle-1'].attributes['aria-expanded'],'true');assert.ok(text(nodes['account-detail-1']).includes('private0@example.com'));
nodes['account-toggle-2'].onclick();assert.equal(nodes['account-detail-1'].hidden,true);assert.equal(nodes['account-detail-2'].hidden,false);
nodes['account-toggle-2'].onclick();assert.ok(!text(nodes.usageCards).includes('@example.com'));
assert.equal(nodes.usageRestTotal.textContent,'대기 1 · 확인 필요 0');
all(nodes.accountStateSummary,'button')[2].onclick();assert.equal(all(nodes.usageCards,'button').length,1);assert.equal(all(nodes.usageCards,'button')[0].textContent,'4');
accounts[3].rate_limit_seconds=accounts[3].cooldown_seconds=0;D.render(data);assert.equal(nodes.accountFilterEmpty.hidden,false);
accounts[3].authenticated=false;D.render(data);
all(nodes.accountStateSummary,'button')[3].onclick();
assert.equal(all(nodes.usageCards,'button').length,1);
assert.equal(nodes.usageRestTotal.textContent,'대기 0 · 확인 필요 1');
accounts[3].authenticated=true;D.render(data);
all(nodes.accountStateSummary,'button')[0].onclick();nodes.usagePeriod.value='30';nodes.usagePeriod.onchange();assert.equal(all(nodes.usageDailyTable,'tr').length,31);assert.equal(nodes.usagePeriodVisitors.textContent,'72');
nodes.usagePeriod.value='365';nodes.usagePeriod.onchange();assert.equal(all(nodes.usageDailyTable,'tr').length,366);assert.equal(nodes.usagePeriodVisitors.textContent,'742');
for(const language of ['en','ja','ko']){c.PaipuI18n.setLanguage(language);D.render(data);assert.equal(nodes.usageTodayTotal.textContent,'190');}
// Rendering does not update counters, provider state, or the raw data.
accounts[3].rate_limit_seconds=accounts[3].cooldown_seconds=1000;assert.equal(JSON.stringify(data),original);
assert.equal(nodes.selectedAccountEmail.textContent,'private0@example.com · JP');
D.render({...data,sdk_failures:[{stage:'sdk_refresh',slot:3,at:2,reason:'http_status',upstream_status:403},{stage:'send_code',slot:3,at:3,reason:'invalid_json'}]});
assert.equal(nodes.sdkIncidentPanel.hidden,false);
assert.match(text(nodes.sdkIncidentList.children[0]),/메일 발송 \/ 응답 형식 오류/);
assert.match(text(nodes.sdkIncidentList.children[1]),/자동 로그인 \/ Yostar HTTP 403/);
for(const [language,step] of [['ja','メール送信'],['en','Send email']]){
 c.PaipuI18n.setLanguage(language);
 assert.equal(c.PaipuI18n.sdkDetail({stage:'send_code',upstream_status:403}),step+' / Yostar HTTP 403');
}
c.PaipuI18n.setLanguage('ko');D.clear();
assert.equal(nodes.usageChart.children.length,0);
assert.equal(nodes.usageAllVisitors.textContent,'—');
D.renderUsage({first_day:null,history:[]});assert.match(nodes.usageTrendNote.textContent,/기록이 없습니다/);
assert.equal(nodes.usageAllVisitors.textContent,'0');
assert.equal(nodes.usageAllVisitorsSince.textContent,'기록 없음');
assert.ok(!html.includes('ricochet.cn') && !html.includes('리코셰'),'Public HTML must not advertise Ricochet attribution');
assert.ok(html.includes('작혼 패보 직접 조회가 정상적으로 복구되었어요.'),'Restored direct lookup notice must be present');
assert.ok(html.includes('id="updateNotes"') && html.includes('천외천') && html.includes('3인마작'),'Operator update notes with 3P and Tenkaiten entries must be present');
// On a transition day, site submissions and direct service lookups are independent.
D.clear();
const site={first_day:'2026-12-17',visitors:10,history:[
 {day:'2026-12-17',visitors:10,attempts:25,successes:23,sources:{majsoul:{attempts:15,successes:14},miai:{attempts:10,successes:9}}},
]};
const dayRows=Array.from({length:12},(_,i)=>({day:'2026-12-'+String(6+i).padStart(2,'0'),known:true,attempts:i+1,successes:i,failures:1}));
const direct={...data,daily_usage:{days:dayRows},usage_summary:{
 today:{attempts:12,successes:11,failures:1},total:{attempts:450,successes:405,failures:45},
}};
D.renderUsage(site);
D.render(direct);
assert.equal(nodes.accountUsage.hidden,false);
assert.equal(nodes.operatorUsage.hidden,true);
assert.equal(nodes.directViewBtn.attributes['aria-pressed'],'true');
assert.equal(nodes.usageAllTotal.textContent,'450');
assert.equal(nodes.usageTodayTotal.textContent,'12');
assert.equal(nodes.usageTodayRate.textContent,'91.7%');
assert.equal(nodes.directDay.children.length,7);
assert.equal(nodes.directDayCounts.textContent,'시도 12 · 성공 11 · 실패 1');
assert.equal(all(nodes.directChart,'polyline').length,3);
const directPlot=nodes.directChart.children[0];
directPlot.getBoundingClientRect=()=>({left:0,width:360});
directPlot.onclick({clientX:0});
assert.equal(nodes.directDay.value,'2026-12-11');
assert.equal(nodes.directDayCounts.textContent,'시도 6 · 성공 5 · 실패 1');
nodes.directPeriod.value='30';nodes.directPeriod.onchange();
assert.equal(nodes.directDay.children.length,12);
assert.equal(nodes.directDay.value,'2026-12-11');
nodes.siteViewBtn.onclick();
assert.equal(nodes.accountUsage.hidden,true);
assert.equal(nodes.operatorUsage.hidden,false);
assert.deepEqual(source('majsoul'),['15','14']);
assert.equal(nodes.usageSourceTotalAttempts.textContent,'25');
D.render(direct);
assert.equal(nodes.operatorUsage.hidden,false,'Refreshing accounts preserves site view');
D.renderUsage(null,true);
assert.equal(nodes.operatorUsageError.hidden,false);
nodes.directViewBtn.onclick();
assert.equal(nodes.accountUsage.hidden,false);
assert.equal(nodes.usageTodayTotal.textContent,'12');
assert.equal(nodes.usageAllTotal.textContent,'450');
D.renderUsage(site);
assert.equal(nodes.operatorUsage.hidden,true);
assert.equal(nodes.sdkIncidentPanel.hidden,true);assert.equal(nodes.sdkIncidentList.children.length,0);
D.clear();
assert.equal(nodes.operatorViews.hidden,true);
assert.equal(nodes.accountUsage.hidden,true);
assert.equal(nodes.operatorUsage.hidden,true);
assert.equal(nodes.directChart.children.length,0);
D.render({accounts:[],daily_usage:{days:[]}});assert.equal(nodes.usageTodayTotal.textContent,'0');assert.equal(nodes.usageLastAttempt.textContent,'없음');
console.log('PASS: independent direct and site counts, chart selection, telemetry, filters, folded details and language switching');
