window.GrowthHub=(root,scope)=>{
 const rpc=(op,args={})=>window.ZomealAPI.businessDashboard.workspace('marketing_workspace',{op,args:{scope,...args}});
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const money=n=>(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const pct=(x,y)=>y?(100*x/y).toFixed(1)+'%':'—';
 const cost=(x,y)=>y?money(x/y):'—';
 const ratio=(x,y)=>y?(x/y).toFixed(2)+'×':'—';
 const channels=['Instagram','Facebook','Google','WhatsApp','Influencer','Offline','Referral','Other'];
 const option=(x,t=x)=>'<option value="'+esc(x)+'">'+esc(t)+'</option>';
 const pick=(name,values,first='')=>'<select required name="'+name+'">'+first+values.map(v=>option(v)).join('')+'</select>';
 const input=(label,name,type='text',attr='')=>'<label>'+label+'<input required name="'+name+'" type="'+type+'" '+attr+'></label>';
 const amount=label=>input(label,'amount','number','min="0.01" step="0.01"');
 const submit=(text,value='')=>'<button class="primary" value="'+value+'">'+text+'</button>';
 const table=(cols,rows)=>'<div style="overflow:auto"><table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const cards=map=>'<div class="tx-summary">'+Object.entries(map).map(([k,v])=>'<article>'+esc(k)+'<strong>'+esc(v)+'</strong></article>').join('')+'</div>';
 let code='',data,filter={},busy=false;
 const ownerSelect=()=>'<label>Campaign owner<select name="owner" required>'+option('','Choose Marketing staff')+(data.owners||[]).map(m=>option(m.id,m.email)).join('')+'</select></label>';
 const state=c=>c.status==='Live'?(data.today<c.starts?'Scheduled':data.today>c.ends?'Ended':'Live'):c.status;
 const hint='<p>Lifetime campaign cohorts · IST. CAC = approved spend / new paying customers. ROAS = first 30 days of net meal commission / approved spend. This is not profit.</p>';
 function overview(){
  const rows=(data.campaigns||[]).filter(c=>(!filter.channel||filter.channel===c.channel)&&(!filter.state||filter.state===state(c))&&
   [c.code,c.area,c.title].join(' ').toLowerCase().includes((filter.search||'').trim().toLowerCase()));
  const sum=k=>rows.reduce((n,c)=>n+c[k],0);
  const columns=['Campaign','Channel','Status','Budget','Approved','Pending','Leads','CRM wins','New payers','CAC','Fees','ROAS'];
  const values=c=>[c.channel,state(c),money(c.budget),money(c.spend),money(c.pending),c.leads,c.wins,c.buyers,cost(c.spend,c.buyers),money(c.fees),ratio(c.fees,c.spend)];
  root.innerHTML=`<h2>Campaign performance</h2><p>Lifetime results · IST · charts follow your filters</p>
   ${data.manage?`<details><summary>New campaign</summary><form data-op="create">
   ${input('Campaign name','title','text','maxlength="90"')}${input('Unique code','code','text','pattern="[a-zA-Z0-9_\\-]{3,32}" placeholder="BBSR-LUNCH"')}
   <label>Channel${pick('channel',channels)}</label>${input('Target area','area')}${ownerSelect()}
   ${input('Start','starts','date')}${input('End','ends','date')}${amount('Budget ₹')}${input('New customer goal','goal','number','min="1"')}
   ${submit('Save draft')}</form></details>`:''}
   <form data-op="filter"><input name="search" aria-label="Search campaigns" placeholder="Name, area or code">
   ${pick('channel',channels,option('','All channels')).replace('required','')}
   ${pick('state',['Draft','Scheduled','Live','Paused','Ended','Closed'],option('','All statuses')).replace('required','')}
   ${submit('Apply & refresh')}<button type="button" id="exportGrowth">Export CSV</button></form>
   ${cards({'Approved spend':money(sum('spend')),'Pending review':money(sum('pending')),'New payers':sum('buyers'),'Blended CAC':cost(sum('spend'),sum('buyers')),'Blended ROAS':ratio(sum('fees'),sum('spend'))})}
   ${MarketingVisuals.show(rows)}
   <h3>Campaigns · ${rows.length}</h3>
   ${table(columns,rows.map(c=>['<button data-tag="'+c.code+'">'+esc(c.title)+' · '+esc(c.code)+'</button><br>'+esc(c.area)+(c.developing?' · Provisional':'')+(c.spend+c.pending>c.budget?' · Over budget':''),...values(c)]))}
   ${rows.length?hint:'No campaigns in this selection.'}`;
  for(const [k,v] of Object.entries(filter))root.querySelector('[data-op=filter]').elements.namedItem(k).value=v;
  root.querySelector('#exportGrowth').onclick=()=>{
   const csv=[columns,...rows.map(c=>[c.code,...values(c)])].map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='Zomeal-campaigns-'+data.today+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
 }
 function detail(c){
  const owner=(data.owners||[]).find(m=>m.id===c.owner_id);
  root.innerHTML=`<button data-tag="">‹ All campaigns</button> <button data-tag="${code}">Refresh</button>
   <h2>${esc(c.title)} · ${code}</h2>
   <p>${esc(c.channel)} · ${esc(c.area)} · ${c.starts} to ${c.ends} · ${state(c)} · ${esc(owner?.email||'Reassignment needed')}</p>
   <p>Lead source: <strong>Campaign:${code}</strong> · Choose this code in Sales or Telecalling when entering a new lead. Existing leads keep their original source.</p>
   ${data.manage&&c.status!=='Closed'?`<form data-op="update">${ownerSelect()}${pick('status',['Live','Paused','Closed'])}
   <input type="hidden" name="version" value="${c.version}">${submit('Update owner / status')}</form>`:''}
   <p>Approved budget usage: ${pct(c.spend,c.budget)} · ${money(c.budget-c.spend)} left · ${money(c.pending)} pending</p>
   <progress max="${c.budget}" value="${Math.min(c.spend,c.budget)}"></progress>
   ${c.spend+c.pending>c.budget?'<p role="alert">Over budget including pending expenses. Review spend before continuing.</p>':''}
   ${cards({'Approved spend':money(c.spend),'New payers':c.buyers+' / '+c.goal,CAC:cost(c.spend,c.buyers),'Commission':money(c.fees),ROAS:ratio(c.fees,c.spend)})}
   ${MarketingVisuals.show([c],true,data.costs||[])}
   ${table(['Impressions','Clicks','CTR','Cost / click','Leads','Cost / lead','CRM wins','Win rate'],[[c.impressions,c.clicks,pct(c.clicks,c.impressions),cost(c.spend,c.clicks),c.leads,cost(c.spend,c.leads),c.wins,pct(c.wins,c.leads)]])}
   <p>${c.consumers} customer leads → ${c.buyers} first payers · ${pct(c.buyers,c.consumers)} conversion · Meal sales ${money(c.sales)} · Commission less ads ${money(c.fees-c.spend)}</p>
   ${hint}
   <p>${c.developing?'Provisional: attribution windows still open. ':''}Only customer leads matched by confirmed phone qualify. First non-test captured or partially refunded payment, or verified customer cash, within 30 days of lead creation. CRM wins include all lead types. Dashes mean no denominator.</p>
   <h3>Expense register</h3>
   ${!data.finance&&c.status!=='Draft'?`<details><summary>Record ad expense</summary>
    <p>Enter incremental totals only. Give each invoice line a unique reference. A different manager or Finance reviewer must approve.</p>
    <form data-op="expense">${input('Day','day','date','min="'+c.starts+'" max="'+(c.ends<data.today?c.ends:data.today)+'"')}
    ${input('Invoice / line reference','reference','text','maxlength="80"')}${amount('Spend ₹')}
    ${input('Impressions','impressions','number','min="0" value="0"')}${input('Clicks','clicks','number','min="0" value="0"')}
    ${input('Description','note','text','maxlength="200"')}${submit('Send for review')}</form></details>`:''}
   ${(data.costs||[]).map(k=>`<article class="desk-card"><strong>${k.day} · ${esc(k.reference)} · ${money(k.amount)} · ${k.decision}</strong>
    <p>${esc(k.note)} · ${k.impressions} impressions · ${k.clicks} clicks</p>
    ${k.reviewable?`<form data-op="review"><input type="hidden" name="id" value="${k.id}">${input('Review note','reason','text','maxlength="200"')}${submit('Approve','Approved')}<button value="Rejected">Reject</button></form>`:esc(k.reason||'Awaiting independent review')}</article>`).join('')||'No expenses recorded.'}`;
  const f=root.querySelector('[data-op=update]');
  if(f){f.elements.owner.value=c.owner_id;f.elements.status.value=c.status==='Draft'?'Live':c.status}
 }
 async function refresh(op,args={}){
  if(busy)return;busy=true;
  try{
   if(op){
    const result=await rpc(op,{...args,code:code||args.code});
    code=result.code;
   }
   data=await rpc('board',{code});
   const row=data.campaigns?.find(x=>x.code===code);
   if(row)detail(row);else{code='';overview()}
  }catch(e){
   if(!data||op===undefined)root.replaceChildren();
   const p=document.createElement('p');p.setAttribute('role','alert');p.textContent=e.message;
   root.prepend(p);p.scrollIntoView?.({block:'nearest'});
  }finally{busy=false}
 }
 root.onclick=e=>{if(!busy&&e.target.hasAttribute('data-tag')){code=e.target.dataset.tag;refresh()}};
 root.onsubmit=e=>{
  e.preventDefault();if(busy)return;
  const args=Object.fromEntries(new FormData(e.target)),op=e.target.dataset.op;
  if(op==='filter'){filter=args;return refresh()}
  if(args.status==='Closed'&&!confirm('Close this campaign permanently? Historical expenses can still be recorded.'))return;
  refresh(op==='review'?e.submitter.value:op,args);
 };
 return refresh();
};
