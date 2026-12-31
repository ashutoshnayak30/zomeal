(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const rs=n=>n==null?'—':n.toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const pct=n=>n.toFixed(2)+'%';
 const opt=(k,t=k)=>'<option value="'+esc(k)+'">'+esc(t)+'</option>';
 const field=(k,t,type='text',value='')=>`<label>${t}<input required name="${k}" type="${type}" value="${esc(value)}" ${type==='number'?'min="0" step="0.01"':''}></label>`;
 const num=(k,t,v)=>field(k,t,'number',v);
 const table=(head,rows)=>'<div style="overflow:auto"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const buckets=['Product','Growth','People','Operations','Reserve','Other'];
 function scenarios(r){
  return ['low','base','high'].map((k,i)=>{
   const pre=Number(r[k]),post=pre+Number(r.target),factor=pre/post;
   return [['Low','Base','High'][i],rs(pre),rs(post),pct(100*(1-factor)),pct(r.founder_pct*factor),pct(r.pool_pct*factor),pct((100-r.founder_pct-r.pool_pct)*factor)];
  });
 }
 function projection(r){
  const model=r.model;
  const plans=[-1,0,1].map(n=>window.ZomealProjection(r.starts,model,n));
  return table(['Scenario','12-month reserve gap','After proposed raise','First shortfall'],plans.map((p,i)=>[
    ['Downside','Base','Upside'][i],rs(p.gap),rs(Math.max(0,p.gap-r.target)),p.breach||'None in plan'
  ]))+`<p>Budget starting ${esc(r.starts)} · Assumes the full raise arrives at opening. Exclude this round from planned inflows to avoid double counting. Reserve gap uses the lowest projected cash balance.</p>`+
  table(['Case','Pre-money','Post-money','New investor','Founders','Existing pool','Other holders'],scenarios(r))+
  '<p>Illustrative priced equity only. Existing holders dilute proportionally. No new option pool, SAFEs, convertible debt, secondary sales or transaction fees assumed.</p>';
 }
 function report(d){
  const r=d.round,h=d.history.at(-1),a=d.activity.at(-1),ms=(d.items||[]).filter(x=>x.kind==='Milestone');
  const missing=['payroll','overhead','advertising','gateway','fees','commission'].filter(k=>h[k]==null);
  return `<h2>Zomeal · Investor update</h2>
   <p>Confidential · ${d.month.slice(0,7)} ${d.month.slice(0,7)===d.today.slice(0,7)?' · Month in progress':''} · IST · Generated ${d.today}</p>
   <h3>Recorded performance</h3>
   ${table(['Month','Recipients','Meals','Fee revenue','Costs','Operating result','Net burn'],d.history.map((x,i)=>[x.m.slice(0,7),d.activity[i].customers,d.activity[i].deliveries,...['revenue','costs','profit','burn'].map(k=>(k==='burn'?x.has_cash:x.has_activity)?rs(x[k]/100):'—')]))}
   <p>Last month-to-month retention: ${a.prior_customers?pct(100*a.retained/a.prior_customers):'No comparison'}. Recipients are distinct customers receiving deliveries, not a count of paid subscriptions.</p>
   <p>Provisional management figures, not audited profit. Missing entries can lower recorded costs. Negative burn means net cash generated. Selected month missing: ${missing.join(', ')||'none'}.</p>
   ${r?`<h3>${esc(r.title)} · Proposed raise ${rs(r.target)}</h3>
   ${projection(r)}
   <h3>Planned use of funds</h3>${table(['Area','Allocation','Share'],buckets.map(k=>[k,rs(r.allocation[k]),pct(100*r.allocation[k]/r.target)]))}
   <h3>Milestones · current as of ${d.today}</h3>
   ${ms.length?table(['Milestone','Progress','Target','Due','State'],ms.map(x=>[x.label,x.actual+' '+x.unit,x.goal,x.due,x.stage])):'No milestones recorded.'}`:' '}`;
 }
 function track(kind,items,today){
  const inv=kind==='Investor',stages=inv?['Prospect','Meeting','Diligence','Committed','Received','Passed']:['Active','Blocked','Achieved'];
  return `<div class="desk-card"><h3>${inv?'Private investor pipeline':'Milestone tracker'}</h3>
   <details><summary>Add ${kind.toLowerCase()}</summary>
   <form data-op="add"><input type="hidden" name="kind" value="${kind}">
   ${field('label',inv?'Investor / firm':'Milestone')}${field('owner','Owner')}${field('due',inv?'Next follow-up':'Due','date')}
   ${num('goal',inv?'Potential cheque ₹':'Target')}${inv?'<input type="hidden" name="unit" value="INR">':field('unit','Unit')}
   <button>Add</button></form></details>
   ${items.map(t=>`<details><summary>${esc(t.label)} · ${esc(t.stage)} · ${inv?rs(t.actual)+' / '+rs(t.goal):t.actual+' / '+t.goal+' '+esc(t.unit)}
   ${t.due<today&&!['Received','Passed','Achieved'].includes(t.stage)?' · Overdue':''}</summary>
   <p>Owner: ${esc(t.owner_name)}</p>
   <form data-op="update" data-id="${t.id}" data-version="${t.version}"><select name="stage">${stages.map(s=>'<option '+(s===t.stage?'selected':'')+'>'+s+'</option>').join('')}</select>
   ${num('actual',inv?'Received ₹':'Actual',t.actual)}${field('due',inv?'Follow-up':'Due','date',t.due)}<button>Save</button></form></details>`).join('')}</div>`;
 }
 window.Investors=root=>{
  let busy=false;
  const rpc=(op,args)=>window.ZomealAPI.businessDashboard.workspace('investor_workspace',{op,args});
  const $=q=>root.querySelector(q);
  function draw(d){
   const r=d.round,items=d.items||[],investors=items.filter(x=>x.kind==='Investor'),plans=d.plans||[];
   const received=investors.reduce((s,x)=>s+x.actual,0),promised=investors.filter(x=>x.stage==='Committed').reduce((s,x)=>s+x.goal-x.actual,0);
   root.innerHTML=`<h2>Capital planning</h2>
    <form data-op="board">${field('month','Reporting month','month',d.month.slice(0,7))}
    ${r?'<select name="round">'+d.rounds.map(x=>opt(x.id,x.title)).join('')+'</select>':''}<button>Load & refresh</button></form>
    <p role="alert"></p>
    <details class="desk-card" ${r?'':'open'}><summary>Model a new round</summary>
    ${plans.length?`<form data-op="create">${field('title','Round name')}
    <label>Approved budget<select name="plan">${plans.map(p=>opt(p.id,p.title+' · '+p.starts)).join('')}</select></label>
    ${num('target','Raise ₹')}${['low','base','high'].map(k=>num(k,k+' pre-money ₹')).join('')}
    ${num('founder_pct','Founders before %',100)}${num('pool_pct','Existing option pool %',0)}
    <h3>Use of funds</h3>${buckets.map(k=>num(k,k+' ₹',0)).join('')}
    <p id="unallocated"></p><div id="liveModel"></div>
    <button class="primary">Save round snapshot</button></form>`:'Approve a budget under Budget & runway first.'}</details>
    ${r?`<article class="desk-card"><h3>${esc(r.title)} · ${rs(r.target)}</h3>
    <p>Budget: ${esc(r.plan_title)} · ${esc(r.plan_state)} · Saved assumptions are preserved when a budget is replaced.</p>
    <progress max="${r.target}" value="${Math.min(received,r.target)}"></progress>
    <p>Reported received: ${rs(received)} · Committed but unpaid: ${rs(promised)} · Remaining to collect: ${rs(Math.max(0,r.target-received))}</p>
    <p>Pipeline entries do not issue shares or change the bank ledger. For partial commitments, enter the committed amount as the cheque size and actual cash under Received.</p></article>
    ${track('Investor',investors,d.today)}${track('Milestone',items.filter(x=>x.kind==='Milestone'),d.today)}`:''}
    <details open class="desk-card"><summary>Investor report preview</summary><p>Review before sharing. Includes scenario assumptions and milestone text, excludes investor names and internal owners.</p>
    <button id="printReport">Print / save PDF</button><div id="shareable">${report(d)}</div></details>`;
   if(r)$('select[name=round]').value=r.id;
   const f=$('form[data-op=create]');
   if(f){
    f.oninput=()=>{
     const v=Object.fromEntries(new FormData(f)),plan=plans.find(p=>p.id===v.plan);
     const gap=Number(v.target)-buckets.reduce((s,k)=>s+Number(v[k]),0);
     $('#unallocated').textContent='Unallocated: '+rs(gap);
     const valid=+v.target>0&&+v.low>0&&+v.low<=+v.base&&+v.base<=+v.high&&+v.founder_pct + +v.pool_pct<=100;
     $('#liveModel').innerHTML=valid?projection({...v,model:plan.assumptions,starts:plan.starts}):'Enter positive valuations in ascending order. Combined ownership cannot exceed 100%.';
     f.querySelector('button').disabled=!valid||Math.abs(gap)>.001;
    };
    f.oninput();
   }
   $('#printReport').onclick=()=>{
    const w=window.open('','_blank');
    if(!w){$('[role=alert]').textContent='Allow the print window to continue.';return}
    w.document.title='Zomeal investor update '+d.month.slice(0,7);
    const style=w.document.createElement('style');
    style.textContent='@page{size:A4 landscape;margin:14mm}body{font:12px/1.5 system-ui;color:#063f35}h2{font-size:26px;border-top:5px solid #00754b;padding-top:14px}h3{break-after:avoid}table{border-collapse:collapse;width:100%;break-inside:avoid}th,td{text-align:left;border-bottom:1px solid #c8dad1;padding:6px}th{background:#e5f5ec}div{overflow:visible!important}tr{break-inside:avoid}';
    w.document.head.append(style);w.document.body.append($('#shareable').cloneNode(true));w.print();
   };
   root.onsubmit=e=>{
    e.preventDefault();const form=e.target,op=form.dataset.op;
    const args={...Object.fromEntries(new FormData(form)),...form.dataset};
    if(op==='create')args.allocation=Object.fromEntries(buckets.map(k=>[k,args[k]]));
    if(op==='board')args.month+='-01';
    run(op,{round:r?.id,month:d.month,...args});
   };
  }
  async function run(op,args){
   if(busy)return;busy=true;
   try{
    const saved=op==='board'?args:await rpc(op,args);
    draw(await rpc('board',{round:saved.round,month:args.month}));
   }catch(e){const alert=$('[role=alert]')||root;alert.textContent=e.message;alert.scrollIntoView?.()}
   finally{busy=false}
  }
  return run('board',{});
 };
})();
