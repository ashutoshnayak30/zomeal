(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const money=n=>n==null?'—':(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})
 const sum=(rows,key)=>rows.reduce((s,r)=>s+Number(r[key]||0),0)
 const colors=['#00856b','#5755bc','#e7922f','#cf5061','#3477ae']
 function donut(data,title){
   const total=sum(data,'n')
   let start=0
   const slices=data.map(({n},i)=>{
     const a=start;start+=100*n/(total||1)
     return colors[i%5]+' '+a+'% '+start+'%'
   })
   return '<article><h3>'+esc(title)+'</h3><div class="ac-mix"><div class="ac-ring" style="background:'+(total?'conic-gradient('+slices.join(',')+')':'#edf3f1')+'"><strong>'+total+'</strong></div><div>'+
    data.map((g,i)=>'<p><i style="background:'+colors[i%5]+'"></i>'+esc(g.state)+' <b>'+g.n+'</b></p>').join('')+(total?'':'No records')+'</div></div></article>'
 }
 function bars(history,key,title){
   const max=Math.max(1,...history.map(x=>Math.abs(x[key]||0)))
   return '<article><h3>'+title+'</h3>'+history.map(row=>'<div class="ac-row"><span>'+esc(row.m.slice(0,7))+'</span><div><i style="width:'+100*Math.abs(row[key]||0)/max+'%;background:'+(row[key]<0?'#c94f60':key==='commission'?'#6556bb':'#00856b')+'"></i></div><b>'+money(row[key])+'</b></div>').join('')+'</article>'
 }
 const kinds=['Reconciliation','Settlements','Commissions','Payments','Simulations']
 const notes=['Bill transfers by payment date · Reconcile in Company expenses','Kitchen payout requests by request date','Meal earnings and reversals by service date','Gateway orders by creation date · excludes simulations','Test orders only · no money transferred']
 window.AccountsDesk=(layout,scope,today,manager,tasks)=>{
   const title=layout.querySelector('h1')
   title.textContent=manager?'Accounts overview':'My accounts work'
   const root=document.createElement('section')
   root.className='ac-board'
   title.after(root)
   if(!manager){
     const tally=new Map()
     tasks.forEach(t=>tally.set(t.status,(tally.get(t.status)||0)+1))
     root.innerHTML=donut([...tally].map(([state,n])=>({state,n})),'Assigned work by status')+'<p>Financial registers are available to Accounts managers. Use the task list below for bank matching, reconciliation and month close.</p>'
     return
   }
   root.innerHTML='<div class="ac-head"><strong>Financial activity · IST</strong><input aria-label="Accounts month" type="month" value="'+esc(today.slice(0,7))+'"><button type="button">Refresh</button></div><div data-results aria-live="polite"></div>'
   const month=root.querySelector('input'),out=root.querySelector('[data-results]')
   let generation=0,kind=kinds[0]
   async function load(){
     const turn=++generation
     out.textContent='Loading accounts…'
     if(!/^\d{4}-\d{2}$/.test(month.value)){out.textContent='Select a valid month.';return}
     try{
       const {history,groups}=await ZomealAPI.businessDashboard.workspace('desk_accounts_board',{op:'month',args:{scope,month:month.value+'-01'}})
       if(turn!==generation)return
       const rows=k=>groups.filter(g=>g.kind===k)
       const amount=(k,s)=>sum(rows(k).filter(g=>g.state===s),'amount')
       const cards=[['Unmatched bills',amount('Reconciliation','Unmatched')],['Settlement requests',sum(rows('Settlements'),'n')],['Net commission',history.at(-1).commission],['Captured orders',amount('Payments','CAPTURED')]]
       out.innerHTML='<div class="ac-cards">'+cards.map(([label,value],i)=>'<div>'+label+'<strong>'+(i===1?value:money(value))+'</strong></div>').join('')+'</div><div class="ac-charts">'+donut(rows('Reconciliation'),'Bank matching · bills')+bars(history,'commission','Net commission · 6 months')+bars(history,'receipts','Settled collections · 6 months')+'</div><h2>Activity register</h2><div class="ac-tabs"></div><div data-list></div>'
       const tabs=out.querySelector('.ac-tabs'),list=out.querySelector('[data-list]')
       function show(){
         tabs.innerHTML=kinds.map(k=>'<button type="button" aria-pressed="'+(kind===k)+'">'+k+' · '+sum(rows(k),'n')+'</button>').join('')
         Array.from(tabs.children).forEach((btn,i)=>btn.onclick=()=>{kind=kinds[i];show();tabs.children[i].focus()})
         const data=rows(kind)
         list.innerHTML='<p>'+notes[kinds.indexOf(kind)]+'</p>'+(data.length?'<label>Status <select><option value="">All statuses</option>'+data.map(g=>'<option>'+esc(g.state)+'</option>').join('')+'</select></label><div data-rows></div>':'<p>No '+kind.toLowerCase()+' records for this month.</p>')
         if(!data.length)return
         const select=list.querySelector('select')
         select.onchange=()=>{
           const records=data.filter(g=>!select.value||g.state===select.value).flatMap(g=>g.records.map(r=>[...r,g.state])).sort((a,b)=>b[0].localeCompare(a[0]))
           list.querySelector('[data-rows]').innerHTML='<p>Latest 100 per status · references show last six characters</p><table><thead><tr><th>Date</th><th>Reference</th><th>Status</th><th>Amount</th></tr></thead><tbody>'+records.map(([day,ref,value,state])=>'<tr><td>'+esc(day)+'</td><td>•• '+esc(ref)+'</td><td>'+esc(state)+'</td><td>'+money(value)+'</td></tr>').join('')+'</tbody></table>'
         }
         select.onchange()
       }
       show()
     }catch{if(turn===generation)out.textContent='Accounts unavailable. Refresh to retry.'}
   }
   month.onchange=load
   root.querySelector('button').onclick=load
   load()
 }
})()
