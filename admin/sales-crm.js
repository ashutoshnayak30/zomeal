window.SalesCRM=(root,department,scope)=>{
 const rpc=(op,args={})=>window.ZomealAPI.businessDashboard.workspace('sales_workspace',{op,args:{...args,scope,department}});
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const option=(v,l)=>'<option value="'+esc(v)+'">'+esc(l)+'</option>';
 const choices=a=>a.map(x=>option(x,x)).join('');
 const $=q=>root.querySelector(q);
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
 const date=x=>x?new Date(x).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}):'—';
 let turn=0,page=0,data,people,teamOptions,filters={day:today},busy=false;
 root.innerHTML=`<h2>${department} • Leads & calls</h2>
 <form id="metricsDay"><label>Activity day · IST<input name="day" type="date" required value="${today}" max="${today}"></label><button>Refresh</button></form>
 <p role="status"></p><div id="daily"></div><div id="newLead"></div>
 <form id="leadFilters"><input type="search" name="query" maxlength="100" placeholder="Name, phone, source or area" aria-label="Find lead">
 <select name="stage" aria-label="Lead stage">${option('','All stages')+choices(['New','Follow-up','Interested','Qualified','Review','Won','Lost','Do not call'])}</select>
 <select name="queue" aria-label="Queue">${option('','All leads')+option('due','Due now')+option('today','Follow-ups on selected day')+option('unassigned','Needs an owner')}</select>
 <select name="owner" aria-label="Owner" hidden></select><button class="primary">Search</button><button type="reset">Reset</button></form>
 <section id="crmDetail"></section><div id="leads"></div>`;
 const status=$('[role=status]');
 const msg=s=>{status.textContent=s;};
 async function load(success=''){
  const id=++turn;
  for(const x of ['#daily','#newLead','#crmDetail','#leads'])$(x).replaceChildren();
  msg('Loading leads…');
  try{
   const d=await rpc('list',{...filters,page});
   if(id!==turn||!root.isConnected)return;
   data=d;people=d.people||[];
   teamOptions=people.filter(p=>p.active).map(p=>option(p.id,p.email)).join('');
   render();msg(success);
   if(data.manager){
    try{
     const result=await window.ZomealAPI.businessDashboard.workspace('marketing_workspace',{op:'options',args:{scope}});
     if(id!==turn||!root.isConnected)return;
     const picker=$('#originCode');
     picker.innerHTML+= (result.options||[]).map(c=>option(c.code,c.code+' · '+c.title)).join('');
     picker.onchange=()=>{const source=picker.form.elements.source;source.value=picker.value?'Campaign:'+picker.value:'';source.readOnly=!!picker.value;};
    }catch{if(id===turn)msg('Campaign list unavailable. Enter a known Campaign:CODE or a regular source.');}
   }
  }catch(e){if(id===turn)msg(e.message);}
 }
 async function save(op,args,button){
  if(busy)return;
  busy=true;button.disabled=true;
  try{
   const response=await rpc(op,args);
   if(root.isConnected)await load(response.assigned?'Assigned '+response.assigned+' leads':'Saved • '+response.stage);
  }catch(e){msg(e.message);showToast(e.message);}
  finally{busy=false;button.disabled=false;}
 }
 const form=$('#leadFilters');
 form.onsubmit=e=>{
  e.preventDefault();page=0;
  filters={day:filters.day,...Object.fromEntries(new FormData(form))};
  if(!filters.owner)delete filters.owner;
  load();
 };
 form.onreset=()=>setTimeout(()=>form.requestSubmit(),0);
 $('#metricsDay').onsubmit=e=>{e.preventDefault();filters.day=e.target.elements.day.value;page=0;load()};
 function render(){
  const rows=data.rows||[],sum=k=>people.reduce((s,p)=>s+Number(p[k]||0),0);
  const who=id=>people.find(p=>p.id===id)?.email||'Unassigned';
  const f=form.elements.owner;f.hidden=!data.manager;
  f.innerHTML=option('','All staff')+people.map(p=>option(p.id,p.email)).join('');f.value=filters.owner||'';
  if(['Sales','Telecalling'].includes(department)){root.classList.add('sv-crm');$('h2').textContent=department+' CRM · '+(data.manager?'Team dashboard':'My dashboard')}
  $('#daily').innerHTML=`<div class="tx-summary">${[['Logged calls','calls'],['Connected','connected'],['Follow-ups made','followed'],['Verified wins','wins'],['Due now','due']].map(([label,key])=>'<article>'+label+'<strong>'+sum(key)+'</strong></article>').join('')}</div>
   ${["Sales","Telecalling"].includes(department)?window.SalesVisuals.calls(sum,people,data.manager):""}
   <p>Staff-reported calls and verified wins for ${esc(data.day)} IST. Open leads and due calls are current. Lead filters below do not change these totals.</p>
   <div class="desk-card"><h3>${data.manager?'Team activity':'My activity'} • ${data.unassigned} need assignment</h3>
   <table><thead><tr>${['Staff','Calls','Unique leads','Connected','Follow-ups','Wins','Open','Due now'].map(k=>'<th>'+k+'</th>').join('')}</tr></thead>
   <tbody>${people.map(p=>'<tr><td>'+esc(p.email)+(p.active?'':' · revoked')+'</td>'+['calls','unique_leads','connected','followed','wins','open','due'].map(k=>'<td>'+(p[k]||0)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
  if($('#svDue'))$('#svDue').onclick=()=>{form.elements.queue.value='due';form.elements.query.value=form.elements.stage.value=form.elements.owner.value='';form.requestSubmit();form.scrollIntoView({block:'start'})};
  if(data.manager)$('#newLead').innerHTML=`<details><summary>+ New lead</summary><form data-action="create">
   <label>Name or kitchen<input required name="name" minlength="2" maxlength="100"></label>
   <label>Indian mobile<input name="phone" type="tel" required maxlength="18"></label>
   <label>Area<input name="area" required minlength="2" maxlength="80"></label>
   <label>Campaign<select id="originCode">${option('','No campaign / direct')}</select></label>
   <label>Source<input name="source" required maxlength="60" placeholder="Referral, Instagram…"></label>
   <label>Type<select name="segment">${choices(['Kitchen','Customer','Corporate'])}</select></label>
   <label>Owner<select name="owner">${option('','Unassigned')+teamOptions}</select></label>
   <label><input required name="permission" value="yes" type="checkbox"> Contact permission checked</label><button class="primary">Add lead</button></form></details>`;
  $('#leads').innerHTML=`<h3>${data.total} matching leads</h3>
   ${data.manager?'<form data-action="assign"><label>Assign selected to <select name="owner" required>'+option('','Choose staff')+teamOptions+'</select></label><button>Assign selected</button></form>':''}
   <div class="desk-card"><table><thead><tr><th>Lead</th><th>Area / source</th><th>Owner</th><th>Stage</th><th>Next call · IST</th><th>Action</th></tr></thead><tbody>
   ${rows.map((r,i)=>`<tr><td>${data.manager&&!['Won','Lost','Review','Do not call'].includes(r.stage)?'<input type="checkbox" aria-label="Select lead" value="'+i+'"> ':''}${esc(r.name)}<br>${esc(r.phone)}</td>
   <td>${esc(r.area)} · ${esc(r.source)}<br>${esc(r.segment)}</td><td>${esc(who(r.owner_id))}</td>
   <td>${esc(r.stage)}</td><td>${r.next_at&&Date.parse(r.next_at)<=Date.now()?'Due • ':''}${date(r.next_at)}</td>
   <td><button data-index="${i}">Open</button></td></tr>`).join('')}
   </tbody></table></div>
   <button id="prev" ${page?'':'disabled'}>Previous</button> Page ${page+1} <button id="next" ${(page+1)*30>=data.total?'disabled':''}>Next</button>`;
  $('#prev').onclick=()=>{page--;load()};$('#next').onclick=()=>{page++;load()};
  root.querySelectorAll('[data-index]').forEach(b=>b.onclick=()=>open(rows[Number(b.dataset.index)]));
  root.querySelectorAll('form[data-action]').forEach(f=>f.onsubmit=e=>{
    e.preventDefault();const args=Object.fromEntries(new FormData(f));
    if(!args.owner)delete args.owner;
    if(f.dataset.action==='assign'){
     args.items=[...root.querySelectorAll('#leads input:checked')].map(x=>{const r=rows[Number(x.value)];return {id:r.id,version:r.version}});
     if(!args.items.length)return showToast('Select at least one lead');
     if(!confirm('Assign '+args.items.length+' leads to '+who(args.owner)+'?'))return;
    }
    save(f.dataset.action,args,f.querySelector('button'));
  });
 }
 async function open(r){
  const holder=$('#crmDetail');
  const active=!['Won','Lost','Review','Do not call'].includes(r.stage);
  const actions=[];
  if(scope&&r.owner_id===scope&&active){
    actions.push(['call','Log call']);
    if(['Interested','Qualified'].includes(r.stage))actions.push(['submit','Submit conversion']);
  }
  if(data.manager&&department==='Telecalling'&&r.stage==='Qualified')actions.push(['handoff','Send to Sales']);
  if(data.manager&&r.stage==='Review')actions.push(['approve','Verify conversion'],['return','Return to staff']);
  if(!['Won','Do not call'].includes(r.stage))actions.push(['stop','Do not call']);
  holder.innerHTML=`<article class="desk-card"><button id="closeLead">Close</button>
   <h3>${esc(r.name)} • ${esc(r.stage)}</h3><p>${esc(r.area)} / ${esc(r.source)} / ${esc(r.segment)} • Next: ${date(r.next_at)}</p>
   ${scope&&scope===r.owner_id&&active?'<a href="tel:+91'+esc(r.phone)+'">Call +91 '+esc(r.phone)+'</a>':''}
   ${actions.length?`<form><label>Action<select name="action">${actions.map(([v,k])=>option(v,k)).join('')}</select></label>
   <label>Outcome<select name="result">${choices(['No answer','Busy','Callback','Interested','Qualified','Not interested','Wrong number','Do not call'])}</select></label>
   <label>Next call · IST<input type="datetime-local" name="next"></label>
   <label>Notes / evidence ID<input name="note" maxlength="600" placeholder="No sensitive data"></label>
   <button class="primary">Save</button></form>`:''}
   <p>Opening the dialler does not log a call. Save only actual attempts. Conversions require independent review.</p>
   <h3>Recent activity · this department</h3><div id="timeline">Loading…</div></article>`;
  holder.scrollIntoView?.({block:'nearest'});
  $('#closeLead').onclick=()=>holder.replaceChildren();
  const editor=holder.querySelector('form');
  if(editor){
   const f=editor.elements;
   const adapt=()=>{
    const action=f.namedItem('action').value;
    f.result.parentElement.style.display=action==='call'?'':'none';
    const next=action==='return'||(action==='call'&&!['Wrong number','Not interested','Do not call'].includes(f.result.value));
    f.next.parentElement.style.display=next?'':'none';f.next.required=next;
    f.note.required=!['call','stop'].includes(action);
   };
   editor.onchange=adapt;adapt();
   editor.onsubmit=e=>{
    e.preventDefault();
    const action=f.namedItem('action').value;
    if((action==='stop'||(action==='call'&&f.result.value==='Do not call'))&&!confirm('Permanently suppress this number in CRM?'))return;
    if(action==='approve'&&!confirm('Verified supporting evidence? Count this lead as won?'))return;
    save(action,{id:r.id,version:r.version,note:f.note.value,result:f.result.value,next:f.next.required?f.next.value+'+05:30':null},editor.querySelector('button'));
   };
  }
  const timeline=$('#timeline');
  try{
   const events=(await rpc('history',{id:r.id})).items||[];
   timeline.innerHTML=events.map(x=>'<p>'+date(x.occurred_at)+' • '+esc(x.result)+' • '+esc(people.find(p=>p.id===x.member_id)?.email||'Team')+'<br>'+esc(x.note)+(x.next_at?' · Next: '+date(x.next_at):'')+'</p>').join('');
  }catch(e){timeline.textContent=e.message;}
 }
 load();
};
