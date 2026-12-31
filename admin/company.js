(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const rs=n=>n==null?'—':(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const api=(name,op,args)=>window.ZomealAPI.businessDashboard.workspace(name,{op,args});
 const table=(head,rows)=>'<div style="overflow:auto"><table><thead><tr>'+head.map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const tiles=items=>'<div class="tx-summary">'+items.map(([k,v])=>'<article>'+esc(k)+'<strong>'+esc(v)+'</strong></article>').join('')+'</div>';
 const csv=(name,rows)=>{
  const text=rows.map(r=>r.map(x=>{const s=String(x??'');return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
  const a=document.createElement('a');a.download='Zomeal-'+name+'.csv';a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 window.CompanyReport=async(root,scope,month)=>{
  root.textContent='Loading management accounts…';
  try{
   const {history}=await api('company_results','month',{scope,month});
   const h=history.at(-1);
   const fields=['commission','fees','revenue','overhead','payroll','advertising','gateway','costs','profit','receipts','bank_out','salary_paid','bills_paid','gross_burn','burn','pending','unmatched','unlinked_ads','duplicate_register'];
   const absent=['commission','fees','payroll','advertising','gateway','overhead','receipts','bank_out','salary_paid','bills_paid'].filter(k=>h[k]==null);
   root.innerHTML=`<h3>Management accounts · ${h.m.slice(0,7)}</h3>
   ${tiles([['Recorded operating result',h.has_activity?rs(h.profit):'—'],['Operating margin',h.revenue>0?(h.profit*100/h.revenue).toFixed(1)+'%':'—'],['Gross cash out',h.has_cash?rs(h.gross_burn):'—'],[h.burn<0?'Net cash generated':'Net cash burn',h.has_cash?rs(Math.abs(h.burn)):'—']])}
   ${FinanceVisuals.history(history)}
   <p>Operating result = commission after reversals + platform fees − approved overhead, gross salaries, ads and settled gateway fees. Not audited net profit. Excludes unentered costs and tax adjustments.</p>
   ${absent.length?'<p><strong>Missing entries treated as zero:</strong> '+absent.join(', ')+'. Results are provisional.</p>':''}
   <p>Pending approvals: ${rs(h.pending||0)} · Unmatched company payments: ${rs(h.unmatched||0)}</p>
   <p>Payroll awaiting approval: ${h.salary_reviews} · Ads without approved payment tracking: ${rs(h.unlinked_ads||0)} · Bank register excluded by reference: ${rs(h.duplicate_register||0)}</p>
   ${table(['Month','Revenue','Overhead','Payroll','Ads','Gateway','Result'],history.map(v=>[v.m.slice(0,7),...[v.revenue,v.overhead,v.payroll,v.advertising,v.gateway,v.has_activity?v.profit:null].map(rs)]))}
   <h3>Cash burn</h3>
   ${table(['Month','Settled in','Register out','Salary paid','Bills paid','Net burn'],history.map(v=>[v.m.slice(0,7),...[v.receipts,v.bank_out,v.salary_paid,v.bills_paid,v.has_cash?v.burn:null].map(rs)]))}
   <p>Negative burn means cash generated. Uses settled register entries and recorded payments, excluding register duplicates by exact reference. Includes partner settlements and customer collections, so cash movement is not profit.</p>
   <button>Export management accounts</button>`;
   root.querySelector('button').onclick=()=>csv('accounts-'+month,[['Month',...fields.map(k=>k+' INR')],...history.map(v=>[v.m,...fields.map(k=>v[k]==null||(!v.has_activity&&['profit','revenue','costs'].includes(k))||(!v.has_cash&&['burn','gross_burn'].includes(k))?'':v[k]/100)])]);
  }catch(e){root.textContent='Management accounts unavailable: '+e.message}
 };
 const categories=['Rent','Cloud & servers','Software','Travel','Utilities','Supplies','Professional services','Employer costs','Insurance','Maintenance','Other'];
 const input=(label,name,type='text',attr='required')=>`<label>${label}<input name="${name}" type="${type}" ${attr}></label>`;
 const opt=(v,t=v)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
 const select=(label,name,items)=>'<label>'+label+'<select required name="'+name+'">'+items+'</select></label>';
 const button=(op,label)=>'<button class="primary" value="'+op+'">'+label+'</button>';
 const amount=input('Amount ₹','amount','number','required step="0.01" min="0.01"');
 const reason=label=>input(label,'note','text','required minlength="3" maxlength="240"');
 const payment=input('Paid on','day','date')+input('Payment reference','ref')+amount;
 window.CompanyDesk=(root,scope)=>{
  let month,filter='',query='',busy=false;
  const rpc=(op,args={})=>api('company_workspace',op,{scope,month,...args});
  function render(d){
   month=d.month;
   const bills=d.bills||[],vendors=d.vendors||[],payments=d.transfers||[];
   const vendor=select('Vendor','vendor',opt('','Select vendor')+vendors.map(v=>opt(v.id,v.name+' · '+v.terms+' days')).join(''));
   const dept=select('Department','department',(d.departments||[]).map(x=>opt(x)).join(''));
   const expense=select('Category','category',categories.map(x=>opt(x)).join(''))+input('Incurred','day','date')+input('Invoice / receipt no.','ref')+amount+reason('Purpose and evidence reference');
   const open=bills.filter(b=>b.decision==='Approved'&&b.paid<b.amount);
   const sum=rows=>rows.reduce((a,b)=>a+b.amount-b.paid,0);
   const current=bills.filter(b=>b.decision==='Approved'&&b.incurred.slice(0,7)===month.slice(0,7)&&!b.ad);
   const breakdown=key=>[...new Set(current.map(b=>b[key]))].map(k=>[k,rs(current.filter(b=>b[key]===k).reduce((s,b)=>s+b.amount,0))]);
   root.innerHTML=`<h2>${d.books?'Company expenses':'My reimbursements'}</h2>
    <form>${input('Month · IST','month','month','required value="'+month.slice(0,7)+'"')}${button('filter','Refresh')}</form>
    ${tiles([['Awaiting review',rs(sum(bills.filter(b=>b.decision==='Pending')))],['Outstanding',rs(sum(open))],['Overdue',rs(sum(open.filter(b=>b.overdue)))],['Recurring due',bills.filter(b=>b.repeatDue).length]])}
    ${FinanceVisuals.expenses(bills,current,d.books,month)}
    <p>Includes open items across months. Use original invoice or receipt references. Do not enter payroll, payouts, ads or gateway fees as overhead.</p>
    <div class="fv-actions"><button type="button" id="fvJump">Expense register ↓</button><button type="button" id="fvClaim">Request reimbursement</button></div>
    <details id="fvRequest"><summary>Request reimbursement</summary><form>${d.books?dept:''}${expense}${button('claim','Submit claim')}</form></details>
    ${d.books?`<details><summary>Vendors · ${vendors.length}</summary>
     <form>${input('Vendor name','name')}${input('Vendor code','ref')}${input('Payment terms · days','terms','number','required min="0" max="365"')}${button('vendor','Add vendor')}</form>
     ${table(['Vendor','Code','Terms · days','Outstanding'],vendors.map(v=>[v.name,v.code,v.terms,rs(sum(open.filter(b=>b.vendor===v.id)))]))}</details>
     <details id="billForm"><summary>Record vendor invoice</summary><form>${vendor}${dept}${expense}
      ${input('Override due date','due','date','')}<label><input type="checkbox" name="repeat" value="yes"> Monthly reminder</label>
      ${button('bill','Submit invoice')}</form></details>
     ${d.ads?.length?`<details><summary>Link approved ad invoices · ${d.ads.length}</summary>
      <p>For payment tracking only. Marketing already counted this expense.</p>
      ${d.ads.map(a=>`<form data-ad="${a.id}"><strong>${esc(a.ref)} · ${a.day} · ${rs(a.amount)}</strong>${vendor}${reason('Invoice details')}${button('bill','Link invoice')}</form>`).join('')}</details>`:''}
     <details><summary>Overhead by category and department · selected month</summary>${table(['Category','Approved'],breakdown('category'))}${table(['Department','Approved'],breakdown('department'))}</details>
     <div id="results"></div>`:''}
    <h3 id="fvRegister">Expense register</h3>
    <div class="desk-tools"><input type="search" placeholder="Payee, category or reference" id="findBill">
    <select id="statusBill">${opt('','All entries')+['Pending','Approved','Rejected','Voided','Outstanding','Overdue',...(d.books?['Recurring','Unmatched']:[]),'Reimbursements'].map(x=>opt(x)).join('')}</select>
    <button id="exportBills">Export selection</button></div><div id="billList"></div>`;
   if(d.finance||d.canMatch)window.CompanyReport(root.querySelector('#results'),scope,month);
   root.querySelector('#fvJump').onclick=()=>root.querySelector('#fvRegister').scrollIntoView();
   root.querySelector('#fvClaim').onclick=()=>{const request=root.querySelector('#fvRequest');request.open=true;request.scrollIntoView()};
   const find=root.querySelector('#findBill'),state=root.querySelector('#statusBill'),list=root.querySelector('#billList');
   find.value=query;state.value=filter;
   function draw(){
    query=find.value;filter=state.value;
    const rows=bills.filter(b=>[b.payee,b.category,b.reference,b.department].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&(!filter||filter===b.decision||({Outstanding:open.includes(b),Overdue:b.overdue,Recurring:b.repeatDue,Unmatched:b.unmatched,Reimbursements:!b.vendor})[filter]));
    root.querySelector('#exportBills').onclick=()=>csv('expenses-'+month,[['Payee','Department','Category','Ref','Incurred','Due','INR','Status','Paid INR','Unmatched INR'],...rows.map(b=>[b.payee,b.department,b.category,b.reference,b.incurred,b.due,b.amount/100,b.decision,b.paid/100,b.unmatched/100])]);
    list.innerHTML=rows.map(b=>`<details><summary>${esc(b.payee)} · ${esc(b.reference)} · ${rs(b.amount)} · ${b.decision}${b.overdue?' · OVERDUE':''}${b.repeatDue?' · Recurring due':''}${b.paid===b.amount?' · Paid':''}${d.books&&b.unmatched?' · Unmatched':''}</summary>
     <p>${esc(b.department)} / ${esc(b.category)} · ${b.incurred} → Due ${b.due} · Paid ${rs(b.paid)} · ${b.vendor?'Vendor':'Staff claim'}</p>
     <p>${esc(b.description)} · ${esc(b.void_reason||b.reason||'')}</p>
     ${b.repeatDue?`<button type="button" data-copy="${b.id}">Prepare next invoice</button>`:''}
     ${b.repeat_monthly&&!b.stopped&&d.finance&&b.decision==='Approved'?'<form data-id="'+b.id+'">'+button('stop','Stop reminders')+'</form>':''}
     ${b.decision==='Pending'&&d.finance&&!b.mine?`<form data-id="${b.id}">${reason('Review reason')}${button('Approved','Approve')}${button('Rejected','Reject')}</form>`:''}
     ${b.decision==='Approved'&&!b.paid&&d.canVoid&&!b.mine?`<form data-id="${b.id}">${reason('Correction reason')}${button('void','Void unpaid bill')}</form>`:''}
     ${open.includes(b)&&d.canPay&&!b.mine&&b.independent?`<p>Record completed payment only · Balance ${rs(b.amount-b.paid)}</p><form data-id="${b.id}">${payment}${button('pay','Record payment')}</form>`:''}
     ${payments.filter(t=>t.bill===b.id).map(t=>`<p>${t.paid} · ${esc(t.utr)} · ${rs(t.amount)} · ${!d.books?'Payment recorded':t.checked?'Matched':'Awaiting bank match'}</p>
      ${!t.checked&&d.canMatch&&!t.mine&&(b.vendor||!b.mine)?'<form data-id="'+t.id+'">'+payment+reason('Statement line')+button('match','Reconcile')+'</form>':''}`).join('')}
    </details>`).join('')||'No matching records.';
   }
   find.oninput=state.onchange=draw;draw();
   root.onclick=e=>{
    if(!e.target.dataset.copy)return;
    const b=bills.find(v=>v.id===e.target.dataset.copy),box=root.querySelector('#billForm'),f=box.querySelector('form');
    f.reset();f.dataset.id=b.id;box.open=true;
    for(const k of ['department','vendor','category'])f.elements.namedItem(k).value=b[k];
    f.elements.amount.value=b.amount/100;f.elements.note.value=b.description;f.elements.repeat.disabled=true;
    f.elements.day.value=month.slice(0,8)+String(Math.min(+b.incurred.slice(-2),new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate())).padStart(2,'0');
    box.scrollIntoView?.();
   };
   root.onsubmit=e=>{
    e.preventDefault();if(busy)return;
    const op=e.submitter.value,f=e.target,args={...Object.fromEntries(new FormData(f)),...f.dataset};
    if(op==='filter'){month=args.month+'-01';return run()}
    if(!args.due)delete args.due;
    if(args.ad){
     const ad=d.ads.find(a=>a.id===args.ad);Object.assign(args,{ref:ad.ref,day:ad.day,amount:ad.amount/100});
    }
    if(['pay','void','stop','Approved','Rejected','match'].includes(op)&&!confirm('Confirm '+op+'? This updates the records only. No bank transfer will be made.'))return;
    run(op,args);
   };
  }
  async function run(op,args){
   busy=true;
   try{
    if(op)await rpc(op,args);
    render(await rpc('board'));
    if(op){const p=document.createElement('p');p.textContent='Saved · '+op;root.prepend(p)}
   }catch(e){
    root.querySelector('[role=alert]')?.remove();
    const p=document.createElement('p');p.setAttribute('role','alert');p.textContent=e.message;root.prepend(p);p.scrollIntoView?.();
   }finally{busy=false}
  }
  return run();
 };
})();
