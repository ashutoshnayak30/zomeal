window.SafetyDesk=(layout,scope,today,manager)=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const title=layout.querySelector('h1'),root=document.createElement('div')
 title.textContent=manager?'Quality & safety overview':'My kitchen inspections'
 root.className='ac-board qs'
 title.after(root)
 const rpc=(op,args={})=>ZomealAPI.businessDashboard.workspace('desk_safety',{op,args:{...args,scope}})
 const closed=c=>['RESOLVED','REFUNDED'].includes(c.status)
 const table=(heads,rows)=>rows.length?'<div data-rows><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No records in this view.</p>'
 const graph=(name,labels,counts)=>'<article><h3>'+name+'</h3>'+labels.map((x,i)=>'<div class="ac-row"><span>'+x+'</span><div><i style="width:'+counts[i]*100/Math.max(1,...counts)+'%"></i></div><b>'+counts[i]+'</b></div>').join('')+'</article>'
 function render({kitchens,checks,complaints},message=''){
 const names=new Map(kitchens.map(k=>[k.id,k.name]))
 const latest=new Map()
 for(const c of checks)if(names.has(c.k)&&!latest.has(c.k))latest.set(c.k,c)
 const rated=[...latest.values()],open=complaints.filter(c=>!closed(c))
 const status=k=>{const c=latest.get(k.id);return !c?'Not inspected':c.result==='Critical'?'Critical':c.due<today?'Overdue':c.result==='Follow-up'?'Follow-up':'Current'}
 const labels=['Current','Follow-up','Critical','Overdue','Not inspected'],colors=['#008568','#eda12d','#ca4357','#6753bf','#d6e5e1']
 let angle=0
 const counts=labels.map(l=>kitchens.filter(k=>status(k)===l).length)
 const pie=counts.map((n,i)=>{let a=angle;angle+=360*n/(kitchens.length||1);return colors[i]+' '+a+'deg '+angle+'deg'}).join(',')
 const scores=[5,4,3,2,1],months=Array.from({length:6},(_,i)=>new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-6+i,1)).toISOString().slice(0,7))
 const cards=[['Active kitchens',kitchens.length],['Inspected',rated.length+' / '+kitchens.length],['Avg hygiene',rated.length?(rated.reduce((s,c)=>s+c.score,0)/rated.length).toFixed(1)+' / 5':'—'],['Critical or overdue',counts[2]+counts[3]],['Open safety complaints',open.length]]
 root.innerHTML='<div class="ac-head"><strong>'+(manager?'Team inspections':'Your inspections only')+' · Latest per active kitchen · IST</strong><button type="button">Refresh</button></div><div role="status">'+esc(message)+'</div>'+
 '<div class="ac-cards">'+cards.map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join('')+'</div>'+
 '<div class="ac-charts"><article><h3>Inspection compliance</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(kitchens.length?'conic-gradient('+pie+')':'#edf3f1')+'"><strong>'+ (kitchens.length?Math.round(100*counts[0]/kitchens.length)+'%':'—')+'</strong></div><div>'+labels.map((l,i)=>'<p><i style="background:'+colors[i]+'"></i>'+l+' <b>'+counts[i]+'</b></p>').join('')+'</div></div></article>'+
 graph('Hygiene ratings',scores.map(x=>x+' ★'),scores.map(x=>rated.filter(c=>c.score===x).length))+
 graph('Inspections · six months',months,months.map(m=>checks.filter(c=>c.day.startsWith(m)).length))+'</div>'+
 '<details><summary>Record a kitchen inspection</summary><form><label>Kitchen<select required name="kitchen"><option value="">Select kitchen</option>'+kitchens.map(k=>'<option value="'+esc(k.id)+'">'+esc(k.name)+'</option>').join('')+'</select></label>'+
 '<label>Inspection date<input required name="inspected" type="date" value="'+today+'" max="'+today+'"></label><label>Hygiene / 5<input required type="number" name="rating" min="1" max="5"></label><label>Outcome<select required name="result"><option value="">Choose</option><option>Pass</option><option>Follow-up</option><option>Critical</option></select></label><label>Next check<input required type="date" name="due"></label><label>Case ID<input required name="reference" pattern="[A-Za-z0-9_\\-]{3,48}" placeholder="REF-INS-001"></label><button class="primary">Save inspection</button></form><p role="alert"></p></details>'+
 '<h2>Kitchen compliance</h2><article><div class="ac-tabs"></div><div data-register></div></article>'+
 '<h2>Food safety complaints · '+open.length+' open</h2><article>All open cases and the last 90 days of closed cases · Department-wide'+table(['Reported','Kitchen','Case suffix','Status'],complaints.map(c=>[c.day,c.name,c.ref,c.status]))+'</article>'+
 '<details><summary>Inspection history · '+checks.length+'</summary>'+table(['Date','Kitchen','Rating','Outcome','Next check','Case'],checks.map(c=>[c.day,names.get(c.k)||'Inactive kitchen',c.score+'/5',c.result,c.due,c.ref]))+'</details>'
 const tabs=root.querySelector('.ac-tabs')
 for(const l of ['All',...labels]){
 const btn=document.createElement('button');btn.type='button';btn.textContent=l
 btn.onclick=()=>{for(const t of tabs.children)t.setAttribute('aria-pressed',String(t===btn))
 root.querySelector('[data-register]').innerHTML=table(['Kitchen','Status','Hygiene','Last inspection','Next check'],kitchens.filter(k=>l==='All'||status(k)===l).map(k=>{const c=latest.get(k.id);return [k.name,status(k),c?c.score+'/5':'—',c?.day||'—',c?.due||'—']}))}
 tabs.append(btn)
 }
 tabs.firstChild.click()
 root.querySelector('.ac-head button').onclick=()=>load()
 const form=root.querySelector('form')
 form.onsubmit=async e=>{
 e.preventDefault();e.stopPropagation()
 const args=Object.fromEntries(new FormData(form)),err=root.querySelector('[role=alert]')
 if(args.due<=args.inspected){err.textContent='Next check must be after the inspection.';return}
 form.querySelector('button').disabled=true
 try{render(await rpc('inspect',{...args,id:crypto.randomUUID()}),'Inspection saved.')}
 catch{err.textContent='Save not confirmed. Check inspection history before retrying.';form.querySelector('button').disabled=false}
 }
 }
 async function load(){root.textContent='Loading kitchen checks…';try{render(await rpc('board'))}catch{root.innerHTML='Quality data unavailable. <button>Retry</button>';root.querySelector('button').onclick=load}}
 load()
}
