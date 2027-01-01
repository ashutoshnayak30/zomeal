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
 let badgeTimer;
 let resumeCounts;
 function stopCounts(){
   clearInterval(badgeTimer);
   if(resumeCounts)document.removeEventListener('visibilitychange',resumeCounts);
 }
 const badge=(n,label='unfinished tasks')=>Number.isSafeInteger(n)&&n>0?
   '<span class="qa-count" title="'+label+'" aria-label="'+n+' '+label+'">'+n+'</span>':'';
 function setBadge(node,n,label){
   if(!node)return;
   node.querySelector('.qa-count')?.remove();
   node.insertAdjacentHTML('beforeend',badge(n,label));
 }
 function frame(title,content){
   stopCounts();
   el.innerHTML='<div class="desk-head"><strong>zomeal • '+esc(title)+'</strong><button id="deskSwitch">Switch position</button><button id="deskExit">Sign out</button></div>'+content;
   $('#deskExit').onclick=logout;
   if(session?.super)$('#deskSwitch').textContent='Admin overview';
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
 function home(){
   const links=[
     ['all','Departments & staff','M3 21V4h12v17M15 10h6v11M7 8h4M7 12h4M7 16h4'],
     ['ceoDesk','CEO Command Centre','M3 20h18M5 16v-5M12 16V4M19 16V8'],
     ['ceoPlan','Budget & runway','M3 6h18v14H3zM3 6l14-4v4M21 11h-6v4h6'],
     ['fundDesk','Investors & fundraising','M3 18l7-7 4 4 7-10M14 5h7v7'],
     ['legacy','Business administration','M3 7h18v13H3zM8 7V3h8v4M3 12h18M12 11v3'],

   ];
   const icon=path=>'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
   frame('Super administrator',`<div class="desk-layout sa">
     <nav class="desk-rail" aria-label="Administration"><small>WORKSPACE</small><strong aria-current="page">${icon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z')}Overview</strong>
     ${links.map(([id,title,path])=>'<button class="primary" id="'+id+'">'+icon(path)+title+'</button>').join('')}<button class="primary" id="discountDesk">Checkout discounts</button></nav>
     <section><div class="sa-title"><div><small>${new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:'Asia/Kolkata'}).format(new Date())} · IST</small><h1>Company overview</h1></div><button id="saRefresh">↻ Refresh</button></div>
     <div id="saData" aria-live="polite">Loading department activity…</div></section></div>`);
   $('#deskSwitch').hidden=true;
   const data=$('#saData'),refresh=$('#saRefresh');
   refresh.onclick=async()=>{
     refresh.disabled=true;
     try{
       const board=await rpc('board',{scope:null});
       if(!data.isConnected)return;
       const rows=[...(board.overview||[])].sort((a,b)=>b.overdue-a.overdue||b.blocked-a.blocked||b.total-a.total||a.department.localeCompare(b.department));
       if(!rows.length){data.textContent='No department totals available.';return}
       const sum=k=>rows.reduce((n,r)=>n+Number(r[k]||0),0);
       setBadge($('#all'),sum('total')-sum('done'));
       const pct=sum('total')?Math.round(100*sum('done')/sum('total')):0;
       data.innerHTML=`<div class="sa-stats">${['Total tasks','Completed','Blocked','Overdue'].map((v,i)=>'<article>'+v+'<b>'+sum(['total','done','blocked','overdue'][i])+'</b></article>').join('')}</div>
       <div class="sa-panel"><div class="sa-title"><div><h2>Department performance</h2><span>${rows.length} department${rows.length===1?"":"s"} · ${sum('total')?pct+'% complete':'No tasks assigned'}</span></div>
       <input type="search" id="saSearch" aria-label="Find department" placeholder="Find department"></div>
       <div class="sa-scroll"><table><thead><tr><th>Department</th><th>Total</th><th>Done</th><th>Blocked</th><th>Overdue</th><th>Completion</th></tr></thead><tbody></tbody></table></div></div>`;
       const draw=()=>{
         const q=$('#saSearch').value.trim().toLowerCase();
         const body=data.querySelector('tbody');
         body.innerHTML=rows.map((r,i)=>!r.department.toLowerCase().includes(q)?'':`<tr><td><button data-row="${i}">${esc(r.department)} ↗ ${badge(Number(r.total)-Number(r.done))}</button></td>${['total','done','blocked','overdue'].map(k=>'<td>'+esc(r[k])+'</td>').join('')}<td>${Number(r.total)?'<progress aria-label="Completion" max="'+Number(r.total)+'" value="'+Number(r.done)+'"></progress> '+Math.round(100*r.done/r.total)+'%':'—'}</td></tr>`).join('')||'<tr><td colspan="6">No matching departments</td></tr>';
         body.querySelectorAll('button').forEach(b=>b.onclick=()=>{department=rows[b.dataset.row].department;epoch++;render({...board,department})});
       };
       $('#saSearch').oninput=draw;draw();
     }catch{data.textContent='Department activity unavailable. Select Refresh to retry.'}
     finally{refresh.disabled=false}
   };
   refresh.onclick();
 }
 async function start(){
   const turn=++epoch;
   stopCounts();session=null;
   scope=null;department=filter=owner='';el.replaceChildren();
   try{
     const result=await rpc('session');
     if(turn!==epoch)return;
     session=result;
     if(!session.super&&!session.assignments.length)throw Error('No active position. Ask your administrator to assign one.');
   }catch(e){
     if(turn!==epoch)return;
     if(e.retrySession){
       expose();
       frame('Access check','<section class="desk-card"><p role="alert">Unable to verify your workspace. Check your connection and try again shortly.</p><button class="primary" id="sessionRetry">Retry access check</button></section>');
       $('#deskSwitch').hidden=true;
       $('#sessionRetry').onclick=()=>start().catch(error=>showToast(error.message));
       return;
     }
     window.ZomealAPI.logout();el.classList.add('hidden');document.querySelector('#login').classList.remove('hidden');throw e;
   }
   expose();
   if(session.super){
home();
     window.ZomealGuide.mount(el.querySelector('.desk-head'),null,true);
     $('#discountDesk').onclick=async()=>{
       const turn=++epoch;
       frame('Checkout discounts',`<form class="desk-card" id="feeForm">
       <h2>Checkout discounts</h2><p>Applies to new quotes only. Existing payments stay unchanged.</p>
       <fieldset disabled><legend>Discount percentage · 0–100</legend>
       <label>Platform · regular rate 1.5% <input name="pf" type="number" min="0" max="100" required></label>
       <label>Delivery · regular ₹99 per 30 days <input name="df" type="number" min="0" max="100" required></label>
       <p id="preview"></p><button class="primary">Locked during closed testing</button></fieldset>
       <p role="status">Loading…</p></form>`);
       const f=$('#feeForm'),set=f.querySelector('fieldset'),msg=f.querySelector('[role=status]');
       const preview=()=>{const p=Math.round(150*(100-f.pf.value)/100),d=99*(100-f.df.value);
         f.querySelector('#preview').textContent='₹2,400 · 30 days: platform ₹'+(24*p/100).toFixed(2)+' + delivery ₹'+(d/100).toFixed(2)+' → total ₹'+(2400+(24*p+d)/100).toFixed(2)};
       f.oninput=()=>{msg.textContent='Unsaved changes';preview()};
       async function sync(body){
         set.disabled=true;
         try{const r=await window.ZomealAPI.deskDiscounts(body);
           if(turn!==epoch)return;
           f.pf.value=r.customer_platform_fee.discount_pct??100;f.df.value=r.subscription_delivery_fee.discount_pct??100;
           preview();msg.textContent=body.platform_pct==null?'Current settings':'Saved';set.disabled=true;
         }catch(e){msg.textContent=e.message;if(body.platform_pct!=null)set.disabled=true}
       }
       f.onsubmit=e=>{e.preventDefault();sync({platform_pct:+f.pf.value,delivery_pct:+f.df.value})};
       await sync({});
     };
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
   const kitchenDesk=['Operations','Delivery'].includes(department);
   const labelFor=k=>kitchenDesk?({'Route coverage':'Kitchen delivery coverage','Rider issue':'Kitchen rider issue','Dispatch incident':'Kitchen dispatch incident','Delay':'Kitchen delivery delay'}[k]||k):k;
   const roster=members.filter(m=>m.department===department);
   const lookup=new Map(roster.map(m=>[m.id,m]));
   const team=roster.filter(m=>m.active&&!m.revoked);
   const options=team.filter(m=>d.super||m.assignable===true).map(m=>opt(m.id,m.email+' • '+m.title)).join('');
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
   ${kitchenDesk||["Sales","HR","Marketing","Customer support","Partner onboarding"].includes(department)?window.SalesVisuals.tasks(current,depts.find(x=>x.name===department).categories,d.manage,owner,labelFor):""}
   <progress max="${current.length||1}" value="${completed}"></progress>
   <p>${completed} of ${current.length} tasks complete • Deadlines in IST</p>
   <div class="desk-tools">${depts.find(x=>x.name===department).categories.map(k=>{
      const group=current.filter(t=>t.category===k);
      return '<button data-kind="'+esc(k)+'">'+esc(labelFor(k))+' · '+group.filter(t=>t.status==='Done').length+'/'+group.length+badge(group.filter(t=>t.status!=='Done').length)+'</button>';
   }).join('')}<button data-kind="">All work</button></div>
   ${d.manage?`<details open><summary>Assign work</summary>${options?`<form data-op="create">
    ${field('Work type','category',depts.find(x=>x.name===department).categories.map(k=>opt(k,labelFor(k))).join(''))}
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
     label.textContent=(labelFor(kind)||'All work')+' · '+visible.filter(t=>!kind||t.category===kind).length;
   });
   $('#deskTasks').innerHTML=visible.map(t=>{
     const m=lookup.get(t.member_id);
     const review=d.manage&&!m.mine&&t.status==='Review';
     return `<article class="desk-card">
      <small>${esc(labelFor(t.category))} • ${esc(m.email)} ${m.revoked?'(access revoked)':''}</small>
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
   const layout=document.createElement('div');
   layout.className='desk-layout';
   layout.innerHTML='<nav class="desk-rail" aria-label="Department tools"><small>WORKSPACE</small><strong aria-current="page">Overview</strong></nav><section><h1>'+esc(department)+' overview</h1></section>';
   const head=$('.desk-head');
   for(const node of [...el.children]){
     if(node===head)continue;
     layout.querySelector(node.matches('button.primary')?'nav':'section').append(node);
   }
   if(department==='Sales'){
     layout.classList.add('sv-sales');
     layout.querySelector('h1').textContent=d.manage?'Sales team overview':'My sales overview';
     const crm=$('#openCRM');if(crm){crm.textContent='Leads & calls →';layout.querySelector('nav strong').after(crm)}
   }
   if(department==='HR'){
     layout.classList.add('sv-sales');
     layout.querySelector('h1').textContent=d.manage?'HR team overview':'My HR work';
     const action=layout.querySelector('#hrOpen');if(action)layout.querySelector('nav strong').after(action);
   }
   if(department==='Customer support'){
     layout.classList.add('sv-sales');
     layout.querySelector('h1').textContent=d.manage?'Customer support overview':'My support overview';
     const action=layout.querySelector('#supportOpen');if(action)layout.querySelector('nav strong').after(action);
   }
   if(department==='Marketing'){
     layout.classList.add('sv-sales');
     layout.querySelector('h1').textContent=d.manage?'Marketing team overview':'My marketing overview';
     const action=layout.querySelector('#growthOpen');if(action)layout.querySelector('nav strong').after(action);
   }
   if(department==='Accounts')window.AccountsDesk(layout,scope,d.today,d.super||d.manage,current);
   if(department==='Quality & safety')window.SafetyDesk(layout,scope,d.today,d.super||d.manage);
   if(department==='Data & analytics')window.InsightsDesk(layout,scope,d.today);
   if(department==='Legal & compliance')window.LegalDesk(layout,scope,d.today);
   if(department==='Internal audit')window.AuditDesk(layout,scope,d.today);
   if(department==='Leadership')window.LeadershipDesk(layout,scope,d.today,current);
   if(['Technology','Telecalling','Treasury'].includes(department))window.ServiceDesks(layout,department,scope,d.today,visible,depts.find(x=>x.name===department).categories,d.manage,owner);
   if(department==='Partner onboarding')PartnerDesk.mount(layout,current,d.super,scope,async row=>{await admin();await openProviderDetail({id:row.id,type:'PROVIDER',name:row.display_name})});
   if(kitchenDesk)window.KitchenDesk.mount(layout,department,d.manage,current,d.today);
   el.append(layout);
   if(department==='Finance'&&d.manage){
     const title=layout.querySelector('h1');title.textContent=tab?.title==='CFO'?'CFO overview':'Finance overview';
     const report=document.createElement('div');report.className='fv-home';report.textContent='Loading monthly results…';title.after(report);
     layout.querySelector('nav strong').after($('#booksOpen'),$('#planOpen'));
     window.FinanceVisuals.home(report,scope,d.today);
   }
   const activeScope=scope,dept=department;
   const workCounts=items=>{
     const open=items.filter(t=>lookup.has(t.member_id)&&t.status!=='Done');
     setBadge(layout.querySelector('nav strong'),open.filter(t=>t.member_id===activeScope).length,'assigned to me');
     for(const button of layout.querySelectorAll('[data-kind]')){
       setBadge(button,open.filter(t=>(!owner||owner===t.member_id)&&(!button.dataset.kind||button.dataset.kind===t.category)).length);
     }
     const pending=open.filter(t=>t.status==='Review'&&t.member_id!==activeScope);
     if(d.manage)setBadge(layout.querySelector('h1'),pending.length,'awaiting review');
     for(const option of layout.querySelectorAll('select[name="owner"] option')){
       const n=open.filter(t=>!option.value||t.member_id===option.value).length;
       option.dataset.label??=option.textContent;
       option.textContent=option.dataset.label+(n?' 🔴 '+n:'');
     }
   };
   workCounts(tasks);
   window.ZomealGuide.mount(el.querySelector('.desk-head'),tab,d.super);
   let busyCounts=false;
   async function refreshCounts(poll){
     if(document.hidden||busyCounts||!layout.isConnected)return;
     busyCounts=true;
     const valid=()=>!el.classList.contains('hidden')&&layout.isConnected&&activeScope===scope&&department===dept;
     try{
       const board=poll?await rpc('board',{scope:activeScope}):d;
       if(!valid())return;
       if(poll){
         const latest=await rpc('session');
         if(!valid())return;
         const unchanged=latest.super===session.super&&(!activeScope||latest.assignments.some(a=>a.id===activeScope&&a.department===dept));
         if(!unchanged||board.manage!==d.manage){await start();return}
         workCounts(board.tasks||[]);
       }
       const msg=await ZomealAPI.businessDashboard.workspace('team_workspace',{op:'board',args:{scope:activeScope,department:dept,day:board.today,page:0,pending:'no'}});
       if(valid()){setBadge($('#teamOpen'),Number(msg.unread),'unread updates');$('#reloadDesk').removeAttribute('title')}
     }catch(err){if(valid()&&/access denied|not authorized|permission denied|no active position/i.test(err.message)){await start().catch(e=>showToast(e.message));return;}if(valid())$('#reloadDesk').title='Counts unavailable. Refresh to retry.'}
     finally{busyCounts=false}
   }
   refreshCounts(false);
   resumeCounts=()=>{if(!document.hidden)refreshCounts(true)};
   document.addEventListener('visibilitychange',resumeCounts);
   badgeTimer=setInterval(()=>refreshCounts(true),60000);
   $('#reloadDesk').onclick=load;
   $('#hrOpen').onclick=()=>{
     epoch++;
     frame(display,'<button id="backDesk">‹ Department work</button><div id="peopleHub"></div>');
     $('#backDesk').onclick=load;
     window.PeopleHub($('#peopleHub'),scope);
   };
   if(window.BikiBrief)window.BikiBrief($('#briefPreview'),scope,true,department==='Partner onboarding'&&d.manage?data=>PartnerDesk.network(layout,data):kitchenDesk&&d.manage?data=>window.KitchenDesk.meals(layout,data):undefined);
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
