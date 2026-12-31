// All analysis stays in this session. Only department-scoped aggregates enter the browser.
window.BikiBrief=(root,scope,compact=false,onDaily)=>{
 const names={revenue:'Zomeal revenue',collections:'Gateway collections',delivered:'Delivered meals',wins:'Verified CRM wins',tickets:'New support tickets',ads:'Approved ad spend',completed:'Completed tasks',fees:'Platform fees',commission:'Meal commission',meal_value:'Meal value',failed:'Failed payments',paid:'Partner payouts paid',calls:'Logged calls',followups:'Follow-ups',new_leads:'CRM leads',attributed:'Campaign leads',clicks:'Ad clicks',resolved:'Tickets resolved',resolution_minutes:'Average resolution (min)',paused:'Paused meals',cancelled:'Cancelled meals',safety:'Food safety cases',attendance:'Staff check-ins',kitchens:'Kitchen registrations'};
 const money=new Set(['revenue','collections','ads','fees','commission','meal_value','paid']);
 const issues={
  food:['Open food safety cases','Review the affected meals immediately with Quality & safety.'],
  urgent:['Open critical tickets','Check ownership and send the requester an update.'],
  late_cases:['Overdue tickets','Review waiting cases and reassign stalled tickets.'],
  payouts:['Payouts open over 24h','Check verification and bank status before any retry.'],
  cash:['Cash receipts pending over 24h','Match receipts with the customer and deposit record.'],
  unassigned:['Meals awaiting a kitchen rider today','Confirm coverage with the kitchen owner.'],
  budget:['Campaigns over budget','Compare approved expenses with campaign caps.'],
  callbacks:['Overdue callbacks','Open the CRM due queue and review owners.'],
  payroll:['Salary submissions','Finance should check the payroll register.'],
  leave:['Pending leave requests','Review shifts before approving leave.'],
  onboarding:['Pending kitchens','Check documents and service areas.']
 };
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const fmt=(k,n)=>n==null?'—':money.has(k)?(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'}):n.toLocaleString('en-IN');
 const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2};
 const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
 const compare=(k,n,b)=>n==null||b==null?'No comparison':n===b?'Unchanged':b<=0?'From '+fmt(k,b):((n-b)>0?'+':'')+((n-b)*100/b).toFixed(1)+'%';
 const actions={delivered:'Check paused meals, cancellations and delays with kitchen owners.',revenue:'Compare delivery volume, reversals and platform fees.',collections:'Check payment failures and gateway reconciliation.',wins:'Check qualified leads and conversion reviews.',tickets:'Inspect issue categories and ticket ownership.',ads:'Check campaign spend against attributed leads.',attendance:'Check shift plans and holidays before following up.'};
 const row=(values,cell='td')=>'<tr>'+values.map(v=>'<'+cell+'>'+esc(v)+'</'+cell+'>').join('')+'</tr>';
 // Local nearest-neighbour regression using the preceding three days and weekly lag.
 // Test on seven held-out days with only earlier records available to each prediction.
 function estimate(m){
  const a=m.a;
  if(a.some(x=>x==null||x<0)||a.filter(x=>x>0).length<21)return null;
  function predict(end){
   const candidates=[];
   for(let i=7;i<end;i++){
    const distance=[1,2,3,7].reduce((sum,k)=>sum+Math.abs(a[end-k]-a[i-k]),0);
    candidates.push({distance,value:a[i]});
   }
   return candidates.sort((x,y)=>x.distance-y.distance).slice(0,4).reduce((s,x)=>s+x.value,0)/4;
  }
  let error=0,naive=0,volume=0;
  for(let i=22;i<=28;i++){
   error+=Math.abs(predict(i)-a[i]);naive+=Math.abs(a[i-7]-a[i]);volume+=a[i];
  }
  if(!volume||error>naive||error>volume*0.3)return null;
  return [m.label,fmt(m.k,Math.round(predict(29))),fmt(m.k,Math.round(error/7))];
 }
 function analyse(d){
  const partial=d.day===d.today;
  const series=d.series.map(x=>{
   const v={...x.values};if(own(v,'commission')&&own(v,'fees'))v.revenue=v.commission+v.fees;
   return {...x,values:v};
  });
  const metrics=[],alerts=[],live=[],summary=[];
  for(const [k,label] of Object.entries(names)){
   if(!own(series.at(-1).values,k))continue;
   const a=series.map(x=>x.values[k]),n=a[28],last=a[21];
   const hist=a.slice(0,-1).filter(x=>x!=null);
   const m={k,label,n,a,last,change:partial?'Incomplete':compare(k,n,last)};
   metrics.push(m);
   if(partial||n==null||hist.length<21||hist.filter(x=>x>0).length<8)continue;
   // Prefer matching weekdays. Fall back to the 28-day distribution for sparse series.
   const peers=[0,7,14,21].map(i=>a[i]).filter(x=>x!=null);
   const sample=peers.length===4&&peers.filter(x=>x>0).length>=3?peers:hist;
   const base=median(sample),mad=median(sample.map(x=>Math.abs(x-base)));
   const gap=n-base,threshold=Math.max(money.has(k)?10000:3,Math.abs(base)*0.3,4.4478*mad);
   if(Math.abs(gap)<threshold)continue;
   const bad=['failed','tickets','resolution_minutes','cancelled','paused','safety','ads'].includes(k)?gap>0:gap<0;
   alerts.push({risk:bad,msg:label+': '+fmt(k,n)+' vs '+fmt(k,base)+' median ('+(sample===peers?'4 matching weekdays':'prior 28 days')+').',action:bad?(actions[k]||'Check source records and unusual events before acting.'):'Check whether this improvement persists.'});
  }
  for(const [k,[name,action]] of Object.entries(issues)){
   if(d.live[k]>0)live.push({msg:name+': '+d.live[k],action});
  }
  for(const t of d.teams){
   if(t.overdue||t.blocked)live.push({msg:t.name+': '+t.overdue+' overdue · '+t.blocked+' blocked',action:'Review owners and dependencies in Department work.'});
  }
  const key=metrics.filter(m=>m.n!=null).slice(0,5);
  for(const m of key)summary.push(m.label+': '+fmt(m.k,m.n)+(partial?'':' ('+m.change+' vs last week)'));
  if(!partial&&!metrics.some(m=>m.n))summary.push('No measured activity. Check data coverage before drawing conclusions.');
  return {metrics,alerts:alerts.sort((a,b)=>Number(b.risk)-Number(a.risk)),live,summary,partial,series};
 }
 const table=(head,rows)=>'<div style="overflow:auto"><table><thead>'+row(head,'th')+'</thead><tbody>'+rows.map(x=>row(x)).join('')+'</tbody></table></div>';
 const list=a=>a.map(x=>'<article class="desk-card"><strong>'+esc(x.msg)+'</strong><p>'+esc(x.action)+'</p></article>').join('');
 const $=s=>root.querySelector(s);
 function draw(d){
  const {metrics,alerts,live,summary,partial,series}=analyse(d);
  if(compact){
   onDaily?.(d);
   const first=live[0]||alerts.find(x=>x.risk);
   root.innerHTML='<p><strong>BIKI · '+esc(d.day)+'</strong> · '+esc(summary.slice(0,3).join(' · '))+'</p>'+
    (first?'<p><strong>'+esc(first.msg)+'</strong> '+esc(first.action)+'</p>':'');
   return;
  }
  const forecasts=partial?[]:metrics.filter(m=>['delivered','tickets','calls','collections','revenue','completed','attendance'].includes(m.k)).map(estimate).filter(Boolean);
  const current=Object.entries({subscriptions:'Active subscribers',active_kitchens:'Active kitchens'}).filter(([k])=>own(d.live,k)).map(([k,l])=>l+': '+d.live[k]).join(' · ');
  const stamp=new Date(d.generated).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
  const risks=alerts.filter(x=>x.risk);
  const weekly=metrics.map(m=>[m.label,fmt(m.k,m.n),fmt(m.k,m.a[27]),fmt(m.k,m.last),m.change]);
  root.innerHTML=`<h2>BIKI · ${esc(d.scope)}</h2>
   <form><label>Report date · IST<input required name="day" type="date" max="${d.today}" value="${d.day}"></label>
   <button class="primary">Refresh</button><button type="button" id="previousDay">Yesterday</button>
   <button type="button" id="downloadBrief">Save brief (.txt)</button></form>
   <article class="desk-card"><h3>${d.day} · ${partial?'Day in progress':'Daily briefing'}</h3>
    ${summary.map(s=>'<p>'+esc(s)+'</p>').join('')}
    <strong>${partial?'Trend alerts resume after the day closes.':risks.length?esc(risks[0].msg):'No unusual declines or risk spikes detected with sufficient history.'}</strong>
   </article>
   <h3>Needs attention now · ${live.length} signals</h3><p>${esc(stamp)} · Not historical. The same case can trigger several checks.</p>
   <p>${esc(current)}</p>${list(live)||'<p>No open checks in your scope.</p>'}
   <h3>Performance signals · ${d.day}</h3>
   ${list(alerts)||'<p>No qualifying changes. See the comparison table below.</p>'}
   <form id="question"><label>Ask BIKI about a metric<input name="query" placeholder="E.g. How many tasks were completed?" required maxlength="160"></label><button>Ask</button></form>
   <p role="status" id="answer"></p>
   <h3>Daily comparisons</h3>
   ${table(['Metric','Selected day','Previous day','Week earlier','Week-on-week'],weekly)}
   <label>29-day trend<select id="trend">${metrics.map((m,i)=>'<option value="'+i+'">'+esc(m.label)+'</option>').join('')}</select></label>
   <div id="plot"></div>
   ${forecasts.length?'<h3>Next-day estimates · '+new Date(Date.parse(d.day)+86400000).toISOString().slice(0,10)+'</h3>'+
   table(['Metric','Estimate','Mean absolute error · 7 days'],forecasts)+
   '<p>Planning estimates, not commitments. Local model uses four similar past days. Shown only with 21 active days, seven-day error at most 30% of volume and performance no worse than using last week.</p>':''}
   <h3>Department work</h3><p>Completed on ${d.day}; remaining columns show current queues.</p>
   ${table(['Department','Completed','Open','Blocked','Review','Overdue'],d.teams.map(t=>[t.name,t.completed,t.pending,t.blocked,t.waiting,t.overdue]))}
   <details><summary>How BIKI reads these numbers</summary>
   <p>Day boundaries use IST. Each refresh recalculates from current records. Empty counts can also indicate missing data. Revenue = captured platform fees plus net meal commission, not profit. Collections exclude test orders. Calls are staff-reported, wins manager-approved. Ad spend uses approved expense dates.</p>
   <p>For completed days BIKI compares each metric with the median of four matching weekdays, or the preceding 28 days when weekday history is sparse. It needs 21 observations and eight positive days. It flags changes of at least 30% of baseline, three scaled median absolute deviations and 3 units (₹100 for money). Changes are signals, not proof of a cause. Metric lookup runs locally.</p></details>`;
  $('form').onsubmit=e=>{e.preventDefault();refresh(e.target.elements.day.value)};
  $('#previousDay').onclick=()=>refresh();
  $('#trend').onchange=()=>{
   const m=metrics[Number($('#trend').value)],max=Math.max(1,...m.a.map(x=>Math.abs(x||0)));
   $('#plot').innerHTML='<div style="display:flex;align-items:end;gap:3px;height:100px">'+m.a.map((x,i)=>'<span title="'+esc(series[i].day+' · '+fmt(m.k,x))+'" style="flex:1;background:'+(x<0?'#ae3d29':i===28?'#006545':'#6ab597')+';height:'+(x==null?0:Math.max(1,Math.abs(x)*100/max))+'%"></span>').join('')+'</div><p>'+series[0].day+' → '+d.day+' · '+esc(m.label)+' · Red bars indicate negative values.</p><details><summary>Daily values</summary>'+table(['Day',m.label],series.map((s,i)=>[s.day,fmt(m.k,m.a[i])]))+'</details>';
  };
  $('#trend').onchange();
  $('#question').onsubmit=e=>{
   e.preventDefault();
   const q=e.target.elements.query.value.toLowerCase();
   const tokens=q.match(/[a-z]{3,}/g)||[];
   const matches=metrics.filter(m=>tokens.some(w=>(m.label+' '+m.k).toLowerCase().split(/[^a-z]+/).includes(w)));
   const results=matches.map(m=>m.label+': '+fmt(m.k,m.n)+' · '+m.change+' vs last week');
   if(/alert|risk|overdue|urgent/.test(q))results.push(...[...live,...risks].map(x=>x.msg));
   if(/revenue/.test(q)&&metrics.some(m=>m.k==='revenue')){
    for(const m of metrics.filter(x=>['commission','fees'].includes(x.k)))results.push(m.label+': '+fmt(m.k,m.n)+' vs '+fmt(m.k,m.last)+' last week');
   }
   $('#answer').textContent=results.join(' • ')||'Try a metric name from the table, or ask for alerts. Only your authorized summary is searchable.';
  };
  $('#downloadBrief').onclick=()=>{
   const text=['Zomeal · BIKI · '+d.scope+' · '+d.day+(partial?' (partial)':''),...summary,'','Current checks · '+stamp,current,...live.map(x=>x.msg+' — '+x.action),'','Performance signals',...alerts.map(x=>x.msg+' — '+x.action),'','Metric | Day | Previous | Week earlier | Change',...weekly.map(r=>r.join(' | ')),'','Department | Completed | Open now | Blocked | Review | Overdue',...d.teams.map(t=>[t.name,t.completed,t.pending,t.blocked,t.waiting,t.overdue].join(' | '))].join('\n');
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   link.download='Zomeal-BIKI-'+d.day+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
 }
 let version=0;
 async function refresh(day){
  const token=++version;
  root.textContent='Preparing daily intelligence…';
  try{
   const d=await window.ZomealAPI.businessDashboard.workspace('biki_brief',{op:'daily',args:{scope,day}});
   if(version===token&&root.isConnected)draw(d);
  }catch(e){if(version===token)root.textContent=compact?'Daily summary unavailable. Open BIKI to retry.':'Brief unavailable: '+e.message;}
 }
 return refresh();
};
