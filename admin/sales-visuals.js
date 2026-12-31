window.SalesVisuals=(()=>{
 const colors=['#008568','#5c62ce','#efa93e','#dd6264','#dce7e6'];
 const safe=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const n=v=>Math.max(0,Number(v)||0);
 function ring(title,items,caption){
   const total=items.reduce((a,x)=>a+x[1],0);
   let angle=0;
   const arcs=items.map(([,value],i)=>{
     if(!value)return '';
     const part=value/total*100,start=angle;angle+=part;
     return '<circle cx="60" cy="60" r="48" pathLength="100" stroke="'+colors[i]+'" stroke-dasharray="'+part+' 100" stroke-dashoffset="'+(-start)+'"/>';
   }).join('');
   return `<article><h3>${title}</h3><div class="sv-wheel"><div><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke-width="14"><circle stroke="#edf3f1" cx="60" cy="60" r="48"/>${arcs}</svg><b>${total}</b></div><ul>${items.map(([label,value],i)=>'<li><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="'+colors[i]+'"/></svg>'+safe(label)+'<b>'+value+'</b></li>').join('')}</ul></div><small>${caption}</small></article>`;
 }
 function bars(title,items,caption){
   const max=Math.max(1,...items.map(x=>x[1]));
   return '<article><h3>'+title+'</h3><div class="sv-bars">'+items.map(([label,value],i)=>'<div><span title="'+safe(label)+'">'+safe(label)+'</span><b>'+value+'</b><svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="4" fill="#eef3f3"/><rect width="'+100*value/max+'" height="4" fill="'+colors[i%4]+'"/></svg></div>').join('')+'</div><small>'+caption+'</small></article>';
 }
 return {
   ring,bars,
   tasks(tasks,types,manage,owner,label=k=>k){
     const count=s=>tasks.filter(t=>t.status===s).length;
     const breakdown=['Done','Working','Review','Blocked'].map(k=>[k,count(k)]);
     breakdown.push(['Other open',tasks.length-breakdown.reduce((a,x)=>a+x[1],0)]);
     return '<div class="sv">'+ring('Task status',breakdown,manage&&!owner?'All assigned team tasks':'Individual workload')+bars('Work by category',types.map(k=>[label(k),tasks.filter(t=>t.category===k).length]),'Assigned tasks, including completed work')+'</div>';
   },
   calls(sum,people,manager){
     const calls=sum('calls'),connected=sum('connected');
     const team=people.map(p=>[p.email,n(p.calls)]).sort((a,b)=>b[1]-a[1]).slice(0,5);
     return '<div class="sv">'+ring('Call outcomes',[['Connected',connected],['Not connected',Math.max(0,calls-connected)]],calls?Math.round(100*connected/calls)+'% connection rate':'No logged calls on this date')+bars(manager?'Team activity':'My activity',[['Unique leads called',sum('unique_leads')],['Follow-ups made',sum('followed')],['Verified wins',sum('wins')]],'Selected day · IST')+(manager&&team.length?bars('Calls by representative',team,'Top five by calls · selected day'):'')+'</div><div class="sv-now"><strong>Live queue</strong><span>'+sum('open')+' open with staff</span><span>'+sum('due')+' due now</span><button type="button" id="svDue">View due leads →</button></div>';
   }
 };
})();
