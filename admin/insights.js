(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const money=v=>v==null?'—':(v/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0})
 const pct=(a,b)=>b?+(100*a/b).toFixed(1):null
 const rate=v=>v==null?'—':v+'%'
 const revenue=r=>r.commission==null&&r.fees==null?null:(r.commission||0)+(r.fees||0)
 function sample(history){
 return {history:history.map(({m},i)=>({m,commission:[42,59,54,70,83,91][i]*10000,fees:[10,14,12,17,19,21][i]*10000,starts:[12,21,16,24,33,39][i],base:[20,26,34,43,55,70][i],retained:[12,18,22,31,43,56][i]})),
 kitchens:[['Lotus Kitchen',470,462,26],['Basil Box',380,360,21],['Saffron Table',330,288,18],['Mint House',240,220,13]].map(([name,planned,delivered,customers])=>({name,planned,delivered,customers}))}
 }
 function plot(title,history,get,format,color){
 const values=history.map(get),max=Math.max(1,...values.map(x=>Math.abs(x||0)))
 return '<article><h3>'+title+'</h3>'+history.map((r,i)=>'<div class="ac-row"><span>'+esc(r.m.slice(0,7))+'</span><div><i style="background:'+(values[i]<0?'#c34550':color)+';width:'+Math.abs(values[i]||0)*100/max+'%"></i></div><b>'+format(values[i])+'</b></div>').join('')+'</article>'
 }
 function draw({history,kitchens}){
 const h=history.at(-1),prev=history.at(-2),ret=pct(h.retained,h.base),growth=pct(h.starts-prev.starts,prev.starts)
 const cards=[['Recorded revenue',money(revenue(h))],['Returning customers',rate(ret)],['Plans activated',h.starts],['Active kitchens',kitchens.length]]
 const total=kitchens.reduce((a,k)=>a+k.planned,0),done=kitchens.reduce((a,k)=>a+k.delivered,0)
 const note=prev.starts?'Activations so far are '+Math.abs(growth)+'% '+(growth<0?'below':growth>0?'above':'different from')+' last month’s full total.':'No prior activations to calculate growth.'
 const focus=kitchens.filter(k=>k.planned>k.delivered).length
 return '<div class="ac-cards">'+cards.map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join('')+'</div>'+
 '<div class="ac-charts">'+plot('Revenue · INR',history,revenue,money,'#00886b')+plot('Subscription activations',history,r=>r.starts,String,'#6156bf')+
 '<article><h3>Customer retention</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(ret==null?'#edf3f1':'conic-gradient(#00886b '+ret+'%,#f1b455 0)')+'"><strong>'+rate(ret)+'</strong></div><div><p><i style="background:#00886b"></i>Returned · '+h.retained+'</p><p><i style="background:#f1b455"></i>Not yet · '+(h.base-h.retained)+'</p></div></div><small>'+(h.base?'Of '+h.base+' customers served last month':'No customers served last month')+'</small></article></div>'+
 '<article class="di-brief"><h3>Business intelligence · month to date</h3><p>'+note+' '+(total?done+' of '+total+' meals delivered. '+focus+' kitchens have meals still open, including today’s schedule.':'No meals scheduled through today at active kitchens.')+'</p><small>Net commission '+money(h.commission)+' · Captured platform fees '+money(h.fees)+'</small></article>'+
 '<h2>Kitchen performance</h2><article><div data-rows><table><thead><tr><th>Active kitchen</th><th>Customers served</th><th>Scheduled</th><th>Delivered</th><th>Completion</th></tr></thead><tbody>'+kitchens.map(k=>'<tr><td>'+esc(k.name)+'</td><td>'+k.customers+'</td><td>'+k.planned+'</td><td>'+k.delivered+'</td><td>'+(k.planned?'<progress max="'+k.planned+'" value="'+k.delivered+'"></progress> ':'')+rate(pct(k.delivered,k.planned))+'</td></tr>').join('')+'</tbody></table></div>'+(!kitchens.length?'No active kitchens.':'')+'<small>Month to date · Excludes paused and cancelled meals. Delivery is managed by kitchens.</small></article>'+
 '<details><summary>Monthly breakdown & definitions</summary><div data-rows><table><thead><tr><th>Month</th><th>Revenue</th><th>Plans activated</th><th>Retention</th></tr></thead><tbody>'+history.map(r=>'<tr><td>'+esc(r.m.slice(0,7))+'</td><td>'+money(revenue(r))+'</td><td>'+r.starts+'</td><td>'+rate(pct(r.retained,r.base))+'</td></tr>').join('')+'</tbody></table></div>Revenue combines net meal commissions and captured platform fees, excluding test payments and flagged ledger tests. Retention counts customers with delivered meals in consecutive calendar months. Activations count plans, not unique customers. A dash means no recorded value or comparison base.</details>'
 }
 window.InsightsDesk=(layout,scope,today)=>{
 const title=layout.querySelector('h1'),root=document.createElement('div')
 title.textContent='Data & analytics'
 root.className='ac-board di-board';title.after(root)
 async function load(){
 root.textContent='Loading business intelligence…'
 try{
 const data=await ZomealAPI.businessDashboard.workspace('desk_insights',{op:'board',args:{scope}})
 root.innerHTML='<div class="ac-head"><strong>Six months through '+esc(today)+' · IST</strong><button type="button" aria-pressed="false">Show sample data</button><button type="button">Refresh</button></div><div data-di></div>'
 const [toggle,refresh]=root.querySelectorAll('button'),out=root.querySelector('[data-di]')
 const show=demo=>{
 toggle.setAttribute('aria-pressed',String(demo));toggle.textContent=demo?'Back to records':'Show sample data'
 out.innerHTML=(demo?'<p class="di-demo">Illustrative data only · Not test records</p>':'')+draw(demo?sample(data.history):data)
 }
 toggle.hidden=true;
 refresh.onclick=load;show(false)
 }catch{root.innerHTML='Analytics unavailable. <button type="button">Retry</button>';root.querySelector('button').onclick=load}
 }
 load()
 }
})()
