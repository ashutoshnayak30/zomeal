(()=>{
 const jobs={
 'Accounts':'Match a settlement to its payment reference',
 'Customer support':'Check the oldest unanswered ticket',
 'Data & analytics':'Compare repeat customers across two months',
 Delivery:'Confirm a delayed delivery with the kitchen’s delivery contact',
 Finance:'Check an expense against its receipt',
 HR:'Check a leave request against the shift calendar',
 'Internal audit':'Follow up on an open audit finding',
 Leadership:'Review overdue work with a department lead',
 'Legal & compliance':'Check the next FSSAI renewal date',
 Marketing:'Compare campaign spend with new leads',
 Operations:'Confirm packaging and dispatch readiness with the kitchen',
 'Partner onboarding':'Check kitchen photos and FSSAI documents separately',
 'Quality & safety':'Record a kitchen hygiene inspection',
 Sales:'Follow up with a kitchen lead',
 Technology:'Reproduce a reported issue in a test environment',
 Telecalling:'Record a call outcome and next follow-up',
 Treasury:'Check a payout against the approved register'
 }
 const seen=new Set()
 function mount(host,position,superAdmin=false){
   if(!host||host.querySelector('.zg-open')||(!superAdmin&&!position))return
   const {department:dept,title,level,id}=position||{}
   const lead=['executive','manager'].includes(level)
   const intern=/\bintern\b/i.test(title||'')
   const role=superAdmin?'Super administrator':title||level||'Team member'
   const task=jobs[dept]||'Check your first assignment'
   const steps=superAdmin?[
     ['Overview','Start with your teams','Company overview','17 departments','Select a department to see its work. Red counts flag unfinished tasks, not just new messages.'],
     ['Access','Set up a team','Departments & staff','Department → Position','Check the department and position before inviting staff. A staff assignment and an HR employee profile are separate.'],
     ['Work','Assign and review','Assign work','Review → Done','Choose an active teammate, category and due date. Check their evidence before marking work Done.'],
     ['Payroll','Find employee records','HR → Attendance, leave & payroll','Monthly salary','Select the employee and month. Only approved statements have Print / save PDF. Approval does not transfer money.']
   ]:[
     [dept,'Welcome to '+dept,'Example task',task,lead?'Start with team work. Check overdue tasks first, then choose who can take the next assignment.':intern?'Start with assigned work. Ask your supervisor what evidence they need before you begin.':'Look for assigned work on your department dashboard. Check the due date and open the task before you start.'],
     ['Work',lead?'Assign work to your team':'Update your assignment',lead?'Assign work':'Next step',lead?'Assign to → Due → Assign':'Working → Review',lead?'Choose an active teammate, category, task and due date. Review their update before marking Done.':'Choose Working, add a note or evidence ID and select Save update. Choose Review when ready for sign-off.'],
     ['Inbox','Keep your team informed','Messages, targets & incentives','Inbox',intern?'If you need help, choose Blocked and explain what you need from your supervisor. Check your inbox for replies.':'Use Blocked and Save update when something stops progress. Check your inbox for messages and follow-ups.'],
     ['Attendance','Record your shift','Attendance, leave & payroll','Check in today → Check out today','Check in when you start and out when you finish. Expand Attendance log to verify your times in IST. Ask HR to correct mistakes.'],
     ['Leave','Request time off','From → Through','Paid or Unpaid','Enter both dates, including your last day off. Add a reason and select Request leave. Check the decision before treating it as approved.'],
     ['Pay','Save your payslip','Monthly salary · Approved','Print / save PDF','Choose your month in Attendance, leave & payroll and load your records. Open the approved statement and save as PDF. '+(intern?'Ask HR whether your stipend is included.':'For missing records or payment questions, contact HR.')]
   ]
   let uid=''
   try{uid=JSON.parse(sessionStorage.getItem('zomeal_admin_session'))?.user?.id||''}catch{}
   const key='zomeal.guide.v1:'+JSON.stringify([uid,id||'super',role,dept,level])
   const open=document.createElement('button')
   open.className='zg-open';open.textContent='Quick guide';open.type='button';host.append(open)
   function show(){
     if(document.querySelector('dialog.zg'))return
     const d=document.createElement('dialog')
     d.className='zg';d.setAttribute('aria-labelledby','zg-heading')
     d.innerHTML='<header><b></b><button type="button">Skip tour</button></header><progress></progress><section aria-live="polite"><small></small><h2 id="zg-heading"></h2><article><i aria-hidden="true"></i><div><strong></strong><span></span></div></article><p></p></section><footer><button>Back</button><em></em><button>Next →</button></footer>'
     document.body.append(d)
     const q=s=>d.querySelector(s)
     let i=0
     q('b').textContent=role
     const draw=()=>{
       const [tag,name,label,value,text]=steps[i]
       q('small').textContent=tag
       q('h2').textContent=name
       q('strong').textContent=label
       q('span').textContent=value
       q('i').textContent=(superAdmin?['◎','＋','✓','₹']:['◎','✓','✉','◷','▦','₹'])[i]
       q('p').textContent=text
       q('progress').max=steps.length;q('progress').value=i+1
       q('em').textContent=(i+1)+' / '+steps.length
       q('footer button').disabled=i===0
       q('footer button:last-child').textContent=i===steps.length-1?'Finish':'Next →'
       if(!matchMedia('(prefers-reduced-motion: reduce)').matches)q('article').animate?.([{opacity:.3,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:260})
     }
     q('header button').onclick=()=>d.close()
     q('footer button').onclick=()=>{if(i){i--;draw()}}
     q('footer button:last-child').onclick=()=>{if(++i===steps.length)d.close();else draw()}
     d.onclose=()=>{seen.add(key);try{localStorage.setItem(key,'1')}catch{}d.remove();open.focus()}
     draw();d.showModal()
   }
   open.onclick=show
   try{if(localStorage.getItem(key))return}catch{}
   if(!seen.has(key))show()
 }
 window.ZomealGuide={mount,jobs}
})()
