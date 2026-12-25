// A separate workspace: scoped staff never mount the legacy admin dashboard.
window.StaffDesk=(()=>{
 const el=document.createElement('section');
 el.id='staffDesk';el.className='hidden';document.body.append(el);
 const rpc=(op,args={})=>window.ZomealAPI.businessDashboard.workspace('staff_workspace',{op,args});
 const $=s=>el.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const opt=(v,label)=>'<option value="'+esc(v)+'">'+esc(label)+'</option>';
 const choices=items=>items.map(v=>opt(v,v)).join('');
 const field=(label,name,values)=>'<label>'+label+'<select required name="'+name+'">'+values+'</select></label>';
 const cta=s=>'<button class="primary">'+s+'</button>';
 let scope=null,department='',filter='',owner='',epoch=0,session;
 function logout(){epoch++;window.ZomealAPI.logout();location.replace(location.pathname);}
 function frame(title,content){
   el.innerHTML='<div class="desk-head"><strong>zomeal • '+esc(title)+'</strong><button id="deskSwitch">Switch position</button><button id="deskExit">Sign out</button></div>'+content;
   $('#deskExit').onclick=logout;
   $('#deskSwitch').onclick=()=>start().catch(e=>showToast(e.message));
 }
 function expose(){
   document.querySelector('#login').classList.add('hidden');
   document.querySelector('#dashboard').classList.add('hidden');
   el.classList.remove('hidden');
 }
 async function admin(){
   epoch++;el.replaceChildren();el.classList.add('hidden');
   document.querySelector('#login').classList.add('hidden');
   document.querySelector('#dashboard').classList.remove('hidden');
   if(!document.querySelector('#deskNav')){
     const btn=document.createElement('button');btn.id='deskNav';btn.textContent='Departments & work';
     btn.onclick=e=>{e.stopPropagation();scope=null;department=filter=owner='';expose();load();};
     document.querySelector('#nav [data-view=overview]').after(btn);
   }
   navigate('overview');
   await loadLiveQueue();
 }
 async function start(){
   const turn=++epoch;
   scope=null;department=filter=owner='';el.replaceChildren();
   try{
     const result=await rpc('session');
     if(turn!==epoch)return;
     session=result;
     if(!session.super&&!session.assignments.length)throw Error('No active position. Ask your administrator to assign one.');
   }catch(e){
     if(turn!==epoch)return;
     window.ZomealAPI.logout();el.classList.add('hidden');document.querySelector('#login').classList.remove('hidden');throw e;
   }
   expose();
   if(session.super){
     frame('Super administrator','<div class="desk-card"><h2>Choose workspace</h2><button class="primary" id="ceoDesk">CEO Command Centre</button> <button id="ceoPlan">Budget & runway</button> <button id="fundDesk">Investors & fundraising</button> <button id="all">All departments & staff</button> <button id="legacy">Business administration</button></div>');
     $('#all').onclick=load;$('#legacy').onclick=()=>admin().catch(e=>showToast(e.message));
     $('#fundDesk').onclick=()=>{epoch++;frame('Investors & fundraising','<div id="fundRoot"></div>');window.Investors($('#fundRoot'))};
     $('#ceoPlan').onclick=()=>{epoch++;frame('Budget & runway','<div id="planningRoot"></div>');window.PlanningDesk($('#planningRoot'),null)};
     $('#ceoDesk').onclick=()=>{
       epoch++;
       frame('CEO Command Centre','<div id="ceoRoot"></div>');
       window.CEOCommand($('#ceoRoot'));
     };
   }else{
     frame('Staff sign-in','<form class="desk-card"><h2>Choose your workspace</h2>'+
      field('Department','dept',choices([...new Set(session.assignments.map(a=>a.department))]))+
      field('Position','position','')+cta('Open dashboard')+'</form>');
     const form=$('form'),f=form.elements;
     f.dept.onchange=()=>{f.position.innerHTML=session.assignments.filter(a=>a.department===f.dept.value).map(a=>opt(a.id,a.title)).join('')};
     f.dept.onchange();
     form.onsubmit=e=>{e.preventDefault();scope=f.position.value;load()};
   }
   $('#deskSwitch').hidden=true;
 }
 async function load(){
   const turn=++epoch;
   frame('Work dashboard','<p>Loading assigned work…</p>');
   try{
     const data=await rpc('board',{scope});
     if(turn!==epoch)return;
     render(data);
   }catch(e){if(turn===epoch)frame('Access check','<p>'+esc(e.message)+'</p>');}
 }
 async function send(id){
   const response=await ZomealAPI.manageStaff('work_invite',{id});
   showToast(response.message);
 }
 function render(d){
   const members=d.members||[],tasks=d.tasks||[],depts=d.departments||[],positions=d.positions||[];
   department=d.department||department||depts[0].name;
   const roster=members.filter(m=>m.department===department);
   const lookup=new Map(roster.map(m=>[m.id,m]));
   const team=roster.filter(m=>m.active&&!m.revoked);
   const options=team.map(m=>opt(m.id,m.email+' • '+m.title)).join('');
   const current=tasks.filter(t=>lookup.has(t.member_id)&&(!owner||t.member_id===owner));
   const late=t=>t.status!=='Done'&&t.due<d.today;
   const completed=current.filter(t=>t.status==='Done').length;
   const tab=session.assignments.find(a=>a.id===scope);
   const display=department+' / '+(tab?.title||'Super administrator');
   frame(display,`
   <button class="primary" id="hrOpen">Attendance, leave & payroll</button>
   ${['Marketing','Finance'].includes(department)&&(department==='Marketing'||d.manage)?'<button class="primary" id="growthOpen">Marketing campaigns & ad spend</button>':''}
   <div id="briefPreview" aria-live="polite"></div>
   ${d.super||department==='Finance'&&d.manage?'<button class="primary" id="planOpen">Budget & runway</button>':''}
   <button class="primary" id="booksOpen">${d.super||d.manage&&['Finance','Accounts','Treasury'].includes(department)?'Company expenses':'My reimbursements'}</button>
   <button class="primary" id="briefOpen">BIKI · Daily intelligence</button>
   ${department==='Customer support'?'<button class="primary" id="supportOpen">Support tickets & response times</button>':''}
   <button class="primary" id="teamOpen">Messages, targets & incentives</button>
   ${['Sales','Telecalling'].includes(department)?'<button class="primary" id="openCRM">Open leads & call dashboard →</button>':''}
   <div class="desk-tools">${field('Department','dept',choices(depts.map(x=>x.name)))}
   ${d.manage?field('Staff member','owner',opt('','Whole department')+roster.map(m=>opt(m.id,m.email+' • '+m.title)).join('')):''}
   ${field('Status','filter',opt('','All tasks')+choices(['Open','Working','Blocked','Review','Done','Overdue']))}
   <button id="reloadDesk">Refresh</button></div>
   <div class="tx-summary">${[['Assigned',current.length],['Completed',completed],['In review',current.filter(t=>t.status==='Review').length],['Blocked',current.filter(t=>t.status==='Blocked').length],['Overdue',current.filter(late).length]].map(([key,n])=>'<article>'+key+'<strong>'+n+'</strong></article>').join('')}</div>
   <progress max="${current.length||1}" value="${completed}"></progress>
   <p>${completed} of ${current.length} tasks complete • Deadlines in IST</p>
   <div class="desk-tools">${depts.find(x=>x.name===department).categories.map(k=>{
      const group=current.filter(t=>t.category===k);
      return '<button data-kind="'+esc(k)+'">'+esc(k)+' · '+group.filter(t=>t.status==='Done').length+'/'+group.length+'</button>';
   }).join('')}<button data-kind="">All work</button></div>
   ${d.manage?`<details open><summary>Assign work</summary>${team.length?`<form data-op="create">
    ${field('Work type','category',choices(depts.find(x=>x.name===department).categories))}
    ${field('Assign to','member',options)}
    <label>Task or case ID<input required name="title" maxlength="150"></label>
    <label>Due<input type="date" required name="due" value="${esc(d.today)}"></label>${cta('Assign')}</form>`:'<p>Activate a staff position in this department first.</p>'}</details>`:''}
   <h2 id="deskTasksTitle">${d.manage?'Team work':'My work'}</h2>
   <p>Use case IDs, not private details. Completing work never releases a payment or modifies a customer account.</p>
   <div id="deskTasks"></div>
   ${d.overview?.length?`<details><summary>All departments • read-only progress</summary>
    <table><thead><tr><th>Department</th><th>Total</th><th>Done</th><th>Blocked</th><th>Overdue</th></tr></thead><tbody>
    ${d.overview.map(x=>'<tr>'+[x.department,x.total,x.done,x.blocked,x.overdue].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table></details>`:''}
   ${d.super&&d.legacy?.length?`<details><summary>Legacy access review • ${d.legacy.length} broad grants</summary>
   <p>Retain designated Super Admin recovery access. Review other grants and pending invites in Business administration → Admin users. Revoke broad access before assigning a department. Department revocation alone cannot remove a legacy grant.</p>
   ${d.legacy.map(row=>'<p>'+esc(row.email)+' • '+esc(row.role)+'</p>').join('')}</details>`:''}
   ${d.super?`<details open><summary>Positions & access • ${esc(department)}</summary>
   <form data-op="position"><label>New position<input required name="title" minlength="2" maxlength="70"></label>
   ${field('Access level','level',choices(['staff','manager','executive']))}${cta('Create position')}</form>
   <p>Staff see their work. Managers and executives manage their department. Cross-department reporting is an optional, read-only grant.</p>
   ${positions.some(p=>p.department===department)?`<form data-op="invite">
    ${field('Position','position',positions.filter(p=>p.department===department).map(p=>opt(p.id,p.title+' / '+p.level)).join(''))}
    <label>Work email<input type="email" required name="email"></label>
    <label><input type="checkbox" name="overview" value="true"> All-department totals</label>${cta('Invite staff')}</form>`:''}
   <p>Invites expire in 24 hours. For a six-digit email code, open /?staff-invite=1&work=1 on the admin site.</p>
   ${roster.filter(m=>!m.revoked).map(m=>`<div class="desk-tools"><b>${esc(m.email)}</b> ${esc(m.title)} • ${m.active?'Active':m.expired?'Expired':'Pending'} ${m.overview?'• Global totals':''}
    ${!m.active&&!m.expired?'<button data-send="'+esc(m.id)+'">Resend</button>':''}
    <button data-revoke="${esc(m.id)}">Revoke</button></div>`).join('')}</details>`:''}`);
   const visible=current.filter(t=>!filter||(filter==='Overdue'?late(t):t.status===filter));
   el.querySelectorAll('[data-kind]').forEach(button=>button.onclick=()=>{
     const kind=button.dataset.kind;
     el.querySelectorAll('[data-kind]').forEach(b=>b.classList.toggle('primary',b===button));
     el.querySelectorAll('#deskTasks article').forEach((a,i)=>{a.hidden=!!kind&&visible[i].category!==kind;});
     const label=$('#deskTasksTitle');
     label.textContent=(kind||'All work')+' · '+visible.filter(t=>!kind||t.category===kind).length;
   });
   $('#deskTasks').innerHTML=visible.map(t=>{
     const m=lookup.get(t.member_id);
     const review=d.manage&&!m.mine&&t.status==='Review';
     return `<article class="desk-card">
      <small>${esc(t.category)} • ${esc(m.email)} ${m.revoked?'(access revoked)':''}</small>
      <h3>${esc(t.title)}</h3><strong>${esc(t.status)} • ${late(t)?'Overdue':'Due'} ${esc(t.due)}</strong>
      <p>${esc(t.note)}</p>
      ${t.status==='Done'?'':`<form data-op="update" data-task="${esc(t.id)}">
      ${field('Next step','status',choices(review?['Done','Working','Blocked']:['Working','Blocked','Review']))}
      <label>Update or evidence ID<input name="note" value="${esc(t.note)}" maxlength="500"></label>${cta('Save update')}</form>
      ${d.manage&&options?`<form data-op="assign" data-task="${esc(t.id)}">${field('Move to','member',options)}<button>Reassign & reopen</button></form>`:''}`}
     </article>`;
   }).join('')||'<p>No tasks match this view.</p>';
   for(const [key,val] of Object.entries({dept:department,owner,filter})){
     const field=$('.desk-tools [name='+key+']');if(!field)continue;
     field.value=val;field.onchange=()=>{
       if(key==='dept'){department=field.value;owner=filter='';}
       if(key==='filter')filter=field.value;
       if(key==='owner')owner=field.value;
       render(d);
     };
   }
   $('#reloadDesk').onclick=load;
   $('#hrOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="peopleHub"></div>');
     $('#backDesk').onclick=load;
     window.PeopleHub($('#peopleHub'),scope);
   };
   if(window.BikiBrief)window.BikiBrief($('#briefPreview'),scope,true);
   if($('#planOpen'))$('#planOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="planningRoot"></div>');
     $('#backDesk').onclick=load;
     window.PlanningDesk($('#planningRoot'),scope);
   };
   $('#booksOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="books"></div>');
     $('#backDesk').onclick=load;
     window.CompanyDesk($('#books'),scope);
   };
   $('#briefOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="briefHub"></div>');
     $('#backDesk').onclick=load;
     window.BikiBrief($('#briefHub'),scope);
   };
   if($('#growthOpen'))$('#growthOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="growthHub"></div>');
     $('#backDesk').onclick=load;
     window.GrowthHub($('#growthHub'),scope);
   };
   if($('#supportOpen'))$('#supportOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="ticketHub"></div>');
     $('#backDesk').onclick=load;
     window.TicketHub($('#ticketHub'),scope);
   };
   $('#teamOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="teamHub"></div>');
     $('#backDesk').onclick=load;
     window.TeamHub($('#teamHub'),{department,scope,roster,tasks:tasks.filter(t=>lookup.has(t.member_id)),manage:d.manage,super:d.super,today:d.today});
   };
   if($('#openCRM'))$('#openCRM').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="crm"></div>');
     $('#backDesk').onclick=load;
     window.SalesCRM($('#crm'),department,scope);
   };
   async function save(button,op,args){
     const turn=epoch;button.disabled=true;
     try{
       const response=await rpc(op,{...args,scope});
       if(op==='invite')await send(response.id);
       else showToast('Saved');
     }catch(err){showToast(err.message);}
     finally{if(turn===epoch)await load();}
   }
   el.querySelectorAll('form[data-op]').forEach(form=>form.onsubmit=e=>{
     e.preventDefault();
     const args=Object.fromEntries(new FormData(form)),task=visible.find(t=>t.id===form.dataset.task);
     if(task)Object.assign(args,{id:task.id,version:task.version});
     if(args.overview&&!confirm('Give this person read-only progress totals for every department?'))return;
     if(form.dataset.op==='assign'&&!confirm('Reopen and reassign this task?'))return;
     save(form.querySelector('button'),form.dataset.op,{...args,department});
   });
   el.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=()=>{
     if(confirm('Revoke this position immediately? Other assigned positions remain active.'))save(b,'revoke',{member:b.dataset.revoke});
   });
   el.querySelectorAll('[data-send]').forEach(b=>b.onclick=()=>send(b.dataset.send).catch(e=>showToast(e.message)));
 }
 return {start};
})();
