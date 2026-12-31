(()=>{
 const kinds=["Kitchen agreement","FSSAI licence","Document expiry","Legal case","GST filing","Audit","CA consultation","CS consultation","Corporate filing","Privacy review","Consumer grievance","Trademark","Employment review"]
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const refField=name=>'<label>'+ (name==='proof'?'Evidence / filing reference':'Unique case ID')+'<input name="'+name+'" required pattern="[A-Za-z0-9_\\-]{3,48}" placeholder="REF-REF-001"></label>'
 const dates=renew=>'<label>Next action<input name="due" type="date" required></label><label>Document expiry<input name="expiry" type="date" '+(renew?'required':'')+'></label>'
 const options=xs=>xs.map(x=>'<option>'+esc(x)+'</option>').join('')
 const active=i=>['Open','Review'].includes(i.state)
 function compute(items,today){
 const days=d=>(Date.parse(d)-Date.parse(today))/86400000
 const superseded=new Set(items.filter(i=>!active(i)).map(i=>i.previous))
 return items.map(i=>{
 const expiry=i.expiry&&!superseded.has(i.ref)?days(i.expiry):Infinity
 const due=active(i)?days(i.due):Infinity
 return {...i,expiry,due,expires:i.expiry,action:i.due,alert:expiry<0?'Expired':due<0?'Overdue':expiry<=30?'Expires soon':due<=30?'Due soon':'',pending:i.state==='Renewed'&&!superseded.has(i.ref)}
 }).sort((a,b)=>Math.min(a.expiry,a.due)-Math.min(b.expiry,b.due))
 }
 window.LegalDesk=(layout,scope,today)=>{
 const title=layout.querySelector('h1'),root=document.createElement('div')
 title.textContent='Legal & compliance';root.className='ac-board lc';title.after(root)
 let tab='All',filter='',query='',busy=false
 async function send(op,args={}){
 if(busy)return
 busy=true;root.inert=true
 try{
 const data=await ZomealAPI.businessDashboard.workspace('desk_legal',{op,args:{scope,...args}})
 if(op!=='board'){tab='All';filter='';query=''}
 render(data,op==='board'?'':'Register updated.')
 }catch(e){
 const msg=String(e.message)
 const err=root.querySelector('[role=alert]')
 if(err){err.textContent=msg.includes('duplicate')?'Case ID already used. Choose a different ID.':msg.includes('Later expiry')?'Choose an expiry later than the previous expiry.':'Update not confirmed. Check the dates and reference, then refresh.';err.scrollIntoView({block:'center'})}
 else root.innerHTML='<button data-op="board">Retry loading legal records</button>'
 }finally{busy=false;root.inert=false}
 }
 function render({lead,kitchens,items},notice){
 const rows=compute(items,today),pending=rows.filter(active),review=rows.filter(i=>i.state==='Review')
 const tabs=['All','Alerts','Review','Renewals','Closed']
 const metrics=[['Open work',pending.length],['Awaiting review',review.length],['Past action date',rows.filter(i=>i.due<0).length],['Expired',rows.filter(i=>i.expiry<0).length],['Expiring · 30 days',rows.filter(i=>i.expiry>=0&&i.expiry<=30).length]]
 const groups=['Open','Review','Closed','Renewed'],colors=['#008567','#ec9e36','#6058bc','#4096bc']
 let start=0
 const counts=groups.map(g=>rows.filter(i=>i.state===g).length)
 const slices=counts.map((n,i)=>{const a=start;start+=n*360/(rows.length||1);return colors[i]+' '+a+'deg '+start+'deg'}).join(',')
 const bars=(labels,values)=>labels.map((l,i)=>'<div class="ac-row"><span>'+l+'</span><div><i style="width:'+100*values[i]/Math.max(1,...values)+'%;background:'+colors[i%4]+'"></i></div><b>'+values[i]+'</b></div>').join('')
 const horizon=[-1,7,30,90,Infinity]
 const types=kinds.map(k=>[k,pending.filter(i=>i.kind===k).length]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,5)
 root.innerHTML='<div class="ac-head"><strong>'+(lead?'Team register':'My records')+' · '+today+' IST</strong><button data-op="board">Refresh</button></div><div role="status">'+esc(notice)+'</div><div role="alert"></div>'+
 '<div class="ac-cards">'+metrics.map(([l,v],i)=>'<div>'+l+'<strong>'+(i>1&&v?'<span class="lc-red">'+v+'</span>':v)+'</strong></div>').join('')+'</div>'+
 '<div class="ac-charts"><article><h3>Register status</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(rows.length?'conic-gradient('+slices+')':'#edf3f1')+'"><strong>'+rows.length+'</strong></div><div>'+groups.map((l,i)=>'<p><i style="background:'+colors[i]+'"></i>'+l+' · '+counts[i]+'</p>').join('')+'</div></div></article>'+
 '<article><h3>Action deadlines</h3>'+bars(['Overdue','Today – 7 days','8 – 30 days','31 – 90 days','Later'],horizon.map((n,i)=>pending.filter(r=>r.due<=n&&(!i||r.due>horizon[i-1])).length))+'</article>'+
 '<article><h3>Top open work</h3>'+(types.length?bars(types.map(x=>x[0]),types.map(x=>x[1])):'No open work')+'</article></div>'+
 '<details><summary>New legal record</summary><p>internal references only. Do not enter private advice or personal data. Enter confirmed dates; leave expiry blank where none applies.</p><form data-action="add"><label>Work type<select name="kind">'+options(kinds)+'</select></label><label>Active kitchen<select name="kitchen"><option value="">Company-wide</option>'+kitchens.map(k=>'<option value="'+esc(k.id)+'">'+esc(k.name)+(k.number?' · FSSAI ••'+esc(k.number):'')+'</option>').join('')+'</select></label>'+refField('ref')+'<label>Subject / filing period<input name="subject" minlength="3" maxlength="120" required></label>'+dates(false)+'<button class="primary">Save record</button></form></details>'+
 '<details><summary>Zomeal review checklist</summary><ul><li>Kitchen contracts: cooking, packaging, kitchen-managed delivery, cancellations and refunds.</li><li>Verify kitchen and platform FSSAI status, scope and any expiry against source documents.</li><li>CA: review GST treatment of restaurant services via the platform, platform fees, return periods, withholding, settlement reconciliation and audit evidence.</li><li>CS: confirm entity-specific corporate filings, board records and statutory registers.</li><li>Counsel: customer terms, grievance handling, privacy and retention, staff contracts, trademarks and disputes.</li></ul>Planning prompts only. No automatic filing, notifications to third parties or advisor booking.</details>'+
 '<h2>Compliance register</h2><div class="ac-tabs">'+tabs.map(t=>'<button data-tab="'+t+'">'+t+'</button>').join('')+'</div><div class="ac-head"><select aria-label="Filter by type"><option value="">All work types</option>'+options(kinds)+'</select><input type="search" aria-label="Find record" placeholder="Kitchen, subject or reference"></div><div data-records></div>'

 const add=root.querySelector('form'),fields=add.elements
 fields.kind.onchange=()=>{fields.kitchen.required=kinds.slice(0,2).includes(fields.kind.value);fields.expiry.required=fields.kind.value==='Document expiry'}
 fields.kind.onchange()
 const sel=root.querySelector('[aria-label="Filter by type"]'),search=root.querySelector('[type=search]')
 sel.value=filter;search.value=query
 sel.onchange=()=>{filter=sel.value;list()};search.oninput=()=>{query=search.value;list()}
 for(const btn of root.querySelectorAll('[data-tab]'))btn.onclick=()=>{tab=btn.dataset.tab;list()}
 function list(){
 for(const btn of root.querySelectorAll('[data-tab]'))btn.setAttribute('aria-pressed',String(btn.dataset.tab===tab))
 const visible=rows.filter(i=>(!filter||filter===i.kind)&&[i.ref,i.kitchen,i.subject,i.proof].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&
 (tab==='All'||tab==='Alerts'&&i.alert||tab==='Renewals'&&(i.previous||i.expires)||tab===i.state))
 root.querySelector('[data-records]').innerHTML=visible.map(i=>{
 const ops=i.state==='Open'?'<form data-action="submit">'+refField('proof')+'<button>Submit for review</button></form>':
 lead&&i.state==='Review'?'<button data-op="close">Approve & close</button> <button data-op="return">Return for changes</button>':
 lead&&i.state==='Closed'&&i.expires?'<form data-action="renew">'+refField('ref')+dates(true)+'<button>Start renewal</button></form>':''
 return '<article data-id="'+esc(i.id)+'"><div class="ac-head"><strong>'+esc(i.kind)+' · '+esc(i.ref)+'</strong><b>'+esc(i.pending?'Renewal pending':i.state)+'</b>'+(i.alert?'<span class="lc-red">'+i.alert+'</span>':'')+'</div><p>'+esc(i.kitchen||'Zomeal')+' · '+esc(i.subject)+'</p><small>'+(active(i)?'Action by ':'Action date ')+esc(i.action)+(i.expires?' · Expiry '+esc(i.expires):'')+(i.previous?' · Replaces '+esc(i.previous):'')+(i.proof?' · Evidence '+esc(i.proof):'')+'</small>'+(ops?'<details><summary>Update record</summary>'+ops+'</details>':'')+'</article>'
 }).join('')||'<p>No matching legal records.</p>'
 }
 list()
 }
 root.addEventListener('click',e=>{const b=e.target.closest('[data-op]');if(b)send(b.dataset.op,{id:b.closest('article')?.dataset.id})})
 root.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation();send(e.target.dataset.action,{...Object.fromEntries(new FormData(e.target)),id:e.target.closest('article')?.dataset.id})})
 send('board')
 }
})()
