(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const money=v=>v==null?'—':(v/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0})
 const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—'
 const sum=(xs,key)=>xs.reduce((s,x)=>s+x[key],0)
 const runway=(cash,burn)=>cash===''||burn===''||!Number.isFinite(+cash)||!Number.isFinite(+burn)||+cash<0||+burn<0?'Enter cash and monthly burn':+burn===0?'No net burn':(+cash/+burn).toFixed(1)+' months'
 function sample(history){
 return {history:history.map(({m},i)=>({m,revenue:[85,92,126,144,176,195][i]*100000,profit:[-51,-39,-30,-16,9,21][i]*100000,burn:[65,57,52,38,26,18][i]*100000,customers:[350,415,480,562,635,780][i]})),
 teams:['Sales','Operations','Finance','Quality & safety','Customer support'].map((name,i)=>({name,total:40+i,done:38-i,late:i})),
 kitchens:['Basil House','Sample Tiffins','Mint Kitchen'].map((name,i)=>({name,planned:420,delivered:413-i*19,customers:24-i})),
 risks:{'High-risk audits':2,'Expired documents':3,'Kitchen checks due':4,'Legal actions overdue':1}}
 }
 function ring(title,entries){
 const total=entries.reduce((s,x)=>s+x[1],0),colors=['#008668','#675cc9','#e38831','#c53d58']
 let a=0
 const arcs=entries.map(([,n],i)=>{const from=a;a+=360*n/(total||1);return colors[i]+' '+from+'deg '+a+'deg'})
 return '<article><h3>'+title+'</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(total?'conic-gradient('+arcs.join(',')+')':'#edf3f1')+'"><strong>'+total+'</strong></div><div>'+entries.map(([l,n],i)=>'<p><i style="background:'+colors[i]+'"></i>'+esc(l)+' · '+n+'</p>').join('')+'</div></div></article>'
 }
 function plot(h,key,title,color){
 const max=Math.max(1,...h.map(x=>Math.abs(x[key]||0)))
 return '<article><h3>'+title+'</h3>'+h.map(x=>'<div class="ac-row"><span>'+esc(x.m.slice(0,7))+'</span><div><i style="background:'+(x[key]<0?'#c7455e':color)+';width:'+100*Math.abs(x[key]||0)/max+'%"></i></div><b>'+(key==='customers'?x[key]:money(x[key]))+'</b></div>').join('')+'</article>'
 }
 function table(rows,team){
 return '<div data-rows><table><thead><tr>'+(team?'<th>Department</th><th>Tasks</th><th>Done</th><th>Overdue</th>':'<th>Kitchen</th><th>Scheduled</th><th>Delivered</th><th>Customers</th>')+'<th>Completion</th></tr></thead><tbody>'+rows.map(x=>{
 const n=team?x.total:x.planned,d=team?x.done:x.delivered
 return '<tr><td>'+esc(x.name)+'</td><td>'+n+'</td><td>'+d+'</td><td class="'+(team&&x.late?'ld-hot':'')+'">'+(team?x.late:x.customers)+'</td><td>'+(n?'<progress value="'+d+'" max="'+n+'"></progress> ':'')+pct(d,n)+'</td></tr>'
 }).join('')+'</tbody></table></div>'+(rows.length?'':'No active kitchens.')
 }
 function render({history:h,kitchens,teams,risks},demo){teams??=[];kitchens??=[];
 const m=h.at(-1),prev=h.at(-2),total=sum(teams,'total'),done=sum(teams,'done'),late=sum(teams,'late'),planned=sum(kitchens,'planned')
 const cards=[['Recorded revenue',money(m.revenue)],['Operating result',money(m.profit)],['Operating margin',m.revenue>0&&m.profit!=null?pct(m.profit,m.revenue):'—'],['Net cash burn',money(m.burn)],['Customers served',m.customers]]
 const complete=h.slice(-4,-1),avg=complete.every(x=>x.burn!=null)?Math.round(sum(complete,'burn')/3):null
 const attention=Object.entries(risks).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1])
 return (demo?'<p class="ld-demo">Sample scenario · All figures below are illustrative</p>':'')+
 '<div class="ac-cards">'+cards.map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join('')+'</div>'+
 '<article class="ld-brief"><h3>Executive briefing</h3><p>'+(prev.customers?'Customers served: '+pct(m.customers-prev.customers,prev.customers)+' change versus the full prior month.':'No prior customer base for growth comparison.')+' '+(planned?pct(sum(kitchens,'delivered'),planned)+' of scheduled meals delivered so far.':'No scheduled meals through today.')+' '+late+' overdue tasks across '+teams.filter(t=>t.late).length+' departments.</p><b>'+esc(attention.length?'Review first: '+attention[0][0]+' ('+attention[0][1]+')':'No tracked risk flags')+'</b></article>'+
 '<div class="ac-charts">'+plot(h,'revenue','Revenue · six months','#008668')+plot(h,'profit','Operating result · six months','#565bc4')+plot(h,'customers','Customers served · six months','#267eab')+'</div>'+
 '<article><h3>Cash runway · scenario only</h3><small>Available cash divided by monthly net burn. '+(avg==null?'Three full months of cash records unavailable.':'Average burn for the last three complete months: '+money(avg)+'.')+' Inputs stay on screen and are not saved.</small><div class="ac-head"><label>Available cash ₹ <input type="number" step="0.01" min="0" value="'+(demo?560000:'')+'"></label><label>Monthly burn ₹ <input type="number" min="0" step="0.01" value="'+(avg>0?avg/100:'')+'"></label><output aria-live="polite"></output></div></article>'+
 '<div class="ac-charts">'+ring('Department tasks · all time',[['Complete',done],['Other open',total-done-late],['Overdue',late]])+ring('Compliance flags · may overlap',Object.entries(risks))+plot(h,'burn','Net cash burn · six months','#b57526')+'</div>'+
 '<article><h3>Kitchen performance · month to date</h3>'+table(kitchens,false)+'<small>Kitchen-managed delivery · excludes paused and cancelled meals. Today’s meals may still be in progress.</small></article>'+
 '<details><summary>Department performance · '+teams.length+' teams</summary>'+table(teams,true)+'</details>'+
 '<details><summary>How to read the figures</summary>IST calendar months. Current month is partial. Revenue includes net commissions and captured platform fees, excluding flagged tests. Operating result deducts recorded payroll, ads, overhead and gateway fees. Missing entries can materially affect results; this is not audited profit. Negative burn means cash generated. Customers are distinct recipients of delivered meals per month. A dash indicates missing data or no comparison base. Compliance counts include synthetic test records. Kitchen flags include missing inspections, critical outcomes and checks due today or earlier.</details>'
 }

 window.LeadershipDesk=(layout,scope,today,current)=>{
 const title=layout.querySelector('h1'),root=document.createElement('div')
 root.className='ac-board ld';title.after(root)
 async function load(){
 root.textContent='Loading leadership report…'
 try{
 const d=await ZomealAPI.businessDashboard.workspace('desk_leadership',{op:'board',args:{scope}})
 if(!d.lead){
 title.textContent='My leadership work'
 const done=current.filter(x=>x.status==='Done').length,late=current.filter(x=>x.status!=='Done'&&x.due<today).length
 root.innerHTML=ring('My tasks',[['Completed',done],['Other open',current.length-done-late],['Overdue',late]])
 return
 }
 title.textContent='Leadership overview'
 root.innerHTML='<div class="ac-head"><strong>Month to date · '+esc(today)+' IST</strong><button aria-pressed="false">Show sample data</button><button>Refresh</button></div><div data-report></div>'
 const [toggle,refresh]=root.querySelectorAll('button'),out=root.querySelector('[data-report]')
 function show(demo){
 toggle.textContent=demo?'Back to records':'Show sample data';toggle.setAttribute('aria-pressed',String(demo))
 out.innerHTML=render(demo?sample(d.history):d,demo)
 const [cash,burn]=out.querySelectorAll('input')
 const update=()=>out.querySelector('output').textContent=runway(cash.value,burn.value)
 cash.oninput=burn.oninput=update;update()
 }
 toggle.hidden=true;
 refresh.onclick=load;show(false)
 }catch{root.innerHTML='Leadership report unavailable. <button>Retry</button>';root.querySelector('button').onclick=load}
 }
 load()
 }
})()
