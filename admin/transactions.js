(() => {
 const $=s=>document.querySelector(s), nav=$('#nav'),dashboard=$('#dashboard');
 const gateway=nav.querySelector('[data-view="payment-register"]');
 const entry=document.createElement('button');
 entry.dataset.view='transactions';
 entry.innerHTML='<span>⇄</span> All transactions';
 nav.append(entry);
 if(gateway)gateway.innerHTML='<span>₹</span> Gateway orders';
 // Keep every original button, permission class and click listener.
 const buttons=[...nav.querySelectorAll('button')];
 nav.querySelectorAll('p').forEach(p=>p.remove());
 const groups=[
  ['Insights',['overview','business-report']],
  ['Finance',['transactions','payment-register','payouts','low-wallet']],
  ['People & kitchens',['accounts','directory','providers','changes','areas']],
  ['Growth',['leads','referrals','notifications','homeBannersNav']],
  ['Administration',['staff','audit','provider-cleanup','demo']]
 ];
 for(const [title,keys] of groups){
   const label=document.createElement('p');label.textContent=title;nav.append(label);
   for(const key of keys){
     const b=buttons.find(x=>x.dataset.view===key||x.id===key);
     if(b)nav.append(b);
   }
 }
 const rest=buttons.filter(b=>!groups.some(([,keys])=>keys.includes(b.dataset.view)||keys.includes(b.id)));
 if(rest.length){
   const label=document.createElement('p');label.textContent='Operations';nav.append(label,...rest);
 }
 function syncLabels(){
   for(const label of nav.querySelectorAll('p')){
     let next=label.nextElementSibling;
     while(next?.matches('button.hidden,button[hidden]'))next=next.nextElementSibling;
     label.hidden=!next?.matches('button');
   }
 }
 syncLabels();
 new MutationObserver(syncLabels).observe(nav,{subtree:true,attributes:true,attributeFilter:['class']});
 const types={customer:'Customer → Zomeal',payout:'Zomeal → Partner',cash:'Customer cash',advance:'Partner advance',wallet:'Customer wallet',earnings:'Partner ledger',bank:'Bank reconciliation'};
 const statuses='CAPTURED PAID DEPOSITED OFFSET POSTED PENDING APPROVED PROCESSING DISBURSED RECOVERED REJECTED CANCELLED FAILED REFUNDED PARTIALLY_REFUNDED CREATING CREATED AUTHORIZED SETTLED'.split(' ');
 const el=document.createElement('section');
 el.id='transactionsView';el.className='view hidden';
 el.innerHTML=`<form class="tx-tools panel">
 <label>From · IST<input type="date" name="start" required></label>
 <label>Through · IST<input type="date" name="end" required></label>
 <label>Category<select name="category"><option value="">All categories</option>${Object.entries(types).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
 <label>Status<select name="state"><option value="">All statuses</option>${statuses.map(v=>'<option value="'+v+'">'+v.replaceAll('_',' ').toLowerCase()+'</option>').join('')}</select></label>
 <label>Search<input type="search" name="query" maxlength="100" placeholder="Name, UTR or ID"></label>
 <button class="primary">Apply filters</button></form>
 <div class="tx-summary"></div>
 <div class="panel tx-panel"><div class="tx-head"><h3>Transaction history</h3><span role="status"></span><button type="button" disabled>Export page</button></div>
 <div class="tx-scroll"></div><div class="tx-pages"></div></div>
 <details class="tx-notes"><summary>How dates and amounts work</summary>
 <p>Dates use IST: capture, payment, cash review or advance disbursement time where available, otherwise creation or request time. Gateway amounts are original gross collections before refunds, not revenue. Paid payouts and disbursed advances count as outflows. Deposited cash counts once as incoming; offsets reduce partner dues without a bank transfer.</p>
 <p>Wallet entries, partner earnings and imported bank records are for reference only. A single payment can appear in multiple categories. Refund statuses do not specify the amount returned. Use bank reconciliation to verify actual transfers.</p></details>
 <dialog><form method="dialog"><button>Close</button></form><h3>Transaction details</h3><dl></dl></dialog>`;
 $('#content').append(el);
 const find=s=>el.querySelector(s),form=find('form'),f=form.elements,summary=find('.tx-summary'),status=find('[role=status]'),table=find('.tx-scroll'),pages=find('.tx-pages'),download=find('.tx-head button'),dialog=find('dialog');
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
 f.start.value=today.slice(0,8)+'01';f.end.value=today;
 const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(v/100);
 const date=v=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
 function node(parent,tag,value){
   const n=document.createElement(tag);n.textContent=value??'—';parent.append(n);return n;
 }
 let seq=0,rows=[];
 function clear(){
   rows=[];download.disabled=true;
   for(const area of [table,summary,pages,find('dl')])area.replaceChildren();
   if(dialog.open)dialog.close();
 }
 function inspect(r){
   const dl=find('dl');dl.replaceChildren();
   for(const [key,value] of Object.entries({'Category':types[r.kind],'Date · IST':date(r.posted),'Account':r.party,'Details':r.detail,'Amount':money(r.amount),'Status':r.status,'Reference':r.reference,'Record ID':r.id})){
     node(dl,'dt',key);node(dl,'dd',value);
   }
   dialog.showModal();
 }
 async function load(page,filters){
   const turn=++seq;clear();status.textContent='Loading…';
   try{
     const data=await window.ZomealAPI.businessDashboard.workspace('admin_transactions',{...filters,page_number:page});
     if(turn!==seq)return;
     rows=data.rows;download.disabled=!rows.length;
     for(const [label,value,hint] of [['Gross receipts',data.incoming,'Before refunds'],['Money paid out',data.outgoing,'Payouts + advances'],['Cash offsets',data.offsets,'No bank transfer']]){
       const a=node(summary,'article','');node(a,'span',label);node(a,'strong',money(value));node(a,'small',hint);
     }
     status.textContent=data.total?data.total+' records · filtered totals':'No matching transactions';
     if(!rows.length)return;
     const t=node(table,'table',''),head=t.createTHead().insertRow();
     for(const h of ['Date · IST','Category','Account','Reference','Status','Amount',''])node(head,'th',h);
     const body=t.createTBody();
     for(const r of rows){
       const tr=body.insertRow();
       node(tr,'td',date(r.posted));node(tr,'td',types[r.kind]);
       const party=node(tr,'td',r.party);node(party,'small',r.detail);
       node(tr,'td',r.reference||r.id);
       node(node(tr,'td',''),'span',r.status.replaceAll('_',' ')).className='tx-badge';
       node(tr,'td',money(r.amount));
       node(node(tr,'td',''),'button','View').onclick=()=>inspect(r);
     }
     const prev=node(pages,'button','Previous');prev.disabled=!page;prev.onclick=()=>load(page-1,filters);
     node(pages,'span',(page*50+1)+'–'+(page*50+rows.length)+' of '+data.total);
     const next=node(pages,'button','Next');next.disabled=(page+1)*50>=data.total;next.onclick=()=>load(page+1,filters);
   }catch(e){if(turn===seq){clear();status.textContent=e.message||'Unable to load transactions';}}
 }
 download.onclick=()=>{
   const csv=[['IST','Category','Account','Detail','Reference','Status','INR','ID'],...rows.map(r=>[date(r.posted),types[r.kind],r.party,r.detail,r.reference,r.status,(r.amount/100).toFixed(2),r.id])];
   const text=csv.map(line=>line.map((v,i)=>'"'+String(v??'').replace(/^\s*[=+@-]/,m=>i===6?m:"'"+m).replaceAll('"','""')+'"').join(',')).join('\r\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv'}));a.download='zomeal-transactions.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 };
 form.onsubmit=e=>{e.preventDefault();load(0,{target_from:f.start.value,target_to:f.end.value,category:f.category.value,state_filter:f.state.value,search_text:f.query.value.trim()});};
 entry.onclick=e=>{
   e.stopPropagation();document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
   buttons.forEach(b=>b.classList.toggle('active',b===entry));$('.sidebar').classList.remove('open');
   $('#pageTitle').textContent='All transactions';$('#crumb').textContent='Finance / Transactions';
   el.classList.remove('hidden');form.requestSubmit();
 };
 new MutationObserver(()=>{if(dashboard.classList.contains('hidden')){seq++;clear();form.reset();status.textContent='';f.start.value=today.slice(0,8)+'01';f.end.value=today;el.classList.add('hidden');}}).observe(dashboard,{attributes:true,attributeFilter:['class']});
})();
