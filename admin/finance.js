window.ZomealFinance=(()=>{
const list=document.querySelector('#payoutList'),stats=document.querySelector('#payoutStats'),detailHost=document.querySelector('#payoutDetail'),actions=document.querySelector('#payoutDetailActions'),advanceList=document.querySelector('#advanceList');
const destinationPanel=document.createElement('section');destinationPanel.className='panel destination-panel';destinationPanel.innerHTML='<div class="detail-card-head"><div><h3>Payout destination verification</h3><p>Approve provider UPI or bank destinations before settlements are requested.</p></div><span id="destinationCount" class="pending-chip">0 pending</span></div><div id="destinationList" class="payout-list"></div>';document.querySelector('#payoutsView').append(destinationPanel);const destinationList=destinationPanel.querySelector('#destinationList');
let rows=[],advances=[],destinations=[],status='',search='',selected=null,searchTimer,controlsLoaded=false;
const money=paise=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2}).format((Number(paise)||0)/100);
const date=value=>value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';
const initials=name=>(name||'Provider').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const view=document.querySelector('#payoutsView');
const queue=list.closest('.panel');
const cashPanel=document.createElement('section');
cashPanel.className='panel';
view.append(cashPanel);
async function loadCash(turn){
 cashPanel.textContent='Loading cash receipts…';
 if(!ZomealAPI.configured){cashPanel.replaceChildren();return}
 try{
  const {receipts}=await ZomealAPI.cashBook();
  if(generation!==turn)return;
  cashPanel.innerHTML='<h3>Customer cash · '+receipts.filter(r=>r.status==='PENDING').length+' pending</h3><p>Confirm customer, amount and original receipt independently. Check bank deposits against the statement.</p>';
  for(const c of receipts){
   const line=document.createElement('div');
   line.className='pay-grid';
   line.innerHTML=`<b>${safe(c.kitchen)} · ${safe(c.customer)} ••${safe(c.last4)}</b><strong>${money(c.amount_paise)}</strong><span>${safe(c.receipt)} · ${date(c.created_at)} · ${safe(c.deposit_ref||'Offset')}</span><span>${safe(c.status)}</span>`;
   if(c.status==='PENDING'){
    const act=async reject=>{
     const ref=!reject&&c.deposit_ref?prompt('Enter the matching bank statement UTR for '+money(c.amount_paise))?.trim():null;
     const note=reject?prompt('Reason for rejection')?.trim():null;
     if((reject&&!note)||(!reject&&c.deposit_ref&&!ref))return;
     const decision=reject?'REJECTED':c.deposit_ref?'DEPOSITED':'OFFSET';
     if(!confirm(reject?'Reject receipt without credit?':'Credit '+c.customer+' '+money(c.amount_paise)+' once and '+(c.deposit_ref?'confirm bank deposit?':'deduct from partner earnings?')))return;
     try{await ZomealAPI.reviewCash(c.id,decision,ref,note);await load()}catch(e){showToast(e.message)}
    };
    for(const reject of [false,true]){
     const button=document.createElement('button');
     button.textContent=reject?'Reject':c.deposit_ref?'Verify deposit & credit':'Deduct & credit';
     button.onclick=()=>act(reject);line.append(button);
    }
   }
   cashPanel.append(line);
  }
 }catch(e){if(turn===generation)cashPanel.textContent='Cash review unavailable: '+e.message}
}
const controls=view.querySelector('.finance-controls');
const heading=view.querySelector('.finance-heading');
heading.querySelector('h2').textContent='Partner payouts';
heading.querySelector('p').textContent='₹1,000 minimum · Target: 24 hours from eligibility · All times IST';
heading.insertAdjacentHTML('beforeend','<button id="exportPayouts">Export CSV</button>');
const insights=document.createElement('div');
insights.className='pay-insights';
stats.after(insights);
const layout=document.createElement('div');
layout.className='pay-layout';
view.prepend(layout);
const main=document.createElement('div');
const review=document.createElement('aside');
review.className='pay-review';
layout.append(main,review);
main.append(heading,stats,insights,queue);
view.append(controls);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayKey=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
const net=rs=>money(rs.reduce((a,x)=>a+Number(x.amount_paise),0));
const due=r=>r.due_at ? Date.parse(r.due_at) : Number(r.amount_paise)>=100000 && ['PENDING','PROCESSING','APPROVED'].includes(r.status) ? Date.parse(r.eligible_at||r.requested_at)+86400000 : null;
let currentId,visible=[],generation=0;
function renderStats(){
 const now=Date.now(),paid=rows.filter(r=>r.status==='PAID'&&r.paid_at);
 const groups=[
 ['Awaiting approval',rows.filter(r=>r.status==='PENDING')],
 ['Processing',rows.filter(r=>['PROCESSING','APPROVED'].includes(r.status))],
 ['Paid today',paid.filter(r=>dayKey(r.paid_at)===dayKey(now))],
 ['Failed / rejected',rows.filter(r=>['FAILED','REJECTED'].includes(r.status))]];
 stats.innerHTML=groups.map(([label,items])=>`<article><span>${label}</span><strong>${net(items)}</strong><small>${items.length} requests</small></article>`).join('');
 document.querySelector('#payoutNavCount').textContent=groups[0][1].length;
 const bars=Array.from({length:7},(_,i)=>{
  const day=dayKey(now-(6-i)*86400000);
  return [day,paid.filter(r=>dayKey(r.paid_at)===day).reduce((a,x)=>a+Number(x.amount_paise),0)];
 });
 const peak=Math.max(1,...bars.map(b=>b[1]));
 const urgent=rows.filter(r=>due(r)&&due(r)<=now+7200000);
 const missing=rows.filter(r=>r.status==='PENDING'&&r.preferred_method!=='CASH'&&!destinations.some(d=>d.bound_requests?.includes(r.id)&&d.status==='VERIFIED'));
 insights.innerHTML=`<section><h3>Settled · last 7 days</h3><div class="pay-bars">${bars.map(([d,v])=>`<div title="${d}: ${money(v)}"><i style="height:${v/peak*75}px"></i>${d.slice(-2)}</div>`).join('')}</div></section>
 <section><h3>Needs attention</h3><button id="urgentPay">${urgent.length} overdue or due within 2h ›</button><button id="checkBank">${missing.length} destinations to check ›</button></section>`;
 insights.querySelector('#urgentPay').onclick=()=>draw(urgent);
 insights.querySelector('#checkBank').onclick=()=>destinationPanel.scrollIntoView();
}
function render(){
 renderStats();
 draw(rows.filter(r=>(!status||r.status===status)&&[r.provider_name,r.id,r.provider_phone,r.payment_reference,r.preferred_method].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase()))));
}
function draw(items){
 visible=items;
 list.innerHTML='<div class="pay-grid"><b>Kitchen</b><b>Net payout</b><b>Target / Paid · IST</b><b>Status</b></div>';
 if(!items.length)list.insertAdjacentHTML('beforeend','<p>No matching payout requests.</p>');
 items.forEach(r=>{
  const btn=document.createElement('button');
  btn.className='pay-grid';
  btn.innerHTML=`<b>${safe(r.provider_name)}${r.payment_reference?`<br><small style="overflow-wrap:anywhere">ID: ${safe(r.payment_reference)}</small>`:""}</b><strong>${money(r.amount_paise)}</strong><span>${r.paid_at?"Paid "+date(r.paid_at):due(r)?date(due(r)):'—'}</span><small>${safe(r.status)}</small>`;
  btn.onclick=()=>{preview(r);if(window.innerWidth<=1200)review.scrollIntoView({block:'nearest'})};
  list.append(btn);
 });
 list.insertAdjacentHTML('beforeend','<small>Where eligibility is unavailable, targets are estimated from request time.</small>');
 preview(items.find(r=>r.id===currentId)||items[0]);
}
function preview(r){
 currentId=r?.id;
 review.hidden=!r;
 review.replaceChildren();
 list.querySelectorAll('button.pay-grid').forEach((b,i)=>b.classList.toggle('picked',visible[i]===r));
 if(!r)return;
 const bank=destinations.find(d=>d.bound_requests?.includes(r.id));
 const manual=r.preferred_method==='CASH';
 review.innerHTML=`<button class="pay-close" aria-label="Close review">×</button><h3>Review payout</h3>
 <h2>${safe(r.provider_name)}</h2><p>${safe(manual?'Manual · '+(r.provider_note||'Confirm arrangement'):bank?(bank.method==='UPI'?'UPI '+bank.slot+' · ':'')+bank.masked_destination:r.preferred_method)} · ${safe(manual?'Verify handover':bank?.status||'Check destination')}</p>
 <dl><dt>Requested</dt><dd>${date(r.requested_at)}</dd><dt>Target</dt><dd>${due(r)?date(due(r)):'—'}</dd>
 <dt>Ledger available</dt><dd>${money(r.ledger_available_paise)}</dd><dt>Reserved</dt><dd>${money(r.reserved_paise)}</dd>
 <dt>Delivered meals · lifetime</dt><dd>${Number(r.delivered_meals)}</dd></dl>
 <div class="pay-net">Net payout <strong>${money(r.amount_paise)}</strong></div>
 <p>Standard commission: 14% incl. applicable GST. See ledger for actual deductions.</p>
 <button class="pay-full">View ledger & history</button>
 ${r.status==='PENDING'?'<button class="primary pay-approve">Approve payout</button>':''}`;
 review.querySelector('.pay-close').onclick=()=>preview(null);
 review.querySelector('.pay-full').onclick=()=>open(r.id);
 const approve=review.querySelector('.pay-approve');
 if(approve){
  approve.disabled=!canApprove(r);
  if(approve.disabled){
   const gap=Number(r.reserved_paise)-Number(r.ledger_available_paise);
   const reason=gap>0 ? 'Short by '+money(gap)+'. Check cash offsets. If no payment was sent, reject the old request in ledger & history and request the updated balance.' :
    Number(r.amount_paise)<100000 ? 'Below the ₹1,000 minimum.' : 'Verify the requested destination before approval.';
   approve.insertAdjacentHTML('beforebegin','<p role="status">'+safe(reason)+'</p>');
  }
  approve.onclick=async()=>{approve.disabled=true;try{await transition(r.id,'APPROVED')}finally{approve.disabled=!canApprove(r)}};
 }
}
document.querySelector('#exportPayouts').onclick=()=>{
 const csv=[['Kitchen','Request ID','Net INR','Status','Requested','Target IST','Method','Transaction ID / receipt','Paid IST'],...visible.map(r=>[r.provider_name,r.id,(Number(r.amount_paise)/100).toFixed(2),r.status,r.requested_at,due(r)?date(due(r)):'',r.preferred_method,r.payment_reference,r.paid_at?date(r.paid_at):''])].map(row=>row.map(v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='partner-payouts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
function renderAdvances(){const pending=advances.filter(a=>a.status==='PENDING');document.querySelector('#advanceCount').textContent=`${pending.length} pending`;if(!advances.length){advanceList.innerHTML='<div class="finance-empty"><b>No advance requests</b>Provider requests for upfront funds will appear here.</div>';return}advanceList.innerHTML=advances.map(a=>{const approved=Number(a.approved_amount_paise||a.amount_paise),requested=Number(a.requested_amount_paise||a.amount_paise),percent=Math.round((Number(a.recovered_paise)||0)*100/approved);return `<article class="payout-row" data-advance="${a.id}"><div class="payout-provider"><span class="payout-avatar">${initials(a.provider_name)}</span><div><strong>${a.provider_name}</strong><small>${a.provider_phone||'No phone'}</small></div></div><div><strong class="money">${money(approved)}</strong><small>Approved · 0% commission${approved!==requested?` · requested ${money(requested)}`:''}</small></div><div class="advance-purpose"><strong>${a.purpose}</strong><small>${money(a.remaining_paise)} remaining</small><div class="advance-progress"><i style="width:${percent}%"></i></div></div><div><span class="status-pill ${a.status.toLowerCase()}">${a.status}</span><small>${date(a.requested_at)}</small></div><button class="review-payout advance-action">Manage</button></article>`}).join('');advanceList.querySelectorAll('.advance-action').forEach(b=>b.onclick=()=>manageAdvance(advances.find(a=>a.id===b.closest('[data-advance]').dataset.advance)))}
function renderDestinations(){const pending=destinations.filter(d=>d.status==='PENDING');document.querySelector('#destinationCount').textContent=`${pending.length} pending`;if(!destinations.length){destinationList.innerHTML='<div class="finance-empty"><b>No payout details submitted</b>Activated providers can add UPI or bank details from their profile.</div>';return}destinationList.innerHTML=destinations.map(d=>`<article class="payout-row" data-destination="${d.id}"><div class="payout-provider"><span class="payout-avatar">${safe(initials(d.provider_name))}</span><div><strong>${safe(d.provider_name)}</strong><small>${d.provider_phone||'No phone'}</small></div></div><div><strong>${d.method==='UPI'?'UPI '+Number(d.slot||1):'Bank transfer'}</strong><small>${safe(d.account_holder_name)}</small></div><div class="payout-balance"><strong>${safe(d.masked_destination)}</strong><small>Sensitive value masked</small></div><div><span class="status-pill ${d.status.toLowerCase()}">${d.status}</span><small>${date(d.submitted_at)}</small></div><button class="review-payout destination-action">Review details</button></article>`).join('');destinationList.querySelectorAll('.destination-action').forEach(button=>button.onclick=()=>reviewDestination(destinations.find(d=>d.id===button.closest('[data-destination]').dataset.destination)))}
async function reviewDestination(d){
 if(!confirm('Reveal this payout destination for independent verification? Access is logged.'))return;
 try{
  const info=await ZomealAPI.reviewTarget(d.id);
  if(!destinationList.isConnected || !destinations.includes(d))return;
  if(!confirm([info.holder,info.destination,info.ifsc].filter(Boolean).join(' · ')+'\nCompare against independent proof. Continue to review?'))return;
 }catch(e){showToast(e.message);return}
 if(d.status==='VERIFIED'&&!confirm('This destination is already verified. Reject it and require new details?'))return;const next=d.status==='VERIFIED'?'REJECTED':(prompt('Type VERIFIED to approve or REJECTED to return it:')||'').trim().toUpperCase();if(!['VERIFIED','REJECTED'].includes(next))return;const note=next==='REJECTED'?prompt('Reason shown to provider:')?.trim():prompt('Optional verification note:')?.trim()||null;if(next==='REJECTED'&&!note)return showToast('A rejection reason is required');try{await ZomealAPI.reviewPayoutDestination(d.id,next,note);showToast(`Payout destination ${next.toLowerCase()}`);await load()}catch(error){showToast(error.message)}}
async function loadControls(){if(!ZomealAPI.configured||controlsLoaded)return;const [settings,candidates]=await Promise.all([ZomealAPI.financeSettings(),ZomealAPI.financeTestCandidates()]);document.querySelector('#holdHours').value=settings?.[0]?.payout_hold_hours??48;document.querySelector('#testProvider').innerHTML='<option value="">Choose active provider for an advance</option>'+candidates.map(p=>`<option value="${p.id}">${p.name}</option>`).join('');controlsLoaded=true}
async function load(){const turn=++generation;void loadCash(turn);preview(null);visible=[];stats.replaceChildren();insights.replaceChildren();list.innerHTML='<div class="finance-loader">Loading verified payout balances…</div>';advanceList.innerHTML='<div class="finance-loader">Loading advance requests…</div>';destinationList.innerHTML='<div class="finance-loader">Loading payout destinations…</div>';if(!ZomealAPI.configured){rows=[];advances=[];destinations=[];render();renderAdvances();renderDestinations();showToast('Supabase is not configured. No production finance data can be loaded.');return}const results=await Promise.allSettled([ZomealAPI.payoutQueue(null,null),ZomealAPI.advanceQueue(),ZomealAPI.payoutDestinationQueue(),loadControls()]);if(turn!==generation)return;destinations=results[2].status==='fulfilled'?results[2].value:[];if(results[0].status==='fulfilled'){rows=results[0].value;render()}else{rows=[];list.innerHTML=`<div class="finance-empty"><b>Could not load payout requests</b>${results[0].reason.message}</div>`}if(results[1].status==='fulfilled'){advances=results[1].value;renderAdvances()}else{advanceList.innerHTML=`<div class="finance-empty"><b>Could not load advances</b>${results[1].reason.message}</div>`}if(results[2].status==='fulfilled'){destinations=results[2].value;renderDestinations()}else{destinationList.innerHTML=`<div class="finance-empty"><b>Payout destination migration is not available</b>${results[2].reason.message}</div>`;showToast('Some finance sections could not be loaded. Payout requests remain visible.')}}
function releaseLabel(value, now=Date.now()){
 const timestamp=Date.parse(value);
 if(!Number.isFinite(timestamp))return '—';
 return (timestamp>now?'Releases ':'Released ')+date(value)+' IST';
}
function ledgerRows(entries){if(!entries?.length)return '<div class="finance-empty"><b>No ledger entries</b>No delivered-meal earnings have been recorded.</div>';return `<table class="ledger-table"><thead><tr><th>Date</th><th>Entry</th><th>Gross</th><th>Commission</th><th>Provider net</th><th>Availability</th></tr></thead><tbody>${entries.map(e=>`<tr><td>${e.service_date||date(e.created_at)}</td><td>${(e.meal_slot||e.entry_type).replaceAll('_',' ')}</td><td>${money(e.gross_paise)}</td><td>${money(e.commission_paise)}${e.entry_type==='ADVANCE_DISBURSEMENT'?' · 0%':''}</td><td><strong>${money(e.provider_net_paise)}</strong></td><td>${releaseLabel(e.available_at)}</td></tr>`).join('')}</tbody></table>`}
async function open(id){selected=rows.find(x=>x.id===id);document.querySelector('#payoutsView').classList.add('hidden');document.querySelector('#payoutDetailView').classList.remove('hidden');document.querySelector('#pageTitle').textContent='Review payout request';document.querySelector('#crumb').textContent='Finance / Payout review';detailHost.innerHTML='<div class="finance-loader">Verifying earning ledger…</div>';actions.innerHTML='';try{const data=ZomealAPI.configured?await ZomealAPI.payoutDetail(id):{request:selected,provider:{name:selected.provider_name,phone:selected.provider_phone,status:'ACTIVE'},recent_entries:[]};renderDetail(data)}catch(error){detailHost.innerHTML=`<div class="panel finance-card"><h3>Could not verify this request</h3><p>${error.message}</p></div>`;showToast(error.message)}}
function renderDetail(data){const r=data.request,p=data.provider,row=selected||r;detailHost.innerHTML=`<div class="finance-detail-grid"><div><section class="panel finance-card"><h3>${safe(p.name)}</h3><div class="finance-summary"><div><span>Requested payout</span><strong>${money(r.amount_paise)}</strong><small>${r.preferred_method.replace('_',' ')}</small></div><div><span>Earned & available</span><strong>${money(row.ledger_available_paise)}</strong><small>${row.delivered_meals||0} delivered meal entries</small></div><div><span>Reserved</span><strong>${money(row.reserved_paise)}</strong><small>Includes open payout requests</small></div></div><p class="finance-note"><b>Verification:</b> payment can only be marked paid with a unique payment reference. The ledger debit is then recorded automatically.</p></section><section class="panel finance-card"><h3>Delivered-meal earning ledger</h3>${ledgerRows(data.recent_entries)}</section></div><aside><section class="panel finance-card contact-card"><h3>Provider & payment instructions</h3><p><b>Status:</b> <span class="status-pill ${r.status.toLowerCase()}">${r.status}</span></p><p><b>Requested:</b> ${date(r.requested_at)}</p><p><b>Preferred method:</b> ${r.preferred_method.replace('_',' ')}</p><p><b>Provider note:</b> ${safe(r.provider_note||'No note supplied')}</p>${p.phone?`<a href="tel:${safe(p.phone)}">☎ Call ${safe(p.phone)}</a><a href="https://wa.me/91${p.phone.replace(/\D/g,'').slice(-10)}" target="_blank">Open WhatsApp ↗</a>`:'<p>No provider phone is available.</p>'}<p class="finance-note">Bank or UPI details are intentionally collected after provider activation. Verify them directly before sending money.</p></section></aside></div>`;renderActions(r,p);
 if(r.status==='PAID'){
   const card=detailHost.querySelector('.finance-card');
   r.coverage=data.coverage;
   const receipt=paymentReceipt(r,p);
   card.querySelector('.finance-note').outerHTML=receipt;
   const print=document.createElement('button');
   print.textContent='Print / Save receipt';
   print.onclick=()=>{
     const page=window.open('','_blank');
     if(!page)return showToast('Allow popups to print the receipt.');
     page.opener=null;
     page.document.title='Zomeal payout '+r.id;
     const style=page.document.createElement('style');
     style.textContent=receiptStyles;
     page.document.head.append(style);
     page.document.body.innerHTML=printableReceipt(r,p);
     page.print();
   };
   card.append(print);
   card.insertAdjacentHTML('beforeend','<p>Recorded by · '+safe(r.reviewed_by||'Not available')+'</p>');
 }
}
const receiptStyles=`
 @page{size:A4;margin:18mm 16mm}
 *{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{margin:0 auto;max-width:178mm;font:14px/1.55 "Segoe UI",Arial,sans-serif;color:#15342c;overflow-wrap:anywhere}
 header,section,footer{display:flex;justify-content:space-between;gap:22px;align-items:center}
 header{border-top:6px solid #006344;padding:22px 0;border-bottom:1px solid #bed6cd}
 header strong{font-size:32px;letter-spacing:-1.5px;color:#006344}
 header strong span{color:#e6a20b}
 h1{font-size:22px;margin:0;letter-spacing:-.4px}
 small,th{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px}
 small,footer{color:#526961}
 section{padding:30px 0;align-items:flex-start}
 section div{flex:1;min-width:0}
 section b{display:block;font-size:18px;margin:5px 0}
 section div:last-child,header div:last-child,td:last-child,th:last-child{text-align:right}
 table{width:100%;border-collapse:collapse;table-layout:fixed}
 th,td{padding:10px 14px;text-align:left;border-bottom:1px solid #d5e3dd}
 th{color:white;background:#006344}
 th:first-child{width:34%}
 td:last-child{font-weight:600}
 tfoot td{background:#e5f5eb;color:#005337;font-size:19px;font-weight:700;padding:18px 14px}
 tfoot td:last-child{font-size:25px;font-weight:750}
 aside{margin:24px 0;padding:14px 18px;background:#fff7e1;border-left:4px solid #efb535}
 footer{margin-top:46px;border-top:1px solid #bed6cd;padding-top:14px;font-size:12px}
`;
function coverageText(c){
 if(!c?.start||!c.end)return 'Meal allocation unavailable';
 const day=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
 return `${day(c.start)} – ${day(c.end)}<br>Lunch: ${Number(c.lunch)} · Dinner: ${Number(c.dinner)} · Total: ${Number(c.lunch)+Number(c.dinner)}`;
}
function breakdownRows(r){
 const c=r.coverage;
 if(!c || c.fees_paise==null)return '';
 const gross=c.lunch_paise+c.dinner_paise;
 if(gross-c.fees_paise+c.cash_paise+c.other_paise!==Number(r.amount_paise))return '';
 const row=(label,value,bold=false)=>'<tr'+(bold?' style="background:#edf8f2;font-weight:700"':'')+'><td>'+safe(label)+'</td><td>'+money(value)+'</td></tr>';
 return row('Lunch · '+c.lunch+' meals',c.lunch_paise)+row('Dinner · '+c.dinner+' meals',c.dinner_paise)
 +row('Total revenue · '+(c.lunch+c.dinner)+' meals',gross,true)
 +row(c.standard_fee?'Zomeal fee (14% including GST)':'Zomeal fee (including GST)',-c.fees_paise)
 +row('Customer cash adjustment'+(c.cash_dates?' · '+c.cash_dates:''),c.cash_paise)
 +(c.other_paise?row('Other adjustments',c.other_paise):'');
}
function printableReceipt(r,p){
 const ref=r.preferred_method==='CASH'?'Signed receipt no.':'Transaction ID / UTR';
 const id=String(r.id);
 return `<header><div><strong>Zomeal<span>.</span></strong><br>Partner settlements</div>
 <div><h1>Payout receipt</h1><small>ZM-PAY-${safe(id.slice(0,8).toUpperCase())}</small></div></header>
 <section><div><small>Paid to</small><b>${safe(p.name)}</b></div>
 <div><small>Payment status</small><b>Paid</b>${r.paid_at?date(r.paid_at)+' IST':'Date not recorded'}</div></section>
 <table><thead><tr><th>Payment details</th><th>Recorded value</th></tr></thead>
 <tbody><tr><td>Delivery period<br>Meals delivered</td><td>${coverageText(r.coverage)}</td></tr><tr><td>Payment method</td><td>${safe(r.preferred_method.replaceAll('_',' '))}</td></tr>
 <tr><td>${ref}</td><td>${safe(r.payment_reference||'Not recorded')}</td></tr>
 <tr><td>Requested on</td><td>${r.requested_at?date(r.requested_at)+' IST':'Not recorded'}</td></tr>
 <tr><td>Payout request ID</td><td>${safe(id)}</td></tr></tbody></table>
 <table style="margin-top:18px"><thead><tr><th style="width:72%">Payout breakdown</th><th>Amount</th></tr></thead>
 <tbody>${breakdownRows(r)}</tbody>
 <tfoot><tr><td>Final payout</td><td>${money(r.amount_paise)}</td></tr></tfoot></table>
 <footer><b>zomeal.in</b><span>Manual payment record · Not a tax invoice or bank confirmation.</span></footer>`;
}
function paymentReceipt(r,p){
 return `<section style="overflow-wrap:anywhere"><h3>Zomeal · Payout receipt</h3>
 <strong>${safe(p.name)} · ${money(r.amount_paise)} · PAID</strong>
 <p>${safe(r.preferred_method)} · ${r.preferred_method==='CASH'?'Signed receipt number':'Transaction ID / UTR'}<br>
 <b>${safe(r.payment_reference||'Not recorded')}</b></p>
 <p>Recorded paid: ${r.paid_at?date(r.paid_at)+' IST':'Not recorded'}<br>
 Requested: ${date(r.requested_at)} IST<br>Request ID: ${safe(r.id)}</p>
 <p>${coverageText(r.coverage)}</p><table class="ledger-table"><tbody>${breakdownRows(r)}<tr><td>Final payout</td><td>${money(r.amount_paise)}</td></tr></tbody></table><small>Manual payment record · Not independent bank confirmation.</small></section>`;
}
function canApprove(r){
 const queued=rows.find(x=>x.id===r.id);
 return !!queued && queued.status==='PENDING' && Number(queued.amount_paise)>=100000 &&
  Number(queued.ledger_available_paise)>=Number(queued.reserved_paise) &&
  (queued.preferred_method==='CASH'||destinations.some(d=>d.bound_requests?.includes(queued.id) && d.status==='VERIFIED'));
}
function renderActions(r,p){if(['PAID','REJECTED','CANCELLED'].includes(r.status)){actions.innerHTML=`<span class="status-pill ${r.status.toLowerCase()}">${r.status} · finalized</span>`;return}actions.innerHTML=`${r.status==='PENDING'?'<button data-next="APPROVED">✓ Approve</button><button class="danger" data-next="REJECTED">Reject</button>':''}${r.status==='APPROVED'?'<button data-next="PROCESSING">Mark processing</button>':''}${['APPROVED','PROCESSING'].includes(r.status)?'<button data-next="CANCELLED">Cancel unsent</button>':''}${r.status==='PROCESSING'?'<button class="primary" data-next="PAID">₹ Record payment</button>':''}`;if(r.status==='PROCESSING'&&['BANK_TRANSFER','UPI'].includes(r.preferred_method)){
 const reveal=document.createElement('button');reveal.textContent='View transfer details';
 reveal.onclick=async()=>{try{const d=await ZomealAPI.transferTarget(r.id);if(reveal.isConnected)alert([d.holder,d.destination,d.ifsc].filter(Boolean).join(' · '))}catch(e){showToast(e.message)}};
 actions.append(reveal)
}actions.querySelectorAll('[data-next]').forEach(b=>b.onclick=()=>b.dataset.next==="PAID"?recordPayment(r,p):transition(r.id,b.dataset.next))}
function recordPayment(r,p){
 const cash=r.preferred_method==='CASH';
 const label=cash?'Signed receipt number':'Transaction ID / UTR';
 const dialog=document.createElement('dialog');
 dialog.style.cssText='width:min(400px,85vw);border:0;border-radius:18px;padding:24px;color:#123c31';
 dialog.innerHTML=`<form><h3>Record payment</h3>
 <p>${safe(p.name)} · ${money(r.amount_paise)} · ${safe(r.preferred_method)}</p>
 <label>${label}<input required autocomplete="off" style="width:100%;box-sizing:border-box" placeholder="${cash?'From the signed receipt':'From the successful transfer'}"></label>
 <small>6–64 letters, digits or hyphens. Use a unique reference.</small>
 <p>This records a completed payment. It does not send money.</p>
 <label><input type="checkbox" required style="width:auto"> I confirmed the full amount was paid.</label>
 <p role="alert" style="color:#a32d20"></p>
 <button type="button">Cancel</button> <button class="primary" type="submit">Record as paid</button></form>`;
 document.body.append(dialog);
 dialog.onclose=()=>dialog.remove();
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   const ref=dialog.querySelector('input').value.trim().toUpperCase();
   const feedback=dialog.querySelector('[role=alert]');
   if(!/^[A-Z0-9-]{6,64}$/.test(ref)){
     feedback.textContent=label+' must be 6–64 letters, digits or hyphens. Check the original reference.';
     return;
   }
   const buttons=dialog.querySelectorAll('button');
   buttons.forEach(b=>b.disabled=true);
   dialog.oncancel=e=>e.preventDefault();
   try{
     await ZomealAPI.reviewPayout(r.id,'PAID',ref,null);
   }catch(error){
     feedback.textContent=error.message+' Check the payout status before retrying. Do not send money again.';
     buttons.forEach(b=>b.disabled=false);
     dialog.oncancel=null;
     return;
   }
   dialog.close();
   showToast('Payment recorded · '+ref);
   await load();
   await open(r.id);
 };
 dialog.showModal();
}
async function transition(id,next){if(next==='APPROVED'&&!canApprove({id}))return showToast('Check the payout review panel for the balance or verification issue.');if(!ZomealAPI.configured)return showToast('Connect Supabase to settle real requests.');let reference=null,note=null;if(next==='PAID')return;note=prompt(['REJECTED','CANCELLED'].includes(next)?'Confirm NO funds sent. State reason (never cancel an unknown transfer):':'Finance note (required for manual arrangements):')?.trim()||null;if(['REJECTED','CANCELLED'].includes(next)&&!note)return showToast('A rejection reason is required');if(!confirm(`Change this payout to ${next}?`))return;try{await ZomealAPI.reviewPayout(id,next,reference,note);showToast(`Payout marked ${next.toLowerCase()}`);status='';document.querySelectorAll('#payoutFilters button').forEach(x=>x.classList.toggle('active',x.dataset.status===''));await load();await open(id)}catch(error){showToast(error.message)}}
async function manageAdvance(a){if(['REJECTED','CANCELLED','RECOVERED'].includes(a.status))return showToast(`Advance is ${a.status.toLowerCase()}`);let next;if(a.status==='PENDING')next=(prompt('Type APPROVED or REJECTED:')||'').trim().toUpperCase();else if(a.status==='APPROVED')next='DISBURSED';else return showToast(`${money(a.remaining_paise)} remains to be recovered automatically`);if(!['APPROVED','REJECTED','DISBURSED'].includes(next))return;let reference=null,note=null;if(next==='APPROVED'){const requested=Number(a.requested_amount_paise||a.amount_paise)/100,approved=Number(prompt(`Provider requested ₹${requested}. Enter the final agreed advance amount in ₹:`,requested));if(!approved||approved<=0)return;note=prompt('Required discussion/agreement note:')?.trim();if(!note)return showToast('A discussion note is required');try{await ZomealAPI.setAdvanceApprovedAmount(a.id,Math.round(approved*100),note);a.amount_paise=Math.round(approved*100)}catch(error){return showToast(error.message)}}else if(next==='DISBURSED'){reference=prompt(`Pay the full approved amount ${money(a.approved_amount_paise||a.amount_paise)}. Enter payment reference:`)?.trim();if(!reference)return showToast('Payment reference is required')}else{note=prompt('Rejection reason:')?.trim();if(!note)return showToast('A reason is required')}if(!confirm(`${next} advance of ${money(a.approved_amount_paise||a.amount_paise)} for ${a.provider_name}? Commission on this advance is 0%.`))return;try{await ZomealAPI.reviewAdvance(a.id,next,reference,note);showToast(`Advance marked ${next.toLowerCase()} · 0% commission`);await load()}catch(error){showToast(error.message)}}
const reconciliationStats=document.querySelector('#reconciliationStats'),exceptionHost=document.querySelector('#reconciliationExceptions'),journalHost=document.querySelector('#journalEntries');
function isoDay(value){return value.toISOString().slice(0,10)}
function initializeReconciliationDates(){const to=new Date(),from=new Date();from.setDate(to.getDate()-7);document.querySelector('#reconciliationFrom').value=isoDay(from);document.querySelector('#reconciliationTo').value=isoDay(to);document.querySelector('#externalOccurredAt').value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}
function renderReconciliation(data){reconciliationStats.innerHTML=`<article class="finance-stat"><span>Expected transactions</span><strong>${data.expected_count||0}</strong><small>${money(data.expected_amount_paise)} recorded</small></article><article class="finance-stat"><span>Matched</span><strong>${data.matched_count||0}</strong><small>Reference and amount agree</small></article><article class="finance-stat warning"><span>Exceptions</span><strong>${data.exception_count||0}</strong><small>Needs finance review</small></article><article class="finance-stat ${data.unbalanced_journal_count?'danger':''}"><span>Unbalanced journals</span><strong>${data.unbalanced_journal_count||0}</strong><small>Must remain zero</small></article>`;
 const exceptions=data.exceptions||[];exceptionHost.innerHTML=exceptions.length?`<h4>Reconciliation exceptions</h4><div class="table-scroll"><table class="ledger-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Expected</th><th>External</th><th>Status</th></tr></thead><tbody>${exceptions.map(x=>`<tr><td>${date(x.occurred_at)}</td><td>${x.transaction_type}</td><td><code>${x.reference||'Missing reference'}</code></td><td>${money(x.amount_paise)}</td><td>${x.external_amount==null?'—':money(x.external_amount)}</td><td><span class="status-pill rejected">${x.reconciliation_status.replaceAll('_',' ')}</span></td></tr>`).join('')}</tbody></table></div>`:'<div class="reconciliation-ok">✓ All expected transactions in this period are matched.</div>';
 const journals=data.journal_entries||[];journalHost.innerHTML=journals.length?`<div class="table-scroll"><table class="ledger-table"><thead><tr><th>Journal</th><th>Date</th><th>Event</th><th>Reference</th><th>Debit</th><th>Credit</th><th>Action</th></tr></thead><tbody>${journals.map(j=>`<tr data-journal="${j.id}"><td>#${j.journal_number}</td><td>${date(j.occurred_at)}</td><td>${j.event_kind.replaceAll('_',' ')}</td><td><code>${j.external_reference||'—'}</code></td><td>${money(j.debits)}</td><td>${money(j.credits)}</td><td><button class="review-payout reverse-journal">Reverse</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="finance-empty"><b>No journals in this period</b>Journals appear after real subscription, meal, payout, or advance events.</div>';
 journalHost.querySelectorAll('.reverse-journal').forEach(button=>button.onclick=()=>showReversalForm(button.closest('[data-journal]')))}
function showReversalForm(row){if(row.nextElementSibling?.classList.contains('reversal-row'))return;const formRow=document.createElement('tr');formRow.className='reversal-row';formRow.innerHTML='<td colspan="7"><form><label>Reason for audited reversal<input required minlength="8" placeholder="Explain the incorrect posting and supporting document"></label><button class="danger" type="button">Cancel</button><button class="primary" type="submit">Post reversal</button></form></td>';row.after(formRow);formRow.querySelector('.danger').onclick=()=>formRow.remove();formRow.querySelector('form').onsubmit=async event=>{event.preventDefault();const reason=formRow.querySelector('input').value.trim();if(reason.length<8)return showToast('Enter a clear reversal reason');if(!confirm('Post an immutable equal-and-opposite journal entry?'))return;try{await ZomealAPI.reverseFinanceJournal(row.dataset.journal,reason);showToast('Reversal journal posted');await loadReconciliation()}catch(error){showToast(error.message)}}}
async function loadReconciliation(){if(!ZomealAPI.configured){reconciliationStats.innerHTML='';exceptionHost.innerHTML='<div class="finance-empty"><b>Connect Supabase to reconcile</b>Reconciliation uses real bank, gateway, and Zomeal transaction records.</div>';journalHost.innerHTML='';return}reconciliationStats.innerHTML='<div class="finance-loader">Reconciling transactions…</div>';exceptionHost.innerHTML='';journalHost.innerHTML='';try{const data=await ZomealAPI.financeReconciliation(document.querySelector('#reconciliationFrom').value,document.querySelector('#reconciliationTo').value);renderReconciliation(data)}catch(error){reconciliationStats.innerHTML='';exceptionHost.innerHTML=`<div class="finance-empty"><b>Reconciliation is not available yet</b>${error.message}<br>Push the finance journal migration, then refresh.</div>`}}
document.querySelector('#payoutSearch').placeholder='Kitchen, phone or transaction ID';
document.querySelector('#refreshPayouts').onclick=load;document.querySelector('#backToPayouts').onclick=()=>navigate('payouts');document.querySelectorAll('#payoutFilters button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#payoutFilters button').forEach(x=>x.classList.toggle('active',x===b));status=b.dataset.status;render()});document.querySelector('#payoutSearch').oninput=e=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{search=e.target.value.trim();render()},350)};
document.querySelector('#refreshReconciliation').onclick=loadReconciliation;
document.querySelector('#externalTransactionForm').onsubmit=async event=>{event.preventDefault();const type=document.querySelector('#externalType').value,reference=document.querySelector('#externalReference').value.trim(),amount=Number(document.querySelector('#externalAmount').value),occurred=document.querySelector('#externalOccurredAt').value,note=document.querySelector('#externalNote').value.trim()||null;if(!reference||!amount||amount<=0||!occurred)return showToast('Reference, positive amount, and date are required');try{await ZomealAPI.recordExternalTransaction(type,reference,Math.round(amount*100),new Date(occurred).toISOString(),'SETTLED',note);showToast('External transaction recorded');event.target.reset();document.querySelector('#externalOccurredAt').value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);await loadReconciliation()}catch(error){showToast(error.message)}};
document.querySelector('#saveHoldHours').onclick=async()=>{const hours=Number(document.querySelector('#holdHours').value);if(!Number.isInteger(hours)||hours<0||hours>720)return showToast('Enter 0 to 720 whole hours');try{await ZomealAPI.setPayoutHold(hours);showToast(`New earnings will wait ${hours} hours`)}catch(error){showToast(error.message)}};
const allocateButton=document.createElement('button');allocateButton.className='edit-provider-button';allocateButton.textContent='＋ Allocate advance';document.querySelector('#advanceCount').before(allocateButton);allocateButton.onclick=async()=>{const provider=document.querySelector('#testProvider').value;if(!provider)return showToast('Choose an active provider in the finance controls first');const rupees=Number(prompt('Advance amount in ₹:'));if(!rupees||rupees<=0)return;const purpose=prompt('Purpose for this advance:')?.trim();if(!purpose)return;const reference=prompt('Payment reference (UPI/bank/cheque/cash receipt):')?.trim();if(!reference)return;const note=prompt('Internal admin note (optional):')?.trim()||null;if(!confirm(`Confirm ₹${rupees} was paid upfront and should be recovered from future earnings?`))return;try{await ZomealAPI.allocateAdvance(provider,Math.round(rupees*100),purpose,reference,note);showToast('Advance allocated and added to provider recovery balance');await load()}catch(error){showToast(error.message)}};
initializeReconciliationDates();
return{load:async()=>{await load();await loadReconciliation()},open};
})();
