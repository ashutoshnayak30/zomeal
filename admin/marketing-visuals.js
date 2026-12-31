window.MarketingVisuals=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const money=x=>(x/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
 const pct=(x,y)=>y?(100*x/y).toFixed(1)+'%':'—';
 const colors=['#008464','#655bcc','#eba02b','#2585a7','#cf5a78','#46834b','#9363a9','#636c7a'];
 function pie(title,items){
   const total=items.reduce((s,x)=>s+x[1],0);
   let cursor=0;
   const arcs=items.map(([,amount],i)=>{
     if(!amount)return '';
     const size=amount*100/total,start=cursor;cursor+=size;
     return '<circle cx="60" cy="60" r="48" pathLength="100" stroke="'+colors[i%8]+'" stroke-dasharray="'+size+' 100" stroke-dashoffset="'+(-start)+'"/>';
   }).join('');
   return `<article><h3>${title}</h3><div class="sv-wheel"><div><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke-width="15"><circle cx="60" cy="60" r="48" stroke="#edf3f1"/>${arcs}</svg><b>${total?'₹':'—'}</b></div><ul>${items.map(([label,value],i)=>'<li><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="'+colors[i%8]+'"/></svg>'+esc(label)+'<b>'+money(value)+'</b></li>').join('')||'<li>No approved spend</li>'}</ul></div><small>Total · ${money(total)}</small></article>`;
 }
 function conversions(sum){
   return '<article><h3>Lead conversion</h3><div class="sv-bars">'+[['CRM wins','wins','leads','all leads'],['First payers','buyers','consumers','customer leads']].map(([title,key,base,label],i)=>{
     const a=sum(key),b=sum(base);
     return `<div><span>${title}</span><b>${pct(a,b)}</b><svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="4" fill="#eaf1ef"/><rect width="${b?Math.min(100,100*a/b):0}" height="4" fill="${colors[i]}"/></svg><small>${a} of ${b} ${label}</small></div>`;
   }).join('')+'</div><small>Lifetime attribution · IST</small></article>';
 }
 function chart(title,items,format,foot){
   const peak=Math.max(1,...items.map(i=>i[1]));
   return '<article><h3>'+title+'</h3><div class="mv-bars">'+items.map(([label,v])=>`<div title="${esc(label)} · ${format(v)}"><b>${format(v)}</b><svg viewBox="0 0 30 100" preserveAspectRatio="none" aria-hidden="true"><rect width="30" height="100" fill="#edf4f1"/><rect width="30" height="${100*v/peak}" y="${100-100*v/peak}" fill="#008464"/></svg><span>${esc(label)}</span></div>`).join('')+'</div><small>'+foot+'</small></article>';
 }
 function show(rows,detail=false,costs=[]){
   const sum=k=>rows.reduce((s,c)=>s+Number(c[k]||0),0);
   const groups=new Map();
   for(const c of rows)if(c.spend)groups.set(c.channel,(groups.get(c.channel)||0)+Number(c.spend));
   const budget=sum('budget'),spent=sum('spend'),pending=sum('pending');
   const summary='<div class="mv-strip">'+[['Campaigns',rows.length],['Total budget',money(budget)],['Budget used',pct(spent,budget)],['Leads',sum('leads')],['CRM wins',sum('wins')],['Cost per lead',sum('leads')?money(spent/sum('leads')):'—']].map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div>';
   if(!rows.length)return summary;
   const days=new Map();
   for(const c of costs)if(c.decision==='Approved')days.set(c.day,(days.get(c.day)||0)+Number(c.amount));
   const plot=detail?(days.size?chart('Approved ad spend',Array.from(days).sort(([a],[b])=>a.localeCompare(b)).slice(-6).map(([day,v])=>[day.slice(5),v]),money,'Last six spend dates · MM-DD'):'<article><h3>Approved ad spend</h3><p>No approved expense dates yet.</p></article>'):chart('Leads by campaign',[...rows].sort((a,b)=>b.leads-a.leads).slice(0,5).map(c=>[c.code,c.leads]),Number,'Top five by lead count · hover for full code');
   return summary+'<div class="sv mv">'+(detail?pie(spent+pending>budget?'Spend commitments · over budget':'Budget allocation',[['Approved',spent],['Pending',pending],['Available',Math.max(0,budget-spent-pending)]]):pie('Spend by channel',Array.from(groups).sort((a,b)=>b[1]-a[1])))+conversions(sum)+plot+'</div>';
 }
 return {show};
})();
