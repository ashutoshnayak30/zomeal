window.SupportVisuals=(()=>{
 const {ring,bars}=window.SalesVisuals;
 const strip=items=>'<div class="cs-strip">'+items.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div>';
 const mins=n=>n==null?'—':Number(n).toLocaleString('en-IN',{maximumFractionDigits:1})+' min';
 function queue(data,page){
   const rows=data.rows||[],open=rows.filter(t=>t.state!=='Resolved');
   const count=fn=>open.filter(fn).length;
   const avg=k=>{
     const a=rows.filter(t=>t[k]!=null);
     return mins(a.length?a.reduce((s,t)=>s+Number(t[k]),0)/a.length:null);
   };
   const categories=new Map();
   for(const t of rows)categories.set(t.category,(categories.get(t.category)||0)+1);
   const breakdown=['Open','Working','Waiting','Resolved'].map(s=>[s,rows.filter(t=>t.state===s).length]);
   const fast=rows.filter(t=>t.first!=null).map(t=>Number(t.first));
   return '<p>Page '+(page+1)+' · Charts and metrics cover these '+rows.length+' tickets only · IST</p>'+
     strip([['Open cases',open.length],['Critical open',count(t=>t.priority==='Critical')],['Overdue',count(t=>t.late)],['Awaiting first reply',count(t=>t.first==null)],['Avg first reply',avg('first')],['Avg resolution',avg('resolution')]])+
     '<div class="sv">'+ring('Ticket status',breakdown,'All tickets on this page')+
     bars('Issues by category',[...categories].sort((a,b)=>b[1]-a[1]),rows.length?'Customer and partner tickets':'No matching tickets')+
     bars('First reply time',[['Under 15 min',fast.filter(n=>n<15).length],['15–59 min',fast.filter(n=>n>=15&&n<60).length],['1–4 hours',fast.filter(n=>n>=60&&n<240).length],['4 hours or more',fast.filter(n=>n>=240).length]],fast.length+' answered tickets · elapsed time')+'</div>';
 }
 function detail(t,messages){
   const events=(messages||[]).filter(m=>String(m.event).toLowerCase()==='escalate').length;
   return strip([['Priority',t.priority==='Critical'?'Critical':t.priority==='High'?'High':'Normal'],['First reply',mins(t.response_min)],['Resolution',mins(t.resolution_min)],['Escalations in history',events],['Meal complaint',t.complaint?'Linked':'None']]);
 }
 return {queue,detail};
})();
