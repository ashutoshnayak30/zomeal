(()=>{
const e=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const opts=xs=>xs.map(x=>'<option>'+e(x)+'</option>').join('')
const kinds=['Financial discrepancy','Suspicious transaction','Department audit','Corrective action']
const risks=['High','Medium','Low'],colors=['#c83c52','#eb9c2d','#00846a']
const count=(a,k,v)=>a.filter(x=>x[k]===v).length
function charts(rows,today){
 const pending=rows.filter(x=>x.state!=='Closed'),late=pending.filter(x=>x.due<today)
 const metrics=[['Outstanding',pending.length],['High risk',count(pending,'risk','High')],['Past due',late.length],['Awaiting review',count(rows,'state','Review')],['Closed',rows.length-pending.length]]
 let angle=0
 const slices=risks.map((r,i)=>{const start=angle;angle+=360*count(pending,'risk',r)/(pending.length||1);return colors[i]+' '+start+'deg '+angle+'deg'})
 const bars=(keys,key,data)=>keys.map((k,i)=>'<div class="ac-row"><span>'+e(k)+'</span><div><i style="background:'+['#008667','#5e58c6','#2786b1','#d68826'][i%4]+';width:'+count(data,key,k)*100/(data.length||1)+'%"></i></div><b>'+count(data,key,k)+'</b></div>').join('')
 const depts=[...new Set(pending.map(x=>x.dept))].sort((a,b)=>count(pending,'dept',b)-count(pending,'dept',a)).slice(0,5)
 return '<div class="ac-cards">'+metrics.map(([label,n],i)=>'<div>'+label+'<strong>'+(i>0&&i<4&&n?'<span class="ia-alert">'+n+'</span>':n)+'</strong></div>').join('')+'</div>'+
 '<div class="ac-charts"><article><h3>Outstanding by risk</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(pending.length?'conic-gradient('+slices.join(',')+')':'#edf3f1')+'"><strong>'+pending.length+'</strong></div><div>'+risks.map((r,i)=>'<p><i style="background:'+colors[i]+'"></i>'+r+' · '+count(pending,'risk',r)+'</p>').join('')+'</div></div></article>'+
 '<article><h3>Cases by type</h3>'+bars(kinds,'kind',rows)+'</article><article><h3>Top departments · outstanding</h3>'+(bars(depts,'dept',pending)||'No outstanding cases')+'</article></div>'
}
function alerts(signals){
 if(!signals)return ''
 return '<article class="ia-signals"><h3>Financial review · '+signals.count+'</h3><p>All unmatched bill transfers and possible repeat captures in the last 30 days. Repeat means the same customer, package and amount within 10 minutes. Test orders excluded. These are review prompts, not proof of fraud.</p>'+
 (signals.rows.map((r,i)=>'<div class="ac-head"><strong>'+e(r.reason)+'</strong><span>'+e(r.day)+' · '+e(r.ref)+'</span><b>'+Number(r.amount/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})+'</b><button type="button" data-source="'+i+'">Draft case</button></div>').join('')||'No signals')+'<small>Latest 50 · Case closure does not change payments or bank matching.</small></article>'
}
window.AuditDesk=(layout,scope,today)=>{
 const title=layout.querySelector('h1'),root=document.createElement('div')
 title.textContent='Internal audit';root.className='ac-board ia';title.after(root)
 let tab='All',dept='',query='',busy=false
 async function send(op,args={}){
 if(busy)return
 busy=true;root.inert=true
 try{
 const data=await ZomealAPI.businessDashboard.workspace('desk_audit',{op,args:{...args,scope}})
 if(op!=='board'){tab='All';dept='';query=''}
 render(data,op==='board'?'':'Case updated.')
 }catch(error){
 const err=root.querySelector('[role=alert]')
 if(!err)root.innerHTML='<button data-op="board">Retry loading audit records</button>'
 else{err.textContent=String(error.message).includes('duplicate')?'Case reference already exists.':'Action not confirmed. Refresh and check the case before retrying.';err.scrollIntoView({block:'center'})}
 }finally{busy=false;root.inert=false}
 }
 function render({lead,items,departments,signals},notice){
 root.innerHTML='<div class="ac-head"><strong>'+(lead?'Team register':'My audit register')+' · '+today+' IST</strong><button data-op="board">Refresh</button></div><div role="alert"></div><div role="status">'+notice+'</div><div data-charts></div>'+alerts(signals)+
 '<details data-add><summary>New audit case</summary><p>Use internal references only. The creator owns the corrective action. A different manager or super administrator must close it.</p><form data-action="add"><label>Case reference<input name="ref" required pattern="[A-Za-z0-9_\\-]{3,48}" maxlength="48" placeholder="REF-AUD-101"></label><label>Type<select name="kind">'+opts(kinds)+'</select></label><label>Department<select name="dept">'+opts(departments??[])+'</select></label><label>Risk<select name="risk">'+opts(risks)+'</select></label><label>Due date<input type="date" name="due" required></label><label>Finding<input name="finding" minlength="3" maxlength="180" required></label><label>Corrective action<input name="correction" required minlength="3" maxlength="180"></label><button class="primary">Create case</button></form></details>'+
 '<h2>Audit register</h2><div class="ac-head"><input type="search" aria-label="Search cases" placeholder="Reference or finding"><select aria-label="Department filter"><option value="">All departments</option>'+opts(departments??[])+'</select></div><div class="ac-tabs">'+['All','High risk','Overdue','Open','Review','Closed'].map(t=>'<button data-tab="'+t+'">'+t+'</button>').join('')+'</div><small>Charts and totals follow register filters. Financial prompts are independent.</small><div data-list></div>'

 const search=root.querySelector('[type=search]'),filter=root.querySelector('[aria-label="Department filter"]')
 search.value=query;filter.value=dept
 search.oninput=()=>{query=search.value;list()};filter.onchange=()=>{dept=filter.value;list()}
 for(const b of root.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;list()}
 for(const b of root.querySelectorAll('[data-source]'))b.onclick=()=>{
 const r=signals.rows[b.dataset.source],details=root.querySelector('[data-add]'),f=details.querySelector('form').elements
 if(f.ref.value||f.finding.value||f.correction.value){details.open=true;f.ref.focus();root.querySelector('[role=status]').textContent='Finish or clear your existing draft first.';return}
 details.open=true;f.ref.value=r.ref;f.kind.value=r.ref.startsWith('PAY-')?kinds[1]:kinds[0];f.dept.value='Finance';f.finding.value=r.reason+' · '+r.ref;f.due.focus()
 }
 function list(){
 const rows=(items??[]).filter(x=>(!dept||x.dept===dept)&&[x.ref,x.finding,x.kind,x.correction].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&(tab==='All'||tab===x.state||tab==='High risk'&&x.risk==='High'&&x.state!=='Closed'||tab==='Overdue'&&x.due<today&&x.state!=='Closed'))
 root.querySelector('[data-charts]').innerHTML=charts(rows,today)
 for(const b of root.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
 root.querySelector('[data-list]').innerHTML=rows.map(x=>{
 const submit=x.mine&&x.state==='Open',review=lead&&!x.mine&&x.state==='Review'
 return '<article data-id="'+e(x.id)+'"><div class="ac-head"><strong>'+e(x.ref)+' · '+e(x.dept)+'</strong><b>'+e(x.state)+'</b><span class="ia-risk" style="border-color:'+colors[risks.indexOf(x.risk)]+'">'+e(x.risk)+'</span></div><small>'+e(x.kind)+' · Due '+e(x.due)+(x.due<today&&x.state!=='Closed'?' · Overdue':'')+'</small><h3>'+e(x.finding)+'</h3><p>Action: '+e(x.correction)+'</p>'+
 (x.history.length?'<details><summary>Review history · '+x.history.length+'</summary>'+x.history.map(h=>'<p>'+e(new Date(h.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))+' IST · '+e(h.action)+' · '+e(h.note)+'</p>').join('')+'</details>':'')+
 (submit||review?'<form><label>'+(submit?'Evidence reference':'Review note')+'<input name="note" required minlength="3" maxlength="120"></label>'+(submit?'<button value="submit">Submit for review</button>':'<button value="return">Return for changes</button><button value="close" class="primary">Verify & close</button>')+'</form>':'')+'</article>'
 }).join('')||'<p>No matching audit cases.</p>'
 }
 list()
 }
 root.onclick=ev=>{if(ev.target.dataset.op)send('board')}
 root.onsubmit=ev=>{ev.preventDefault();ev.stopPropagation();const f=ev.target;send(f.dataset.action||ev.submitter.value,{...Object.fromEntries(new FormData(f)),id:f.closest('article')?.dataset.id})}
 send('board')
}
})()
