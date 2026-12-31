window.PeopleHub=(root,scope)=>{
 let person,month,busy=false;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const rpc=(op,args={})=>ZomealAPI.businessDashboard.workspace('people_workspace',{op,args:{scope,person,month,...args}});
 const money=x=>Number(x).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const stamp=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
 const field=(label,name,type='text',v='',attr='required')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(v)}" ${attr}></label>`;
 const note=label=>field(label,'note','text','','required minlength="3" maxlength="300"');
 const btn=(op,t)=>`<button class="primary" value="${op}">${t}</button>`;
 const lines=o=>Object.entries(o).map(([k,v])=>`<div style="display:flex;justify-content:space-between;gap:1em"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');
 const amounts=p=>lines({Department:p.department,'Monthly rate':money(p.salary),Arrears:money(p.arrears),PF:money(p.manual.pf),ESI:money(p.manual.esi),'Professional tax':money(p.manual.pt),TDS:money(p.manual.tds),'Attendance days':p.attendance,'Payable days':p.days,'Unpaid days':p.unpaid,'Calendar adjustment (unpaid / outside employment)':money(p.earned-p.salary),'Earned salary':money(p.earned),'Approved incentives':money(p.bonus),'Allowances / adjustments':money(p.extra),'Other deductions':money(p.other),'Total deductions':money(p.deductions),'Net salary':money(p.net)})+
 p.changes.map(c=>'<p>Arrears · '+esc(c.period)+' · '+money(c.delta)+'</p>').join('')+p.incentives.map(i=>`<small>${esc(i.metric)} · ${esc(i.ends)} · ${money(i.amount)}</small><br>`).join('');
 const row=l=>`<article class="desk-card"><strong>${esc(l.employee||'')} ${esc(l.code)} · ${esc(l.kind)} · ${esc(l.state)}</strong>
 <p>${esc(l.starts)} – ${esc(l.ends)} · ${esc(l.reason)} ${esc(l.response)}</p>`;
 const extraPanels=(d,h,edit)=>{
  const kinds=['Offer letter','Experience letter','Employment certificate','HR record'];
  const date=field('Effective from','start','date',d.today);
  const labels=(d.calendar||[]).map(x=>'<tr><td>'+esc(x.day)+'</td><td>'+esc(x.holiday||(x.off?'Weekly off':x.opens?x.opens.slice(0,5)+' – '+x.closes.slice(0,5):'Unscheduled'))+'</td><td>'+esc(x.department)+'</td></tr>').join('');
  return `<details><summary>Shift calendar & holidays</summary>
   <p>IST · Scheduling only. Holidays and weekly offs do not change payroll automatically.</p>
   ${d.hr?'<form>'+field('Company holiday','start','date',d.today)+field('Holiday name','title')+btn('holiday','Save holiday')+'</form>':''}
   ${edit&&h.code?`<form>${date}<label>Cost department<select name="department">${(d.units||[]).map(u=>'<option>'+esc(u)+'</option>').join('')}</select></label>
    ${field('Start','opens','time','09:00')}${field('End','closes','time','18:00')}${field('Off days · 0 Sun to 6 Sat','off','text','0,6','pattern="[0-6](,[0-6])*"')}${btn('schedule','Save shift')}</form>`:''}
   <table><thead><tr><th>Date</th><th>Schedule</th><th>Department</th></tr></thead><tbody>${labels}</tbody></table></details>
   ${h.code?`<details><summary>Salary history</summary><p>Joining rate · ${money(h.salary)} · ${esc(h.joined)}</p>
   ${(d.rates||[]).map(r=>'<p>'+esc(r.effective)+' · '+money(r.amount)+' · '+esc(r.reason)+'</p>').join('')}
   ${edit?'<p>One revision per effective month. Prior approved months are adjusted in the next payroll.</p><form>'+field('Effective month','start','month',month.slice(0,7))+field('New monthly ₹','amount','number','','required step="0.01" min="0.01"')+note('Revision reason')+btn('rate','Save revision')+'</form>':''}</details>
   <details><summary>Employee documents · ${d.docs?.length||0}</summary>
   ${edit?`<form><select name="kind">${kinds.map(k=>'<option>'+k+'</option>').join('')}</select>
   ${field('Subject','title')}<textarea required name="body" rows="8" maxlength="6000"></textarea>${btn('doc','Issue document')}</form>
   <p>HR records stay private to HR. Letters are visible to the employee. Review all terms before issuing.</p>`:''}
   ${(d.docs||[]).map(x=>`<article class="desk-card"><div class="salarySlip"><strong>Zomeal · ${esc(x.kind)}</strong><p>${stamp(x.issued)} IST</p><h2>${esc(x.title)}</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(x.body)}</p><small>${esc(x.id)}</small></div><button data-print>Print / save PDF</button></article>`).join('')}</details>`:''}
   ${d.finance||d.hr?`<details><summary>Approved payroll by department · ${month.slice(0,7)}</summary>
   <p>Gross before employee deductions, excluding employer-side costs. Unallocated means no single cost department was found.</p>
   ${(d.expenses||[]).map(x=>'<article class="desk-card"><strong>'+esc(x.department)+' · '+x.employees+'</strong>'+lines({Gross:money(x.gross),Deductions:money(x.withheld),Net:money(x.net),Reconciled:money(x.matched)})+'</article>').join('')||'No approved payroll.'}</details>`:''}`;
 };
 const settlement=(p,d)=>{
  if(p.state!=='Approved')return '';
  const k=p.bank;
  const status=k?(k.matched_at?'Reconciled':'Recorded · awaiting match')+' · '+esc(k.utr)+' · '+esc(k.paid_on):'Payment not recorded';
  return '<p>'+status+(k?.statement_ref?' · Statement: '+esc(k.statement_ref):'')+'</p>'+(!d.finance||p.person===d.me||p.preparer===d.me||k?.matched_at||p.net<=0?'':k?.actor===d.me?'Another Finance reviewer must reconcile.':
   `<form data-id="${p.id}" data-person="${p.person}">${field('Payment date','start','date')}${field('Bank UTR','utr')}${field('Bank amount','amount','number','','required step="0.01" min="0.01"')}
   ${k?note('Statement line reference')+btn('match','Match bank entry'):btn('record','Record completed payment')}</form>`);
 };
 function draw(d){
  const h=d.profile||{},mine=person===d.me,edit=d.hr&&!mine;
  const shift=d.todayShift||(d.attendance||[]).find(t=>t.day===d.today);
  const used=(d.leave||[]).filter(l=>l.kind==='Paid'&&l.state==='Approved').reduce((s,l)=>s+1+(Date.parse(l.ends)-Date.parse(l.starts))/86400000,0);
  root.innerHTML=`<h2>${d.hr?'People & payroll':d.finance?'Payroll review':'My attendance & pay'}</h2><form class="hv-filter">
  ${d.hr?'<label>Employee<select name="person"><option value="'+d.me+'">My records</option>'+ (d.directory||[]).filter(m=>m.person!==d.me).map(m=>'<option value="'+m.person+'">'+esc(m.employee||m.email)+' · '+esc(m.code||m.email)+'</option>').join('')+'</select></label>':''}
  ${field('Month','month','month',month.slice(0,7))}${btn('filter','Load records')}</form>
  <nav class="hv-nav" aria-label="Jump to section">${h.code?'<button data-section="hvTime">Attendance</button><button data-section="hvLeave">Leave</button>':''}${d.hr?'<button data-section="hvQueue">Approvals</button>':''}<button data-section="hvPay">Payroll</button></nav>
  ${PeopleVisuals.overview(d,month,used)}
  ${extraPanels(d,h,edit)}
  ${edit?`<details ${h.code?'':'open'}><summary>Employment & monthly rate</summary>
   <p>Joining rate is fixed. Use Salary history to revise it. Ending employment does not revoke sign-in.</p>
   <form>${field('Employee code','code','text',h.code)}${field('Full name','employee','text',h.employee)}
   ${field('Joining date','start','date',h.joined)}${field('Last working day','end','date',h.last_day,'')}
   ${field('Monthly ₹','salary','number',h.salary,'required min="0.01" step="0.01"')}
   ${field('Paid days per calendar year','allowance','number',h.paid_days,'required min="0" max="366"')}${btn('profile','Save employee')}</form></details>`:''}
  ${h.code?`<h3>${esc(h.employee)} · ${esc(h.code)}</h3>
  <p>${money(d.rates?.find(r=>r.effective<=month)?.amount??h.salary)} / month · ${h.paid_days-used} paid leave days remaining in ${month.slice(0,4)}</p>
  <h3 id="hvTime">Attendance · IST</h3>
  ${mine?'<form>'+(shift?'Checked in: '+stamp(shift.arrival)+(shift.departure?' · Checked out: '+stamp(shift.departure):' '+btn('out','Check out today')):btn('in','Check in today'))+'</form>':
  '<details><summary>Correct shift</summary><form>'+field('Day','start','date')+field('In','in','time')+field('Out','out','time')+note('Reason')+btn('correct','Save shift')+'</form></details>'}
  <details><summary>Attendance log · ${d.attendance?.length||0} day${d.attendance?.length===1?'':'s'}</summary>
  ${(d.attendance||[]).map(t=>'<p>'+stamp(t.arrival)+' → '+(t.departure?stamp(t.departure)+' · '+Math.floor((Date.parse(t.departure)-Date.parse(t.arrival))/60000)+' min':'In progress')+' '+esc(t.correction)+'</p>').join('')}</details>
  <h3 id="hvLeave">Leave · calendar days</h3>
  ${mine?'<form>'+field('From','start','date')+field('Through','end','date')+'<select name="kind"><option>Paid</option><option>Unpaid</option></select>'+note('Reason')+btn('leave','Request leave')+'</form>':''}
  ${(d.leave||[]).map(l=>row(l)+(mine&&l.state==='Pending'?'<form data-id="'+l.id+'">'+btn('cancel','Withdraw')+'</form>':'')+'</article>').join('')}
  `:'<p>No employee profile selected. HR can register active staff.</p>'}

  ${d.hr?`<h3 id="hvQueue">Leave approval queue · all employees</h3>
  ${(d.pending||[]).map(l=>row(l)+(l.person!==d.me?`<form data-id="${l.id}" data-person="${l.person}">${note('Review note')}${btn('accept','Approve leave')}${btn('decline','Decline')}</form>`:'Another reviewer required')+'</article>').join('')||'No pending requests'}`:''}
  <h2 id="hvPay">${d.finance?'Finance review · all employees':'Monthly salary'} · ${month.slice(0,7)}</h2>
  ${edit&&h.code&&!(d.pay||[]).some(p=>p.state!=='Returned')?`<p>Closed months only. Calendar days less approved unpaid leave and days outside employment. Check attendance separately. Enter any applicable withholding manually.</p>
   <form>${field('Extra ₹','extra','number',0,'required min="0" step="0.01"')}${['pf','esi','pt','tds'].map(k=>field((k==='pt'?'Professional tax':k.toUpperCase())+' ₹',k,'number',0,'required min="0" step="0.01"')).join('')}${field('Other deductions ₹','deductions','number',0,'required min="0" step="0.01"')}
   ${note('Calculation and deduction details')}${btn('preview','Preview salary')}</form><div id="salaryPreview"></div>`:''}
  ${(d.pay||[]).map(p=>`<article class="desk-card">
   ${PeopleVisuals.pay(p.breakdown)}
   <div class="salarySlip"><h2>Zomeal · Salary statement</h2><strong>${esc(p.employee)} · ${esc(p.code)} · ${esc(p.period.slice(0,7))}</strong>
   <p>${esc(p.state)} · ${stamp(p.reviewed_at||p.submitted)} IST</p>
   ${amounts(p.breakdown)}<p>${esc(p.basis)}</p><small>${esc(p.id)} · Approval is not proof of transfer.</small></div>
   <p>${esc(p.response)}</p>${settlement(p,d)}
   ${p.state==='Approved'?'<button data-print>Print / save PDF</button>':''}
   ${d.finance&&p.state==='Submitted'&&p.person!==d.me&&p.preparer!==d.me?`<form data-person="${p.person}" data-id="${p.id}" data-net="${p.net}">
   ${note('Finance decision note')}${btn('return','Return to HR')}${btn('approve','Final approval')}</form>`:''}</article>`).join('')||'No salary records for this month.'}`;
  root.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>{const target=root.querySelector('#'+b.dataset.section);target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'})});
  const template=root.querySelector('textarea[name=body]');
  if(template){
   const f=template.form.elements;
   const fill=()=>{
    const kind=f.kind.value;
    f.title.value=kind+' · '+h.employee;
    template.value=kind==='Offer letter'?'Dear '+h.employee+',\n\nWe are pleased to offer you the position of [role] at Zomeal starting '+h.joined+'. Your monthly salary will be '+money(h.salary)+'.\n\n[Add location, conditions and acceptance date]\n\nZomeal HR':kind==='Experience letter'?'This certifies that '+h.employee+' worked at Zomeal as [role] from '+h.joined+' through '+(h.last_day||'[last date]')+'.\n\nZomeal HR':kind==='Employment certificate'?h.employee+' joined Zomeal on '+h.joined+' as [role].\n\nZomeal HR':'';
   };
   f.kind.onchange=fill;fill();
  }
  if(d.hr)root.querySelector('[name=person]').value=person;
  root.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>{
   const w=window.open('','_blank');
   if(!w)return showToast('Allow the print window');
   w.document.title='Zomeal salary '+month.slice(0,7);
   w.document.body.style.cssText='font:15px/2 system-ui;color:#054837;padding:32px';
   w.document.body.append(b.closest('article').querySelector('.salarySlip').cloneNode(true));
   const slip=w.document.querySelector('.salarySlip');
   if(slip){slip.style.cssText='font:14px/1.55 system-ui;color:#063b32;border-top:6px solid #007653;padding:18px;overflow-wrap:anywhere';slip.querySelectorAll('div').forEach(row=>row.style.cssText+=';padding:4px 8px;border-bottom:1px solid #dae9e3;'+(row.textContent.startsWith('Net salary')?'background:#def5e8;font-weight:bold;font-size:17px;':''));}
   w.print();
  });
 }
 async function run(op='filter',args={}){
  if(busy)return;
  busy=true;
  try{
   root.querySelector('[role=alert]')?.remove();
   if(op==='filter'){
    if(args.person)person=args.person;
    if(args.month)month=args.month+'-01';
   }else if(op==='preview'){
    const preview=await rpc(op,args);
    const box=root.querySelector('#salaryPreview');
    box.innerHTML=PeopleVisuals.pay(preview)+'<article class="desk-card">'+amounts(preview)+'<p>'+esc(args.note)+'</p>'+(preview.attendance<preview.days?'<p role="status">Attendance logs cover fewer days than payable calendar days. Check shifts, holidays and leave before submission.</p>':'')+'<label><input type="checkbox" id="reviewTime"> I checked attendance, leave and payable days</label> '+btn('submit','Submit to Finance')+'</article>';
    box.querySelector('button').onclick=()=>{if(!box.querySelector('#reviewTime').checked){box.querySelector('#reviewTime').focus();return window.alert('Review attendance before submitting');}run('submit',{...args,preview,attendanceReviewed:true});};
    return;
   }else{
    if(op==='doc'&&!confirm('Issue this permanent document now?'))return;
    if(op==='record'&&!confirm('Has the bank already completed this transfer? This only records the payment.'))return;
    if(op==='approve'&&!confirm('Finalize this employee’s salary of '+money(args.net)+'? No money will move.'))return;
    await rpc(op,args);
   }
   const d=await rpc('board');
   person=person||d.me;month=month||d.today.slice(0,7)+'-01';
   draw(d);
  }catch(e){
   const alert=document.createElement('p');alert.setAttribute('role','alert');alert.textContent=e.message.includes('hr_time_pkey')?'Attendance already recorded. Load records to refresh.':e.message;
   root.prepend(alert);alert.scrollIntoView?.({block:'nearest'});
  }finally{busy=false;}
 }
 root.onchange=e=>{
  if(['person','month'].includes(e.target.name))e.target.form.requestSubmit(e.target.form.querySelector('button'));
 };
 root.oninput=e=>{if(e.target.id==='reviewTime')return;root.querySelector('#salaryPreview')?.replaceChildren();};
 root.onsubmit=e=>{
  e.preventDefault();
  const args={...Object.fromEntries(new FormData(e.target)),...e.target.dataset};
  if(e.submitter.value==='rate')args.start+='-01';
  if(args.end==='')delete args.end;
  run(e.submitter.value,args);
 };
 return run();
};
