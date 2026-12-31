window.FinanceVisuals=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const ru=x=>x==null?'—':Number(x).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
 const palette=['#008363','#6158c4','#e99b29','#3182af','#cd5568'];
 const panel=(title,body,foot)=>'<article><h3>'+esc(title)+'</h3>'+body+'<small>'+esc(foot)+'</small></article>';
 function mix(title,items,foot){
   const ordered=items.filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
   if(ordered.length>5)ordered.push(['Other categories',ordered.splice(4).reduce((s,x)=>s+x[1],0)]);
   const total=ordered.reduce((s,x)=>s+x[1],0);
   let start=0;
   const arcs=ordered.map(([,amount],i)=>{
     const length=amount/total*100,offset=start;start+=length;
     return '<circle cx="60" cy="60" r="48" pathLength="100" stroke="'+palette[i]+'" stroke-dasharray="'+length+' 100" stroke-dashoffset="'+(-offset)+'"/>';
   }).join('');
   return panel(title,`<div class="sv-wheel"><div><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke-width="15"><circle cx="60" cy="60" r="48" stroke="#eaf0ee"/>${arcs}</svg><b>${total?Math.round(100*ordered[0][1]/total)+'%':'—'}</b></div><ul>${ordered.map(([label,value],i)=>'<li><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="'+palette[i]+'"/></svg>'+esc(label)+'<b>'+ru(value)+'</b></li>').join('')||'<li>No amounts recorded</li>'}</ul></div>`,total?foot+' · centre: largest share':foot);
 }
 function trend(title,rows,key,floor,foot){
   const values=rows.map(r=>r[key]),valid=values.filter(Number.isFinite);
   if(!valid.length)return panel(title,'<p>No recorded activity for this period.</p>',foot);
   const high=Math.max(0,...valid,floor??0),low=Math.min(0,...valid),range=high-low||1;
   const y=v=>12+124*(high-v)/range,x=i=>12+396*i/Math.max(1,rows.length-1);
   let path='',dots='';
   values.forEach((v,i)=>{
     if(!Number.isFinite(v))return;
     path+=(Number.isFinite(values[i-1])?'L':'M')+x(i)+' '+y(v)+' ';
     dots+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="4" fill="'+(v<(floor??0)?'#c94654':'#007d61')+'"><title>'+esc(rows[i].month)+' · '+ru(v)+'</title></circle>';
   });
   const guide=(v,color)=>'<path d="M0 '+y(v)+'H420" stroke="'+color+'" stroke-dasharray="5 4"/>';
   return panel(title,`<div class="fv-line"><strong>${ru(values.at(-1))}</strong> · ${esc(rows.at(-1).month)}<svg viewBox="0 0 420 148" role="img" aria-label="${esc(title)}">${guide(0,'#b7c9c2')}${floor==null?'':guide(floor,'#cf8217')}<path class="fv-stroke" d="${path}" stroke="#008363" stroke-width="3" fill="none" pathLength="1"/>${dots}</svg><div><span>${esc(rows[0].month)}</span><span>${esc(rows.at(-1).month)}</span></div></div>`,foot);
 }
 const tiles=items=>'<div class="tx-summary">'+items.map(([k,v])=>'<article>'+esc(k)+'<strong>'+ru(v)+'</strong></article>').join('')+'</div>';
 function history(data,summary=false){
   const rows=data.map(r=>({month:r.m.slice(0,7),profit:r.has_activity&&r.profit!=null?r.profit/100:null,burn:r.has_cash&&r.burn!=null?r.burn/100:null}));
   if(!rows.length)return '<p>No monthly report available.</p>';
   const last=rows.at(-1),h=data.at(-1);
   return (summary?'<h3>Recorded results · '+esc(last.month)+'</h3>'+tiles([['Revenue',h.revenue==null?null:h.revenue/100],['Operating result',last.profit],['Net cash burn',last.burn]]) :'')+'<div class="sv fv">'+trend('Operating result',rows,'profit',null,'Provisional · gaps indicate missing activity')+trend('Net cash burn',rows,'burn',null,'Negative means cash generated · not profit')+'</div>';
 }
 async function home(node,scope,today){
   try{
     const data=await window.ZomealAPI.businessDashboard.workspace('company_results',{op:'month',args:{scope,month:today.slice(0,7)+'-01'}});
     if(node.isConnected)node.innerHTML=history(data.history,true);
   }catch{if(node.isConnected)node.textContent='Monthly results unavailable. Open Company expenses to retry.'}
 }
 function expenses(bills,current,books,month){
   const groups=new Map();
   current.forEach(b=>groups.set(b.category,(groups.get(b.category)||0)+b.amount/100));
   const claims=bills.filter(b=>!b.vendor&&b.incurred.slice(0,7)===month.slice(0,7));
   const approved=claims.filter(b=>b.decision==='Approved');
   const totals=rows=>rows.reduce((s,b)=>s+b.amount/100,0);
   const paid=approved.reduce((s,b)=>s+b.paid/100,0);
   return '<div class="sv fv">'+mix(books?'Approved overhead':'Approved claims',Array.from(groups),month.slice(0,7)+' · by category, excluding ads')+mix('Reimbursements',[['Paid',paid],['Awaiting payment',totals(approved)-paid],['Pending review',totals(claims.filter(b=>b.decision==='Pending'))]],month.slice(0,7)+' · by claim amount, excluding rejected and voided')+'</div>';
 }
 function plan(rows,reserve){
   return '<div class="sv fv">'+trend('Projected closing cash',rows,'cash',reserve,'Dashed amber line · reserve '+ru(reserve))+mix('12-month fixed budget',['Payroll','Ads','Overhead'].map(label=>[label,rows.reduce((s,r)=>s+r[label.toLowerCase()],0)]),'Excludes variable costs and financing')+'</div>';
 }
 return {history,home,expenses,plan};
})();
