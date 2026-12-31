window.PartnerDesk=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const fields={display_name:'Kitchen name',contact_person_name:'Owner contact name',support_phone:'Phone (10 digits)',business_address_line:'Kitchen address',business_city:'City',business_state:'State',business_pincode:'PIN code',description:'Kitchen description'};
 function network(layout,d){
   if(d.live?.onboarding==null)return;
   const days=d.series.slice(-7);
   const box=document.createElement('div');
   box.className='sv';
   box.innerHTML=SalesVisuals.ring('Kitchen registrations',[['Active',d.live.active_kitchens],['Pending approval',d.live.onboarding]],'Network · active and pending only')+
     SalesVisuals.bars('New registrations',days.map(x=>[x.day.slice(8)+'/'+x.day.slice(5,7),x.values.kitchens]),'Last seven days · IST · today partial');
   layout.querySelector('.pa').after(box);
 }
 async function photo(file){
   if(file.size>5000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Use JPG, PNG or WebP up to 5 MB each.');
   const img=await createImageBitmap(file);
   const canvas=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(img.width,img.height));
   canvas.width=Math.max(1,img.width*scale);canvas.height=Math.max(1,img.height*scale);
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
   return canvas.toDataURL('image/jpeg',.84);
 }
 function mount(layout,tasks,boss,scope,review){
   layout.classList.add('sv-sales','pa-layout');
   const title=layout.querySelector('h1');
   title.textContent='Partner onboarding';
   const group=k=>tasks.filter(t=>t.category===k);
   const progress=k=>{const a=group(k),n=a.filter(t=>t.status==='Done').length;
     return '<div>'+k+'<strong>'+n+' / '+a.length+'</strong><progress aria-label="'+k+'" value="'+n+'" max="'+Math.max(1,a.length)+'"></progress></div>'};
   const root=document.createElement('div');root.className='pa';
   root.innerHTML=`<div class="pa-strip"><div>Tasks complete<strong>${tasks.filter(t=>t.status==='Done').length} / ${tasks.length}</strong></div>
     ${['Document review','Catalogue','Partner training','Kitchen activation'].map(progress).join('')}</div>
     <details><summary>Build a kitchen profile · Photos &amp; registration</summary>
     <p>Kitchens handle cooking, packaging and delivery. Keep documents out of the photo gallery.</p>

     <form class="pa-form">${Object.entries(fields).map(([k,v])=>'<label>'+v+'<input required maxlength="'+(k==='description'?500:100)+'" name="'+k+'" '+(k==='support_phone'?'pattern="[0-9]{10}"':k==='business_pincode'?'pattern="[0-9]{6}"':'')+'></label>').join('')}
     <label>Kitchen photos · up to four<input multiple type="file" accept="image/png,image/jpeg,image/webp" data-images></label>
     <div data-gallery></div>
     ${boss?'':`<label>FSSAI document · required before activation<input type="file" accept="image/jpeg,image/png,image/webp" data-doc="FSSAI_DOCUMENT"></label><label>Other verification image · optional<input type="file" accept="image/jpeg,image/png,image/webp" data-doc="OTHER_DOCUMENT"></label><button class="primary" value="direct">Save draft &amp; upload for review</button>`}
     <label><input type="checkbox" required> Owner authorized this profile and these photos</label>

     ${boss?'<button value="create">Create draft &amp; upload photos</button>':''}</form>
     <p>${boss?'Check the directory for duplicates before creating a new draft. Approval is separate.':'Save directly for admin review.'}</p>
     <p role="status"></p></details>
     ${boss?'<details><summary>Kitchen registrations &amp; approval review</summary><div data-directory></div></details>':''}`;
   title.after(root);
   const $=s=>root.querySelector(s),form=$('form'),msg=$('[role=status]');
   let photos=[],busy=false,id=null,job=null;
   async function submitDirect(profile){
     if(!job){
       const files=photos.map(src=>({kind:'KITCHEN',src}));
       for(const input of root.querySelectorAll('[data-doc]')){
         if(input.files.length)files.push({kind:input.dataset.doc,src:await photo(input.files[0])});
       }
       job={profile,files,request_id:crypto.randomUUID(),index:0};
     }
     const rpc=(op,args)=>ZomealAPI.businessDashboard.workspace('desk_partner_intake',{op,args:{scope,...args}});
     if(!id){
       const result=await rpc('create',{profile:job.profile,request_id:job.request_id,consent:true});
       if(!result?.id)throw Error('Draft not confirmed');
       id=result.id;
     }
     while(job.index<job.files.length){
       const item=job.files[job.index];
       item.path??=id+'/assisted/'+crypto.randomUUID()+'.jpg';
       if(!item.uploaded){
         const blob=new Blob([Uint8Array.from(atob(item.src.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'});
         await ZomealAPI.intakeUpload(item.path,item.kind,blob);
         item.uploaded=true;
       }
       const result=await rpc('register',{kind:item.kind,path:item.path});
       if(!result?.media)throw Error('Registration not confirmed');
       job.index++;
     }
     job.done=true;
     msg.textContent='Draft '+id+' saved · '+job.index+' files submitted for review. Not activated.';
   }
   const show=()=>{$('[data-gallery]').innerHTML=photos.map((src,i)=>'<figure><img src="'+src+'" alt="Kitchen photo '+(i+1)+'"><button type="button" data-remove="'+i+'">Remove</button></figure>').join('');
     root.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{if(!busy){photos.splice(+b.dataset.remove,1);show()}})};
   async function guard(fn){
     if(busy)return;
     busy=true;msg.textContent='Working…';
     root.querySelectorAll('input,button').forEach(b=>b.disabled=true);
     try{await fn()}catch(e){msg.textContent=job?(id?'Draft '+id+' saved. ':'')+e.message+' Retry on this page.':(id?'Draft created. Check its gallery before retrying. ':'')+e.message}
     finally{busy=false;root.querySelectorAll('input,button').forEach(b=>b.disabled=job?job.done||b.value!=='direct':!!id&&!b.closest('[data-directory]'))}
   }
   $('[data-images]').onchange=e=>guard(async()=>{
     const files=[...e.target.files];e.target.value='';
     if(files.length+photos.length>4)throw Error('Maximum four photos.');
     photos.push(...await Promise.all(files.map(photo)));show();msg.textContent='Photos ready for review.';
     form.querySelector('[type=checkbox]').checked=false;
   });
   form.onsubmit=e=>{
     e.preventDefault();
     if(busy||job?.done)return;
     const profile=Object.fromEntries(Object.keys(fields).map(k=>[k,form.elements[k].value.trim()]));
     if(Object.values(profile).some(v=>!v)){msg.textContent='Complete each field.';return}
     if(!boss&&e.submitter?.value==='direct')return guard(()=>submitDirect(profile));
     if(!boss||e.submitter?.value!=='create')return;
if(!id)guard(async()=>{
       id=await ZomealAPI.createProvider(profile);
       if(!id)throw Error('Check the directory for the new draft.');
       for(const [i,src] of photos.entries()){
         const file=new File([Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0))],'kitchen-'+i+'.jpg',{type:'image/jpeg'});
         await ZomealAPI.uploadMedia(id,null,'KITCHEN',file,'Kitchen photo '+(i+1),false);
       }
       msg.textContent='Draft created with '+photos.length+' photos. Refresh the directory for review.';
     });
   };
   if(boss){
     const box=$('[data-directory]');
     box.innerHTML='<form><input aria-label="Kitchen name" placeholder="Kitchen name"><select aria-label="Registration status"><option value="">All registrations</option><option value="PENDING_APPROVAL">Pending approval</option><option value="DRAFT">Drafts</option><option value="ACTIVE">Active</option></select><button>Refresh directory</button></form><div></div>';
     const result=box.querySelector('div');
     box.querySelector('form').onsubmit=async e=>{
       e.preventDefault();result.textContent='Loading…';
       try{
         const rows=await ZomealAPI.providers(box.querySelector('select').value||null,box.querySelector('input').value.trim()||null);
         result.innerHTML=rows.map(r=>'<p><b>'+esc(r.display_name)+'</b> · '+esc(r.city)+' · '+esc(r.status)+' <button>Review profile</button></p>').join('')||'No matching kitchens.';
         result.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>review(rows[i]));
       }catch(err){result.textContent=err.message}
     };
     box.parentElement.ontoggle=()=>{if(box.parentElement.open)box.querySelector('form').requestSubmit()};
   }
 }
 return {mount,network};
})();
