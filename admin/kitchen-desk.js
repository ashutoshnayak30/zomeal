window.KitchenDesk={
 mount(layout,department,manage,tasks,today){
   const ops=department==='Operations';
   layout.classList.add('sv-sales','kd');
   const title=layout.querySelector('h1');
   title.textContent=ops?'Kitchen operations':'Kitchen delivery oversight';
   const open=tasks.filter(t=>t.status!=='Done');
   const hero=document.createElement('div');
   hero.className='kd-top';
   hero.innerHTML=`<div><small>${manage?'TEAM':'MY WORK'} / ${ops?'OPERATIONS':'DELIVERY'}</small>
   <h2>${ops?'Kitchen readiness':'Delivery follow-up'}</h2>
   <p>Kitchen owners cook, pack and deliver with their own teams. ${ops?'Check readiness and resolve service issues with owners.':'Follow up with owners on coverage, delays and disputes.'}</p></div>
   <div><strong>${open.length}</strong>Open tasks</div><div><strong>${open.filter(t=>t.due===today).length}</strong>Due today</div>`;
   title.after(hero);
   const assign=layout.querySelector('form[data-op="create"]');
   if(assign)assign.closest('details').querySelector('summary').textContent='Assign internal follow-up';
 },
 meals(layout,data){
   const days=data.series.slice(-7),v=days.at(-1)?.values;
   if(v?.delivered==null)return;
   const {ring,bars}=window.SalesVisuals;
   const box=document.createElement('div');
   box.className='kd-data';
   const stats=[['Delivered',v.delivered],['Paused',v.paused],['Cancelled',v.cancelled]];
   const extra=[['Awaiting kitchen rider',data.live?.unassigned],['Active kitchens',data.live?.active_kitchens],['Active customers',data.live?.subscriptions]];
   box.innerHTML='<h3>Kitchen network · Today so far (IST)</h3><div class="kd-metrics">'+
     [...stats,...extra].filter(([,n])=>n!=null).map(([k,n])=>'<div>'+k+'<strong>'+Number(n).toLocaleString('en-IN')+'</strong></div>').join('')+
     '</div><div class="sv">'+ring('Meal status mix',stats,'Delivered, paused and cancelled meals only')+
     bars('Meals delivered by kitchens',days.map(d=>[d.day.slice(8)+'/'+d.day.slice(5,7),Number(d.values.delivered)]),'Service dates · DD/MM · Today is partial')+'</div>';
   layout.querySelector('.kd-top').after(box);
 }
};
