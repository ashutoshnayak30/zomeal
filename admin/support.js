window.TicketHub=(root,scope)=>{
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const date=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
 const options=a=>a.map(x=>'<option>'+esc(x)+'</option>').join('');
 const rpc=(op,args={})=>ZomealAPI.businessDashboard.workspace('support_workspace',{op,args:{scope,mode:'Desk',...args}});
 let filters={},page=0,data,busy=false;
 const priorities=['Critical','High','Normal'];
 const grid=(heads,rows)=>'<div style="overflow:auto"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 async function run(fn){
  if(busy)return;busy=true;
  try{await fn()}catch(e){const p=document.createElement('p');p.setAttribute('role','alert');p.textContent=e.message;root.prepend(p);}
  finally{busy=false}
 }
 const staff=()=> (data.people||[]).map(m=>'<option value="'+m.id+'">'+esc(m.email)+(m.active?'':' · inactive')+'</option>').join('');
 async function list(){
  data=await rpc('list',{...filters,page});
  root.innerHTML=`<h2>Customer support</h2>
  <details><summary>Performance · all time by current owner</summary>
  <p>Elapsed minutes from creation, including waiting time. Reopened cases count as open. First response includes answered cases only.</p>
  ${grid(['Staff','Open','Overdue','Resolved','Avg first reply','Avg resolution','Rating / 5'],(data.people||[]).map(m=>[m.email,m.open,m.late,m.done,m.first,m.resolution,m.rating].map(esc)))}</details>
  <form aria-label="Ticket filters"><input aria-label="Search tickets" name="query" placeholder="Ticket #, subject or category">
  <select name="source"><option value="">Both apps</option>${options(['Customer','Partner'])}</select>
  <select name="state"><option value="">All tickets</option>${options(['Unassigned','Overdue','Open','Working','Waiting','Resolved'])}</select>
  <select name="priority"><option value="">All priorities</option>${options(priorities)}</select>
  <select name="owner"><option value="">All staff</option>${staff()}</select>
  <button class="primary">Refresh results</button></form>
  <div class="cs-focus"><button data-focus="Critical">Critical tickets</button><button data-focus="Overdue">Overdue</button><button data-focus="Unassigned">Unassigned</button><button data-focus="">Clear filters</button></div>
  ${SupportVisuals.queue(data,page)}
  <h3>Ticket queue</h3><p>${data.total} tickets · IST · Critical 2h / High 8h / Normal 24h</p>
  ${grid(['Ticket','Source','Status','Priority','Owner','Deadline','Resolution (min)'],(data.rows||[]).map(t=>[
  '<button data-case="'+t.id+'">#'+t.id+' · '+esc(t.subject)+'</button>',esc(t.source),esc(t.state),esc(t.priority),t.inactive?'Reassign':esc(t.assigned||'Unassigned'),(t.late?'Overdue · ':'')+date(t.due),esc(t.resolution)]))}
  <button data-page="-1" ${page?'':'disabled'}>Previous</button> <button data-page="1" ${(page+1)*25<data.total?'':'disabled'}>Next</button>`;
  root.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>{const v=b.dataset.focus;filters=!v?{}:v==='Critical'?{priority:v}:{state:v};page=0;run(list)});
  const form=root.querySelector('form');
  for(const [k,v] of Object.entries(filters))form.elements.namedItem(k).value=v;
  form.onsubmit=e=>{e.preventDefault();filters=Object.fromEntries([...new FormData(form)].filter(([,v])=>v));page=0;run(list)};
  root.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>run(()=>read(b.dataset.case)));
  root.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>run(()=>{page+=Number(b.dataset.page);return list()}));
 }
 async function read(id){
  const {case:t,messages}=await rpc('read',{id});
  root.innerHTML=`<button id="backCases">‹ Queue</button> <button id="reloadCase">Refresh ticket</button>
  <h2>#${id} · ${esc(t.subject)}</h2>
  ${SupportVisuals.detail(t,messages)}
  <p>${esc(t.source)} / ${esc(t.category)} · ${esc(t.priority)} · ${esc(t.state)} · Reopened ${t.reopened}</p>
  <p>Account: ${esc(t.account)} · Kitchen: ${esc(t.kitchen)} · Owner: ${esc(data.people?.find(x=>x.id===t.owner)?.email)}</p>
  <p>Created ${date(t.created)} · Due ${date(t.due)} · First reply ${date(t.first_reply)} · Resolved ${date(t.resolved)} IST</p>
  ${t.complaint?'<strong>Meal complaint '+esc(t.complaint)+' · Use meal review for evidence and refunds. Ticket resolution is separate.</strong>':''}
  <h3>Case details</h3><article class="desk-card">${esc(t.description)}</article>
  <h3>Conversation &amp; escalations</h3>
  ${(messages||[]).map(m=>'<article class="desk-card"><strong>'+esc(m.internal?'Internal · '+m.event:m.event)+'</strong> · '+esc(m.by)+' · '+date(m.sent)+'<p>'+esc(m.message)+'</p></article>').join('')}
  ${t.state==='Resolved'?'':(data.manager?`<form><select required name="owner"><option value="">Select employee</option>${data.people.filter(m=>m.active).map(m=>'<option value="'+m.id+'">'+esc(m.email)+'</option>').join('')}</select><button value="assign">Assign / reassign</button></form>
  <form><select name="priority">${options(priorities)}</select><input required name="message" placeholder="Internal reason"><button value="priority">Change priority</button></form>`:'')+
  `<form><textarea required minlength="3" maxlength="1800" name="message" placeholder="Private team note"></textarea><button value="note">Save private note</button><button value="escalate">Escalate to Critical</button></form>`+
  (t.owner?`<form><textarea required minlength="3" maxlength="1800" name="message" placeholder="Visible to requester"></textarea><button class="primary" value="reply">Reply</button><button value="wait">Ask for details</button><button value="resolve">Send resolution</button></form>`:'Assign a staff member before replying.')}`;
  const priority=root.querySelector('select[name="priority"]');if(priority)priority.value=t.priority;
  root.querySelector('#backCases').onclick=()=>run(list);
  root.querySelector('#reloadCase').onclick=()=>run(()=>read(id));
  root.querySelectorAll('form').forEach(f=>f.onsubmit=e=>{e.preventDefault();run(async()=>{
   await rpc(e.submitter.value,{id,version:t.version,...Object.fromEntries(new FormData(f))});await read(id);
  })});
 }
 return run(list);
};
