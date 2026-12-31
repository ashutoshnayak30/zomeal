// Forecast in rupees, rounding contribution to paise before calculating whole subscribers.
(()=>{
 const round=n=>Math.round(n*100)/100;
 const monthAt=(start,i)=>new Date(Date.UTC(+start.slice(0,4),+start.slice(5,7)-1+i,1)).toISOString().slice(0,7);
 function project(start,m,variant=0){
  const daily=(m.lunch*(m.both+m.lunchOnly)+m.dinner*(100-m.lunchOnly))/100;
  const days=Math.min(31,Math.max(1,m.days+2*variant));
  const fee=round(daily*days*m.fee/100);
  const earned=round(fee*m.retain/100);
  const unit=Math.round((earned-m.variable)*100);
  const additions=Math.round(m.adds*(1+variant*.25)),churn=Math.min(100,Math.max(0,m.churn-variant*2));
  let users=m.subscribers,cash=m.cash,low=cash;
  const rows=m.months.map((line,i)=>{
   if(i)users=Math.max(0,users-Math.round(users*churn/100)+additions);
   const fixed=round(line.payroll+line.ads+line.overhead);
   const target=unit>0?Math.ceil(Math.round(fixed*100)/unit):null;
   const revenue=round(earned*users),costs=round(fixed+users*m.variable);
   const profit=round(revenue-costs),burn=round(line.outflow-line.inflow-profit);
   cash=round(cash-burn);low=Math.min(low,cash);
   if(![cash,revenue,costs,profit].every(n=>Number.isSafeInteger(Math.round(n*100))))throw Error('Reduce the size of the forecast.');
   return {month:monthAt(start,i),users,target,revenue,costs,profit,burn,cash,fixed,...line};
  });
  const breach=m.cash<m.reserve?'At opening':rows.find(r=>r.cash<m.reserve)?.month;
  const depleted=m.cash<=0?'At opening':rows.find(r=>r.cash<=0)?.month;
  return {rows,unit:unit/100,fee,earned,days,additions,churn,breach,depleted,
   gap:round(Math.max(0,m.reserve-low)),annual:round(rows.reduce((s,r)=>s+r.profit,0))};
 }
 window.ZomealProjection=project;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const rs=v=>v==null?'—':v.toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
 const tbl=(heads,rows)=>'<div style="overflow:auto"><table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const fields={subscribers:'Month 1 paying subscribers',adds:'New subscribers / month',churn:'Monthly churn %',cash:'Opening unrestricted cash ₹',reserve:'Minimum reserve ₹',lunch:'Lunch ₹',dinner:'Dinner ₹',days:'Average paid days / month',both:'Both meals %',lunchOnly:'Lunch only %',fee:'Fee incl. GST %',retain:'Fee retained after tax / leakage %',variable:'Variable cost / subscriber / month ₹'};
 const budget={payroll:'Payroll',ads:'Marketing',overhead:'Overhead',inflow:'Other cash in',outflow:'Other cash out'};
 const sample=()=>({subscribers:500,adds:50,churn:5,cash:1000000,reserve:200000,lunch:65,dinner:55,days:30,both:100,lunchOnly:0,fee:14,retain:100,variable:0,
  months:Array.from({length:12},()=>({payroll:150000,ads:80000,overhead:80000,inflow:0,outflow:0}))});
 const number=(k,v,label)=>{
  const max=['both','lunchOnly','fee','retain','churn'].includes(k)?100:k==='days'?31:['lunch','dinner','variable'].includes(k)?100000:['subscribers','adds'].includes(k)?10000000:1000000000;
  return '<input aria-label="'+esc(label)+'" style="width:100%;min-width:100px" required type="number" min="'+(k==='days'?1:0)+'" max="'+max+'" step="'+(['days','subscribers','adds'].includes(k)?1:0.01)+'" name="'+k+'" value="'+esc(v)+'">';
 };
 window.PlanningDesk=(root,scope)=>{
  const $=s=>root.querySelector(s);
  const rpc=(op,args)=>window.ZomealAPI.businessDashboard.workspace('planning_workspace',{op,args:{...args,scope}});
  let d,selected,actual=[],busy=false;
  function model(){
   const f=new FormData($('#planInputs'));
   const m=Object.fromEntries(Object.keys(fields).map(k=>[k,Number(f.get(k))]));
   m.months=Array.from({length:12},(_,i)=>Object.fromEntries(Object.keys(budget).map(k=>[k,Number(f.get(i+'-'+k))])));
   if(m.both+m.lunchOnly>100)throw Error('Both meals and lunch only cannot total more than 100%.');
   return m;
  }
  function calculate(){
   const box=$('#projection');box.replaceChildren();
   if(!$('#planInputs').reportValidity())return;
   const m=model(),p=project(d.month,m),h=p.rows[0],goal=h.target;
   const cards={'Monthly contribution / payer':rs(p.unit),'Break-even · month 1':goal==null?'No positive margin':goal.toLocaleString('en-IN'),'Additional payers':goal==null?'—':Math.max(0,goal-h.users),'Reserve breach':p.breach||'None in 12 months','Cash exhausted':p.depleted||'Beyond 12 months','Reserve gap':rs(p.gap)};
   const scenarios=[-1,0,1].map((v,i)=>{
    const x=project(d.month,m,v);
    return [['Downside','Base','Upside'][i],x.days,x.additions,x.churn+'%',x.rows[0].target??'No margin',rs(x.annual),rs(x.rows[11].cash),x.depleted||'>12 months'];
   });
   box.innerHTML=`<h3>Forecast · ${d.month.slice(0,7)} to ${p.rows[11].month}</h3>
    <div class="tx-summary">${Object.entries(cards).map(([k,v])=>'<article>'+k+'<strong>'+v+'</strong></article>').join('')}</div>
    ${FinanceVisuals.plan(p.rows,m.reserve)}
    <p>Dinner only: ${round(100-m.both-m.lunchOnly)}%. Monthly fee per payer ${rs(p.fee)} → retained ${rs(p.earned)} less ${rs(m.variable)} variable cost.
    ${goal==null?'Change pricing or variable costs to reach a positive contribution.':'Month 1: '+rs(h.fixed)+' ÷ '+rs(p.unit)+', rounded up to whole paying subscribers.'}</p>
    <p>${p.breach?'Review funding or reduce costs before the reserve breach.':'No projected reserve shortfall.'} First non-loss month: ${p.rows.find(x=>x.profit>=0)?.month||'not within 12 months'}.</p>
    <h3>Scenario comparison</h3>
    ${tbl(['Case','Days','Adds','Churn','Break-even','12-month result','Closing cash','Cash exhausted'],scenarios)}
    <p>Stress tests vary paid days by 2, new customers by 25% and churn by 2 percentage points, within input limits. Assumptions, not predictions.</p>
    <h3>12-month cash plan</h3>
    ${tbl(['Month','Payers','Break-even','Retained fees','Costs','Operating result','Net burn','Closing cash','Status'],p.rows.map(r=>[r.month,r.users,r.target??'No margin',rs(r.revenue),rs(r.costs),rs(r.profit),rs(r.burn),rs(r.cash),r.cash<=0?'Funding needed':r.cash<m.reserve?'Below reserve':'OK']))}
    <p>Cash = opening balance + operating result + other cash in − other cash out. Negative burn means cash generated. Assumes same-month settlement unless adjusted; month-end balances cannot detect intra-month shortages.</p>
    <h3>Budget vs recorded costs · IST</h3>
    ${tbl(['Month','Payroll Δ','Marketing Δ','Overhead Δ','Recorded costs','Budget','Total Δ'],p.rows.filter(r=>r.month<=d.today.slice(0,7)).map(r=>{
      const a=actual.find(x=>x.m.startsWith(r.month));
      const diff=(v,b)=>v==null?'—':rs(v/100-b);
      return [r.month+(r.month===d.today.slice(0,7)?' MTD':''),diff(a?.payroll,r.payroll),diff(a?.advertising,r.ads),diff(a?.overhead,r.overhead),a?.has_activity?rs(a.costs/100):'—',rs(r.costs),a&&['payroll','advertising','overhead','gateway'].every(k=>a[k]!=null)?diff(a.costs,r.costs):'Incomplete'];
    }))}
    <p>Positive Δ = over budget. Recorded costs include gateway fees. Missing entries are not assumed to be zero. The active preview may differ from the approved plan.</p>
    <button id="planCSV">Export forecast CSV</button>`;
   $('#planCSV').onclick=()=>{
    const keys=Object.keys(h),csv=[keys.join(','),...p.rows.map(r=>keys.map(k=>r[k]??'').join(','))].join('\r\n');
    const a=document.createElement('a');a.download='Zomeal-plan-'+d.month+'.csv';a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
   };
  }
  function preview(){try{calculate()}catch(e){$('#projection').textContent=e.message}}
  function draw(){
   const plans=d.plans||[],m=selected?.assumptions||sample();
   const previous=d.history.filter(x=>x.m<d.month).at(-1);
   root.innerHTML=`<h2>Budget & cash runway</h2>
    <form id="planDate"><label>First month<input type="month" name="start" value="${d.month.slice(0,7)}" required></label><button>Load plans</button></form>
    <label>Version<select id="version"><option value="">Illustrative example</option>${plans.map((x,i)=>'<option value="'+i+'">'+esc(x.state+' · '+x.title+' · '+x.id.slice(0,8))+'</option>').join('')}</select></label>
    <p role="alert"></p>
    ${selected?'<p>'+esc(selected.state+' · '+selected.title+' · '+(selected.reason||'Awaiting independent review'))+'</p>':'<strong>Sample figures only. Replace costs, subscriber numbers, tax assumptions and opening cash before proposing.</strong>'}
    ${selected?.state==='Proposed'&&!selected.mine?'<form id="decision"><input required minlength="3" maxlength="300" placeholder="Review note" name="reason"><button value="Approved">Approve saved version</button><button value="Returned">Return for changes</button></form>':''}
    <p>One approved version per start month. Editing a saved version creates a new proposal; it never changes payroll, pricing or live spending.</p>
    <button type="button" id="fvForecast">View forecast ↓</button>
    <form id="planInputs">
    <div class="desk-tools">${Object.entries(fields).map(([k,label])=>'<label>'+label+number(k,m[k],label)+'</label>').join('')}</div>
    <p>Enter only available company funds, excluding customer wallet balances and money owed to partners. Fee retention is manual pending CA review. Include gateway and other usage costs once, under variable cost. Adds and churn start in month 2.</p>
    <h3>Monthly spending limits · ₹</h3>
    <button type="button" id="spread">Copy month 1 costs to all months</button>
    <button type="button" id="seed">Use recorded costs from ${previous.m.slice(0,7)}</button>
    <p>Copy applies to payroll, marketing and overhead only. One-off cash flows affect runway, not operating profit. Enter funding, equipment purchases and timing differences here.</p>
    <div style="overflow:auto"><table><thead><tr><th>Month</th>${Object.values(budget).map(b=>'<th>'+b+'</th>').join('')}</tr></thead><tbody>
    ${m.months.map((line,i)=>'<tr><td>'+monthAt(d.month,i)+'</td>'+Object.entries(budget).map(([k,t])=>'<td>'+number(i+'-'+k,line[k],t+' month '+(i+1))+'</td>').join('')+'</tr>').join('')}</tbody></table></div>
    <button class="primary">Calculate forecast</button></form>
    <section id="projection"></section>
    <form id="proposal"><input name="title" required minlength="2" maxlength="80" placeholder="New version name"><button>Submit for independent approval</button></form>`;
   $('#fvForecast').onclick=()=>$('#projection').scrollIntoView();
   const f=$('#planInputs'),alert=$('[role=alert]');
   $('#version').value=selected?String(plans.indexOf(selected)):'';
   $('#version').onchange=e=>{selected=plans[e.target.value];draw()};
   $('#planDate').onsubmit=e=>{e.preventDefault();run(e.target.elements.start.value+'-01')};
   f.onsubmit=e=>{e.preventDefault();preview()};
   let dirty=false;
   const changed=()=>{
    dirty=true;$('#projection').textContent='Inputs changed. Calculate to refresh.';
    $('#decision')?.remove();
   };
   f.oninput=changed;
   function fill(seed){
    if(!confirm('Replace monthly cost limits? Missing recorded categories stay unchanged.'))return;
    for(const [k,key] of [['payroll','payroll'],['ads','advertising'],['overhead','overhead']]){
     if(seed&&previous[key]==null)continue;
     const v=seed?previous[key]/100:f.elements['0-'+k].value;
     for(let i=0;i<12;i++)f.elements[i+'-'+k].value=v;
    }
    changed();preview();alert.textContent=seed?'Unchanged categories without records: '+(['payroll','advertising','overhead'].filter(k=>previous[k]==null).join(', ')||'none'):'Cost limits copied.';
   }
   $('#spread').onclick=()=>fill(false);$('#seed').onclick=()=>fill(true);
   $('#proposal').onsubmit=e=>{
    e.preventDefault();
    try{
     if(!f.reportValidity())return;
     const cfg=model();calculate();
     if(confirm('Submit these 12 months for review? Confirm the cash and expense assumptions are yours.'))
      run(d.month,'propose',{title:e.target.elements.title.value,model:cfg,parent:selected?.id});
    }catch(err){alert.textContent=err.message}
   };
   if($('#decision'))$('#decision').onsubmit=e=>{
    e.preventDefault();
    if(dirty||!confirm('Review saved version '+selected.title+'? Approval replaces the approved plan for this start month.'))return;
    run(d.month,e.submitter.value,{id:selected.id,previous:plans.find(x=>x.state==='Approved')?.id,reason:e.target.elements.reason.value});
   };
   preview();
  }
  async function run(month,op,args){
   if(busy)return;busy=true;
   try{
    const saved=op?await rpc(op,{...args,month}):null;
    d=await rpc('board',{month});
    const plans=d.plans||[];
    selected=plans.find(p=>p.id===saved?.id)||plans.find(p=>p.state==='Approved')||plans[0];
    actual=[...d.history];
    for(const offset of [6,11]){
     if(monthAt(d.month,offset===6?1:7)>d.today.slice(0,7))break;
     const report=await window.ZomealAPI.businessDashboard.workspace('company_results',{op:'month',args:{month:monthAt(d.month,offset)+'-01',scope}});
     actual.push(...report.history);
    }
    draw();
   }catch(e){
    if($('[role=alert]'))$('[role=alert]').textContent=e.message;
    else root.textContent='Planning unavailable: '+e.message;
   }finally{busy=false}
  }
  return run();
 };
})();
