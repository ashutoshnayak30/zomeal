(()=>{
 const V=window.SalesVisuals
 const names={Technology:['Engineering operations','Open bugs','Releases','Security incidents','Access requests'],Telecalling:['Calling desk','First calls','Follow-ups','Renewals','Sales handoffs'],Treasury:['Treasury controls','Release reviews','Transfer exceptions','Evidence checks']}
 const ru=n=>(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})
 const cards=items=>'<div class="ac-cards">'+items.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div>'
 function workload(rows,types,today,dept){
 const open=rows.filter(t=>t.status!=='Done')
 const n=fn=>open.filter(fn).length
 const days=t=>(Date.parse(t.due)-Date.parse(today))/86400000
 const counts=types.map(k=>n(t=>t.category===k))
 const states=['Done','Working','Review','Blocked','Open']
 return cards(types.map((k,i)=>[names[dept][i+1]||k,counts[i]]))+
 '<div class="sv">'+V.ring('Task status',states.map(s=>[s,rows.filter(t=>t.status===s).length]),'Includes completed tasks')+
 V.bars('Outstanding by type',types.map((k,i)=>[k,counts[i]]),'Not yet signed off')+
 V.bars('Upcoming deadlines',[['Overdue',n(t=>days(t)<0)],['Today',n(t=>!days(t))],['Next 7 days',n(t=>days(t)>0&&days(t)<=7)],['Later',n(t=>days(t)>7)]],'Outstanding tasks · IST')+'</div>'
 }
 window.ServiceDesks=(layout,dept,scope,today,visible,types,manage,owner)=>{
 const title=layout.querySelector('h1'),root=document.createElement('div')
 title.textContent=names[dept][0]+' · '+(manage?'Team':'My work')
 root.className='ac-board sd-board'
 title.after(root)
 root.innerHTML='<div data-extra></div><div class="ac-head"><strong>Outstanding work</strong><span>Charts follow staff, status and work type.</span></div><div data-work></div><article data-focus></article>'
 const extra=root.querySelector('[data-extra]'),focus=root.querySelector('[data-focus]')
 const render=kind=>{
 const rows=visible.filter(t=>!kind||t.category===kind)
 root.querySelector('[data-work]').innerHTML=workload(rows,types,today,dept)
 const queue=rows.filter(t=>t.status!=='Done').sort((a,b)=>a.due.localeCompare(b.due))
 focus.innerHTML='<div class="ac-head"><strong>Next up · '+queue.length+' outstanding</strong><button type="button">View task list ↓</button></div>'
 focus.querySelector('button').onclick=()=>layout.querySelector('#deskTasksTitle').scrollIntoView({block:'start'})
 for(const t of queue.slice(0,3)){
 const p=document.createElement('p')
 p.textContent=t.due+' · '+t.category+' · '+t.title+' · '+t.status
 if(t.due<today||t.status==='Blocked')p.className='sd-urgent'
 focus.append(p)
 }
 if(!queue.length)focus.append('No outstanding tasks in this selection.')
 }
 render('')
 for(const button of layout.querySelectorAll('[data-kind]'))button.addEventListener('click',()=>render(button.dataset.kind))
 const rpc=(service,op,args)=>window.ZomealAPI.businessDashboard.workspace(service,{op,args:{scope,...args}})
 async function overview(){
 if(dept==='Technology'){
 extra.innerHTML='<p>Track bug fixes, release sign-off, security incidents and access requests. Use case IDs only. Task updates do not deploy software or grant access.</p>'
 return
 }
 const calling=dept==='Telecalling'
 const launch=layout.querySelector(calling?'#openCRM':'#booksOpen')
 if(launch)layout.querySelector('nav strong').after(launch)
 extra.innerHTML='<div class="ac-head"><strong>'+(calling?'Call performance · '+today+' IST':manage?'Company bills · open across months':'My reimbursement balances')+'</strong><button type="button">'+(calling?'Leads & calls →':manage?'Company expenses →':'My reimbursements →')+'</button></div><div data-summary>Loading…</div>'
 extra.querySelector('button').onclick=()=>launch?.click()
 const box=extra.querySelector('[data-summary]')
 try{
 if(calling){
 const d=await rpc('sales_workspace','list',{department:dept,page:0,day:today})
 const people=(d.people??[]).filter(p=>!owner||p.id===owner)
 const sum=k=>people.reduce((s,p)=>s+Number(p[k]||0),0)
 box.innerHTML=cards([['Logged calls',sum('calls')],['Connected',sum('connected')],['Due now',sum('due')],['Verified wins',sum('wins')]])+'<small>Staff-reported calls · current follow-ups · independent of task status</small>'
 }else{
 const d=await rpc('company_workspace','board',{month:today.slice(0,7)+'-01'})
 const bills=d.bills||[],open=bills.filter(b=>b.decision==='Approved'&&b.amount>b.paid)
 const balance=xs=>ru(xs.reduce((s,b)=>s+b.amount-b.paid,0))
 box.innerHTML=cards([['Awaiting review',balance(bills.filter(b=>b.decision==='Pending'))],['Outstanding',balance(open)],['Overdue',balance(open.filter(b=>b.overdue))]])+'<small>Balances follow your expense permissions, not task filters. Task completion never releases funds.</small>'
 }
 }catch{box.textContent='Summary unavailable. Use Refresh to retry.'}
 }
 overview()
 }
})()
