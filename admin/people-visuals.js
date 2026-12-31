window.PeopleVisuals=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const money=x=>Number(x||0).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
 const colors=['#008567','#615ad1','#ea9c28','#d55559'];
 function panel(title,content,caption){
   return '<article><h3>'+esc(title)+'</h3>'+content+'<small>'+esc(caption)+'</small></article>';
 }
 function pie(title,items,caption){
   const total=items.reduce((s,x)=>s+x[1],0);
   let start=0;
   const arcs=items.map(([,value],i)=>{
     if(!value)return '';
     const length=100*value/total,offset=start;start+=length;
     return '<circle cx="60" cy="60" r="48" pathLength="100" stroke="'+colors[i]+'" stroke-dasharray="'+length+' 100" stroke-dashoffset="'+(-offset)+'"/>';
   }).join('');
   return panel(title,`<div class="sv-wheel"><div><svg aria-hidden="true" viewBox="0 0 120 120" fill="none" stroke-width="15"><circle cx="60" cy="60" r="48" stroke="#e8efec"/>${arcs}</svg><b>${total}</b></div><ul>${items.map(([label,value],i)=>'<li><svg aria-hidden="true" width="10" height="10"><circle cx="5" cy="5" r="5" fill="'+colors[i]+'"/></svg>'+esc(label)+'<b>'+value+'</b></li>').join('')}</ul></div>`,caption);
 }
 function bars(title,items,caption){
   const peak=Math.max(1,...items.map(x=>Math.abs(x[1])));
   return panel(title,'<div class="sv-bars">'+items.map(([name,value],i)=>'<div><span>'+esc(name)+'</span><b>'+money(value)+'</b><svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="4" fill="#edf3f1"/><rect width="'+100*Math.abs(value)/peak+'" height="4" fill="'+(name==='Net salary'?'#006047':name==='Total deductions'?'#d55559':colors[i%4])+'"/></svg></div>').join('')+'</div>',caption);
 }
 function pay(p){
   return '<div class="sv hv-pay">'+bars('Salary breakdown',[['Earned salary',p.earned],['Incentives',p.bonus],['Total deductions',p.deductions],['Net salary',p.net]].map(([k,v])=>[k,Number(v||0)]),'Selected components · full calculation below')+pie('Calendar days',[['Payable',+p.days],['Unpaid',+p.unpaid]],p.attendance+' attendance day'+(Number(p.attendance)===1?'':'s')+' logged · separate from payable days')+'</div>';
 }
 function overview(d,month,used){
   const h=d.profile||{},pending=d.pending||[],exp=d.expenses||[],attendance=d.attendance||[];
   const cards=items=>'<div class="tx-summary">'+items.map(([label,v])=>'<article>'+label+'<strong>'+esc(v)+'</strong></article>').join('')+'</div>';
   let result='';
   if(d.hr){
     const sum=k=>exp.reduce((s,x)=>s+Number(x[k]||0),0);
     result+=`<div class="hv-label">Company · ${esc(month.slice(0,7))}</div>`+cards([['Leave requests pending · all',pending.length],['Approved gross',money(sum('gross'))],['Withheld',money(sum('withheld'))],['Approved net',money(sum('net'))]])+'<div class="sv">'+pie('Leave review queue',['Paid','Unpaid'].map(k=>[k,pending.filter(x=>x.kind===k).length]),'Requests across all employees')+bars('Approved net by department',exp.map(x=>[x.department,+x.net]).sort((a,b)=>b[1]-a[1]),exp.length?'Selected month · not payment status':'No approved payroll this month')+'</div>';
   }
   if(h.code){
     const days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate();
     const durations=Array(days).fill(null);
     for(const t of attendance){
       const day=t.day||new Date(Date.parse(t.arrival)+19800000).toISOString().slice(0,10);
       if(day.slice(0,7)===month.slice(0,7)&&t.departure)durations[+day.slice(8,10)-1]=Math.max(0,Math.floor((Date.parse(t.departure)-Date.parse(t.arrival))/60000));
     }
     const peak=Math.max(480,...durations),mins=durations.reduce((s,x)=>s+(x||0),0);
     const left=Number(h.paid_days)-used;
     result+='<div class="hv-label">'+esc(h.employee)+' · '+esc(h.code)+'</div>'+cards([['Attendance days',attendance.length],['Hours on closed shifts',Math.floor(mins/60)+'h '+mins%60+'m'],['Paid days left',left]])+'<div class="sv">'+panel('Hours by day · IST','<div class="hv-days">'+durations.map((m,i)=>'<div title="Day '+(i+1)+': '+(m===null?'No closed shift':m+' min')+'"><svg aria-hidden="true" viewBox="0 0 10 100" preserveAspectRatio="none"><rect width="10" height="100" fill="#eef4f2"/><rect width="10" y="'+(100-100*m/peak)+'" height="'+100*m/peak+'" fill="#008567"/></svg>'+(i%7===0?i+1:'')+'</div>').join('')+'</div>','Closed shifts only · blank days do not imply absence')+pie('Paid leave · '+month.slice(0,4),[['Remaining',Math.max(0,left)],['Approved',used]],'Annual allowance · calendar days')+'</div>';
   }
   return result;
 }
 return {overview,pay};
})();
