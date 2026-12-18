(() => {
 const api=window.ZomealAPI,nav=document.querySelector('#nav');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)/100);
 let sessionEpoch=0;
 const rpc=async payload=>{const epoch=sessionEpoch;const result=await api.businessDashboard.workspace('admin_demo_workspace',{payload});if(epoch!==sessionEpoch)throw Error('Session changed');return result;};
 const button=document.createElement('button');button.dataset.view='demo';button.textContent='◈ Demo workspace';nav.append(button);
 const view=document.createElement('section');view.id='demoView';view.className='view hidden';document.querySelector('#content').append(view);
 view.innerHTML=`<div class="workspace-head"><div><h2>Demo workspace</h2><p>Super Administrator only · controlled credits and isolated kitchen previews</p></div><button data-refresh>Refresh history</button></div>
 <p class="workspace-note">Wallet credits are spendable: using them can create real meal charges and provider earnings. No payment or revenue is recorded when issuing a credit. Provider previews are entirely separate from live business data.</p>
 <section class="panel demo-panel"><h3>Demo payments · No money moves</h3>
 <p>Simulated requests only. This never completes, cancels or debits a live payout.</p>
 <div data-simulator></div></section>
 <p data-message role="status" aria-live="polite"></p><div class="demo-grid">
 <section class="panel demo-panel"><h3>Customer wallet credit</h3><form data-lookup><label>Customer mobile number<input name="phone" type="tel" required placeholder="10-digit number or +91"></label><button>Find account</button></form><div data-account></div>
 <form data-credit hidden><label>Credit amount · ₹<input name="amount" type="number" min="1" max="50000" step="0.01" required></label><label>Internal reason (not shown in app)<input name="reason" minlength="10" maxlength="500" required placeholder="Demo walkthrough with customer"></label><p>App description: <b>Wallet credit</b>. Meal schedules and paused plans remain unchanged.</p><button>Add wallet credit</button></form></section>
 <section class="panel demo-panel"><h3>Provider sample customers</h3><form data-provider><label>Kitchen<select name="provider" required><option value="">Choose provider</option></select></label><label>Sample customers<input name="count" type="number" min="1" max="100" value="10" required></label><div class="demo-grid"><label>Demo lunch price · ₹<input name="lunch" type="number" min="1" max="1000" step="0.01" value="65" required></label><label>Demo dinner price · ₹<input name="dinner" type="number" min="1" max="1000" step="0.01" value="55" required></label></div><p>Illustrative prices, not live menu prices. Each sample customer has lunch and dinner. Expires after 7 days. The updated provider app shows an “Open demo” card; live orders stay untouched.</p><button>Enable / replace demo</button></form></section></div>
 <section class="panel demo-panel"><h3>Wallet credit audit · latest 100</h3><p>Reverse subtracts the original credit from the current wallet, even if funds were later topped up. It never deletes history or reverses meals. If balance is insufficient, reconcile manually.</p><div data-credits class="workspace-table"></div></section>
 <section class="panel demo-panel"><h3>Provider demo sessions · latest 100</h3><div data-sessions class="workspace-table"></div></section>`;
 const msg=view.querySelector('[data-message]'),lookup=view.querySelector('[data-lookup]'),cf=view.querySelector('[data-credit]'),pf=view.querySelector('[data-provider]');let account=null,requestId=null,busy=false,generation=0;
 const amount=value=>{if(!/^\d+(\.\d{1,2})?$/.test(value))throw Error('Use an amount with at most two decimal places');return Math.round(Number(value)*100);};
 function lock(value){busy=value;view.querySelectorAll('button,input,select').forEach(el=>el.disabled=value);}
 async function operation(fn){if(busy)return;const epoch=sessionEpoch;lock(true);msg.textContent='Working…';try{await fn();}catch(e){if(epoch===sessionEpoch)msg.textContent=e.message;}finally{lock(false);}}
 const sandbox=view.querySelector('[data-simulator]');
 const simulate=payload=>api.businessDashboard.workspace('admin_payment_simulator',{payload});
 async function loadRuns(g){
  try{
   const data=await simulate({action:'list'});
   if(g!==generation)return;
   sandbox.replaceChildren();
   for(const a of data.accounts||[]){
    const box=document.createElement('section');sandbox.append(box);
    const current=(a.runs||[]).find(r=>!['PAID','CANCELLED'].includes(r.status));
    box.innerHTML='<h4>'+esc(a.name)+'</h4>';
    if(!a.active){box.append('Enable a provider demo session below to start.');continue}
    const next={PENDING:'APPROVED',APPROVED:'PROCESSING',PROCESSING:'PAID'};
    const labels={PENDING:'Simulate approval',APPROVED:'Simulate processing',PROCESSING:'Simulate paid'};
    if(current){
     box.insertAdjacentHTML('beforeend','<p>DEMO · '+esc(current.status)+' · '+money(current.amount_paise)+' · '+esc(current.preferred_method)+'</p><button data-step="'+next[current.status]+'">'+labels[current.status]+'</button> <button data-step="CANCELLED">Cancel simulation</button>');
    }else{
     box.insertAdjacentHTML('beforeend','<label>Demo amount (₹1,000–₹1,00,000)<input type="number" min="1000" max="100000" step="0.01" value="1516.70"></label> <select aria-label="Demo method"><option>UPI</option><option value="BANK_TRANSFER">Bank transfer</option><option>CASH</option></select> <button data-step="PENDING">Start demo payout</button>');
    }
    for(const b of box.querySelectorAll('[data-step]'))b.onclick=()=>operation(async()=>{
     const action=b.dataset.step;
     const payload={provider_id:a.id,action,id:current?.id||crypto.randomUUID()};
     if(!current){payload.amount=amount(box.querySelector('input').value);payload.method=box.querySelector('select').value;
      if(payload.amount<100000||payload.amount>10000000)throw Error('Use ₹1,000 to ₹1,00,000');}
     const epoch=sessionEpoch;
     await simulate(payload);
     if(epoch!==sessionEpoch)return;
     await loadRuns(++generation);
     if(epoch===sessionEpoch)msg.textContent='Demo: '+action+' · No money sent.';
    });
    for(const r of a.runs||[]){
     if(r.status!=='PAID')continue;
     const detail=document.createElement('details');
     detail.innerHTML='<summary>DEMO · Paid · '+money(r.amount_paise)+' · View receipt</summary><p>Simulation only — no payment made. Not proof of transfer.</p><p>'+esc(a.name)+' · '+esc(r.preferred_method)+' · '+esc(new Date(r.paid_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))+' IST</p><p>'+esc(r.payment_reference)+'</p>';
     box.append(detail);
    }
   }
  }catch(e){if(g===generation)sandbox.textContent='Demo payments unavailable. Refresh to retry.';}
 }
 async function refresh(){const g=++generation;const d=await rpc({action:'list'});if(g!==generation)return;void loadRuns(g);view.querySelector('[data-credits]').innerHTML=d.credits.length?`<table><thead><tr><th>Customer</th><th>Credit</th><th>Current balance</th><th>Internal reason</th><th>State</th></tr></thead><tbody>${d.credits.map(c=>`<tr><td>${esc(c.full_name)}<br>${esc(c.phone)}</td><td>${money(c.amount_paise)}</td><td>${money(c.balance_paise)}</td><td>${esc(c.reason)}</td><td>${c.reversed_at?'Reversed':`<button data-reverse="${esc(c.id)}" data-amount="${c.amount_paise}" data-phone="${esc(c.phone)}">Reverse credit</button>`}</td></tr>`).join('')}</tbody></table>`:'No demo credits issued.';
 view.querySelector('[data-sessions]').innerHTML=d.providers.map(p=>`<div class="demo-session"><b>${esc(p.display_name)}</b><span>${p.sample_count} samples · ${p.enabled&&new Date(p.expires_at)>new Date()?'Enabled':'Inactive'} · expires ${esc(new Date(p.expires_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))} IST</span>${p.enabled?`<button data-disable="${esc(p.provider_id)}">Remove demo from app</button>`:''}</div>`).join('')||'No provider demos.';
 view.querySelectorAll('[data-reverse]').forEach(b=>b.onclick=()=>{if(confirm(`Subtract ${money(b.dataset.amount)} from ${b.dataset.phone}? Ledger history and orders are retained.`))operation(async()=>{await rpc({action:'reverse',id:b.dataset.reverse});await refresh();msg.textContent='Credit reversed. Ledger history preserved.';});});
 view.querySelectorAll('[data-disable]').forEach(b=>b.onclick=()=>operation(async()=>{await rpc({action:'provider_disable',provider_id:b.dataset.disable});await refresh();msg.textContent='Provider demo disabled. No live customers were removed.';}));}
 button.onclick=e=>{e.stopPropagation();document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));view.classList.remove('hidden');nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===button));document.querySelector('#pageTitle').textContent='Demo workspace';document.querySelector('#crumb').textContent='Demo workspace';operation(async()=>{await refresh();const epoch=sessionEpoch;const rows=await api.providers();if(epoch!==sessionEpoch)return;pf.elements.provider.innerHTML='<option value="">Choose provider</option>'+rows.map(p=>`<option value="${esc(p.id)}">${esc(p.display_name)} · ${esc(p.id.slice(0,8))}</option>`).join('');msg.textContent='Ready. Only confirmed wallet credits change live balances.';});};
 lookup.elements.phone.oninput=()=>{account=null;requestId=null;cf.hidden=true;view.querySelector('[data-account]').textContent='';};
 lookup.onsubmit=e=>{e.preventDefault();operation(async()=>{account=null;cf.hidden=true;view.querySelector('[data-account]').textContent='';const data=await rpc({action:'lookup',phone:lookup.elements.phone.value});account=data;requestId=crypto.randomUUID();view.querySelector('[data-account]').textContent=`${data.name||'Customer'} · ${data.phone} · Wallet ${money(data.balance_paise)}`;cf.hidden=false;msg.textContent='Verify this account before crediting.';});};
 cf.onsubmit=e=>{e.preventDefault();if(!account||busy)return;let paise;try{paise=amount(cf.elements.amount.value);}catch(error){msg.textContent=error.message;return;}if(!confirm(`Add ${money(paise)} to ${account.name||'Customer'} (${account.phone}) as spendable wallet credit?`))return;operation(async()=>{const result=await rpc({action:'credit',phone:account.phone,customer_id:account.id,amount_paise:paise,reason:cf.elements.reason.value,request_id:requestId});account=null;cf.hidden=true;requestId=null;view.querySelector('[data-account]').textContent='';await refresh();msg.textContent=result.already_applied?'Request already processed; no duplicate credit added.':'Wallet credited. Refresh the customer app wallet.';});};
 pf.onsubmit=e=>{e.preventDefault();operation(async()=>{await rpc({action:'provider_enable',provider_id:pf.elements.provider.value,sample_count:Number(pf.elements.count.value),lunch_paise:amount(pf.elements.lunch.value),dinner_paise:amount(pf.elements.dinner.value)});await refresh();msg.textContent='Demo enabled for 7 days. Refresh provider Home and choose Open demo.';});};
 view.querySelector('[data-refresh]').onclick=()=>operation(async()=>{await refresh();msg.textContent='History refreshed.';});
 new MutationObserver(()=>{if(document.querySelector('#dashboard').classList.contains('hidden')){sandbox.replaceChildren();sessionEpoch++;generation++;account=null;requestId=null;cf.hidden=true;view.classList.add('hidden');msg.textContent='';lookup.reset();cf.reset();pf.reset();view.querySelector('[data-account]').textContent='';view.querySelector('[data-credits]').textContent='';view.querySelector('[data-sessions]').textContent='';}}).observe(document.querySelector('#dashboard'),{attributes:true,attributeFilter:['class']});
})();
