window.TeamHub=(root,ctx)=>{
 const {department,scope,roster,tasks,manage,today}=ctx;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const option=(v,t=v)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
 const person=id=>esc(roster.find(m=>m.id===id)?.email||'Former employee');
 const metrics=['Tasks'];
 if(['Sales','Telecalling'].includes(department))metrics.push('Calls','Connected','Follow-ups','Conversions');
 let day=today,page=0,member='',pending=false,busy=false;
 const rpc=(op,fields={})=>ZomealAPI.businessDashboard.workspace('team_workspace',{op,args:{...fields,scope,department}});
 const input='<input required name="body" maxlength="800" placeholder="Message • no private data">';
 const money=n=>'₹'+n.toLocaleString('en-IN');
 function goal(g){
  const reached=g.actual>=g.quota, closed=g.ends<today;
  const review=reached&&closed&&g.bonus&&!g.decision;
  const status=g.decision||(!closed?(reached?'Reached':'In progress'):!reached?'Missed':g.bonus?'Awaiting review':'Achieved');
  return `<article class="desk-card"><strong>${person(g.member_id)} · ${esc(g.metric)} · ${esc(g.cadence)}</strong>
   <p>${esc(g.starts)} – ${esc(g.ends)} · ${g.actual} / ${g.quota} (${Math.floor(g.actual*100/g.quota)}%)</p>
   <progress max="${g.quota}" value="${Math.min(g.actual,g.quota)}"></progress>
   <p>${status} · ${money(g.bonus)} incentive · ${esc(g.reason)}</p>
   ${manage&&review?`<form data-id="${g.id}"><input name="body" required minlength="3" maxlength="300" placeholder="Review reason">
   <button value="Approved">Approve incentive</button><button value="Declined">Decline</button></form>`:''}</article>`;
 }
 function render(d){
  const rows=(d.goals||[]).filter(g=>!member||member===g.member_id);
  const team=roster.filter(m=>m.active&&!m.revoked&&!m.mine);
  root.innerHTML=`<form data-op="filter" class="desk-tools">
   <label>Period containing (IST)<input name="day" type="date" required value="${esc(day)}"></label>
   ${manage?'<label>Employee<select name="member">'+option('','Everyone')+roster.map(m=>option(m.id,m.email)).join('')+'</select></label>':''}
   <label><input type="checkbox" name="pending" ${pending?'checked':''}> Include earlier pending reviews</label>
   <button>Refresh</button></form>
   <h2>Performance · ${rows.filter(g=>g.actual>=g.quota).length} / ${rows.length} targets reached</h2>
   <p>Approved incentives: ${money(rows.reduce((n,g)=>n+(g.decision==='Approved'?g.bonus:0),0))} · Not payroll. Each target earns separately.</p>
   ${manage&&team.length?`<details><summary>Set employee target</summary>
   <p>Weeks start Monday. Includes earlier work in the same period. Targets are fixed once saved. Another manager or Super Admin reviews earned bonuses after close.</p>
   <form data-op="set"><label>Employee<select name="member">${team.map(m=>option(m.id,m.email+' · '+m.title)).join('')}</select></label>
   <label>Metric<select name="metric">${metrics.map(x=>option(x)).join('')}</select></label>
   <label>Period<select name="cadence">${['Daily','Weekly','Monthly'].map(x=>option(x)).join('')}</select></label>
   <label>Date within period<input required type="date" name="day" value="${day}"></label>
   <label>Target<input required type="number" name="quota" min="1" max="1000000"></label>
   <label>Bonus ₹<input required type="number" name="bonus" value="0" min="0" max="1000000"></label>
   <button class="primary">Set target</button></form></details>`:''}
   <p>Tasks count after sign-off. Calls are staff-reported. Conversions require verification.</p>
   ${rows.map(goal).join('')||'No targets for this selection.'}
   <h2>Inbox · ${d.unread} unread</h2>
   ${manage?`<form data-op="announce"><label>Announcement ${input}</label>
   ${ctx.super?'<label><input type="checkbox" name="all" value="yes"> All departments</label>':''}<button>Publish</button></form>`:''}
   ${tasks.length?`<form data-op="comment"><label>Task<select name="id">${tasks.map(t=>option(t.id,t.title+' · '+t.due)).join('')}</select></label>${input}<button>Comment</button></form>`:''}
   ${(d.posts||[]).map(p=>`<article class="desk-card"><strong>${esc(p.title||(p.recipient?'Target · '+roster.find(m=>m.id===p.recipient)?.email:p.department||'Company'))}</strong>
   <p>${esc(p.body)}</p><small>${esc(p.sender)} · ${new Date(p.posted).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST
   ${p.acknowledgements!=null?' · Acknowledged: '+p.acknowledgements:''}</small>
   ${p.seen?' · Read':'<button data-ack="'+p.id+'">Acknowledge</button>'}</article>`).join('')||'No updates yet.'}
   <button data-step="-1" ${page?'':'disabled'}>Newer</button><button data-step="1" ${(page+1)*50<d.total?'':'disabled'}>Older</button>`;

  if(manage)root.querySelector('[data-op="filter"] select').value=member;
  root.querySelectorAll('form').forEach(f=>f.onsubmit=e=>{
   e.preventDefault();if(busy)return;
   const fields=Object.fromEntries(new FormData(f));
   if(f.dataset.op==='filter'){day=fields.day;member=fields.member||'';pending=!!fields.pending;return load();}
   if(f.dataset.id)fields.id=f.dataset.id;
   load(f.dataset.op||e.submitter.value,fields);
  });
  root.querySelectorAll('[data-ack]').forEach(b=>b.onclick=()=>load('ack',{id:b.dataset.ack}));
  root.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{if(!busy){page+=Number(b.dataset.step);load();}});
 }
 async function load(op,fields){
  if(busy)return;busy=true;
  try{
   if(op){
    await rpc(op,fields);
    if(op==='set'){day=fields.day;member=fields.member;}
    if(op!=='ack')page=0;
   }
   render(await rpc('board',{day,page,pending:pending?'yes':'no'}));
  }catch(e){
   root.querySelector('[role="alert"]')?.remove();
   const alert=document.createElement('p');
   alert.setAttribute('role','alert');
   alert.textContent=e.message+' • Refresh to confirm the latest status before retrying.';
   root.prepend(alert);
   alert.scrollIntoView?.({block:'nearest'});
  }
  finally{busy=false;}
 }
 return load();
};
