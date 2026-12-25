window.CEOCommand=root=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const money=n=>n==null?'—':(n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
 const rate=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
 const month=d=>new Date(d).toLocaleDateString('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'});
 const $=q=>root.querySelector(q);
 const table=(cols,rows)=>rows.length?'<div style="overflow:auto"><table><thead><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No records for this selection.</p>';
 const tiles=items=>'<div class="tx-summary">'+items.map(([label,value,note])=>'<article>'+esc(label)+'<strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>').join('')+'</div>';
 const calc=h=>({...h,revenue:h.fees+h.commission,contribution:h.fees+h.commission-h.payroll-h.spend-h.gateway,
  cash:h.entries?h.deposits-h.payouts-h.advances-h.refunds-h.gateway:null});
 const gap=h=>[!h.staff_count&&'payroll',h.spend==null&&'ad spend',h.gateway==null&&'gateway costs'].filter(Boolean);
 let turn=0;
 async function load(value){
  const n=++turn;
  root.textContent='Loading executive reports…';
  try{
   const d=await window.ZomealAPI.businessDashboard.workspace('ceo_command',{op:'month',args:value?{month:value+'-01'}:{}});
   if(n!==turn||!root.isConnected)return;
   const history=d.history.map(calc),h=history.at(-1),prev=history.at(-2);
   const partial=d.through.slice(0,7)===d.today.slice(0,7);
   const campaigns=d.campaigns||[],cities=d.cities||[];
   const delta=partial?'Month in progress':prev.revenue>0?((h.revenue-prev.revenue)*100/prev.revenue).toFixed(1)+'% vs previous month':'No positive comparison base';
   root.innerHTML=`<form class="desk-tools"><label>Reporting month · IST<input name="month" type="month" value="${d.month.slice(0,7)}" max="${d.today.slice(0,7)}" required></label>
   <button class="primary">Refresh</button><button type="button" id="csv">Export six months</button></form>
   <article class="desk-card" style="background:#064838;color:white"><small>EXECUTIVE SUMMARY · THROUGH ${d.through}</small>
   <h2 style="color:white">${money(h.revenue)} earned fees · ${h.deliveries} deliveries</h2>
   <div>${delta}. ${h.retained} of ${h.prior_customers} previous-month customers received meals again${partial?' so far':''}.</div></article>
   ${tiles([['Meal value',money(h.sales),'Ledger after reversals'],['Gateway collections',money(h.collected),'Not revenue'],['Returning customers',rate(h.retained,h.prior_customers),h.customers+' distinct recipients'],['Contribution',money(h.contribution),'Recorded costs only']])}
   <div class="desk-card"><h3>Six-month performance</h3>
    <select id="trendCEO" aria-label="Chart metric"><option value="revenue">Earned fees</option><option value="contribution">Contribution</option><option value="cash">Net settled entries</option><option value="customers">Customers</option><option value="deliveries">Deliveries</option></select>
    <div id="barsCEO"></div>
    <p>Current month includes activity so far. Past months can change with corrections.</p></div>
   <div class="desk-card" id="companyReport"></div>
   <div class="desk-card"><h3>Before company overhead</h3>
   ${table(['Meal commission','Platform fees','Gross payroll','Approved ads','Gateway fees','Contribution'],[[h.commission,h.fees,h.payroll,h.spend,h.gateway,h.contribution].map(money)])}
   <p>Commission plus platform fees less recorded payroll, advertising and gateway costs. Not net profit. Excludes other overhead, employer charges and taxes.</p>
   ${gap(h).length?'<strong>Missing entries treated as zero: '+gap(h).join(', ')+'. Check before relying on this figure.</strong>':''}</div>
   <div class="desk-card"><h3>Cash movement · settled external register</h3>
   ${table(['Collections','Partner payouts','Advances','Refunds','Gateway fees','Net movement'],[[h.deposits,h.payouts,h.advances,h.refunds,h.gateway,h.cash].map(money)])}
   <p>${h.entries||0} settled entries. Not a bank balance. Excludes transactions outside this register, including payroll and advertising payments.</p></div>
   <div class="desk-card"><h3>Employee costs</h3>
   ${table(['Cost department','Employees','Gross','Included bonuses','Net salary'],(d.staff||[]).map(s=>[s.department,s.headcount,money(s.gross),money(s.bonus),money(s.net)]))}
   <p>Approved payroll by salary month, regardless of transfer date.</p></div>
   <div class="desk-card"><h3>Retention & expansion</h3>
   ${table(['Month','Recipients','Retained','Retention','Deliveries'],history.map(v=>[month(v.m),v.customers,v.retained,rate(v.retained,v.prior_customers),v.deliveries]))}
   <h3>Delivery cities</h3>
   ${table(['City','Recipients','Prior month','Deliveries','Active kitchens now','Served PINs now','Review'],cities.map(c=>[c.city+(c.state?', '+c.state:''),c.customers||0,c.previous||0,c.meals||0,c.kitchens||0,c.served||0,c.city==='Unmapped'?'Check PINs':c.meals&&!c.kitchens?'Check coverage':!c.meals?'No deliveries':c.kitchens===1?'Single kitchen':'Covered']))}
   <p>Demand uses distinct recipients of delivered meals by PIN. People can appear in multiple cities. Coverage reflects enabled areas today, not historical capacity.</p></div>
   <div class="desk-card"><h3>Campaign returns · lifetime, all campaigns</h3>
   ${table(['Campaign','Channel','Spend','Leads','New payers','CAC','ROAS'],campaigns.map(c=>[c.title+(c.developing?' · provisional':''),c.channel,money(c.spend),c.leads,c.buyers,c.buyers?money(c.spend/c.buyers):'—',c.spend?(c.fees/c.spend).toFixed(2)+'×':'—']))}
   <p>Campaigns use their own 30-day acquisition and commission windows, not the selected calendar month.</p></div>
   <div class="desk-card"><h3>BIKI · daily operations</h3><p>Yesterday’s brief and live alerts. Choose another day independently of the financial report.</p><div id="dailyCEO"></div></div>`;
   $('form').onsubmit=e=>{e.preventDefault();load(e.target.elements.month.value)};
   $('#trendCEO').onchange=()=>{
    const k=$('#trendCEO').value,scale=Math.max(1,...history.map(v=>Math.abs(v[k]||0)));
    $('#barsCEO').innerHTML=history.map(v=>`<div style="display:grid;grid-template-columns:62px 1fr minmax(85px,auto);gap:12px;align-items:center;margin:12px 0">
     <span>${month(v.m)}</span><div style="background:#edf4ef;border-radius:4px"><div style="height:15px;border-radius:4px;background:${v[k]<0?'#c45839':'#008555'};width:${Math.abs(v[k]||0)*100/scale}%"></div></div>
     <strong style="text-align:right">${['customers','deliveries'].includes(k)?v[k]:money(v[k])}</strong></div>`).join('');
   };
   $('#trendCEO').onchange();
   $('#csv').onclick=()=>{
    const keys=['m','sales','collected','commission','fees','revenue','payroll','spend','gateway','contribution','deposits','payouts','advances','refunds','cash','customers','retained','prior_customers','deliveries'];
    const csv=[keys.map((k,i)=>i>0&&i<15?k+'_INR':k),...history.map(v=>keys.map((k,i)=>v[k]==null?'':i>0&&i<15?(v[k]/100).toFixed(2):v[k]))].map(r=>r.join(',')).join('\r\n');
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.download='Zomeal-executive-'+d.month.slice(0,7)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
   };
   if(window.CompanyReport)await window.CompanyReport($('#companyReport'),null,d.month);
   await window.BikiBrief($('#dailyCEO'),null);
  }catch(e){if(n===turn)root.textContent='Report unavailable: '+e.message;}
 }
 return load();
};
