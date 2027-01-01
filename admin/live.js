window.ZomealAPI=(()=>{const c=window.ZOMEAL_CONFIG||{},configured=c.supabaseAnonKey&&!c.supabaseAnonKey.startsWith('YOUR_');let token=null;
async function request(path,{method='GET',body,auth=true}={}){const headers={apikey:c.supabaseAnonKey,'Content-Type':'application/json'};if(auth&&token)headers.Authorization=`Bearer ${token}`;
 const sessionCheck=path==='/rest/v1/rpc/staff_workspace'&&body?.op==='session';
 let r;
 try{r=await fetch(`${c.supabaseUrl}${path}`,{method,headers,body:body?JSON.stringify(body):undefined})}
 catch(error){if(sessionCheck)throw Object.assign(Error('Workspace unavailable.'),{retrySession:true});throw error}
 if(!r.ok){
 if(sessionCheck&&(r.status===408||r.status===429||r.status>=500)){
   throw Object.assign(Error('Workspace temporarily unavailable.'),{retrySession:true});
 }
 const problem=await r.json().catch(()=>({}));
 if(r.status===429){
   const delay=Number(r.headers.get('Retry-After'));
   throw Error('Too many requests. Try again '+(delay>0?'in '+Math.ceil(delay)+' seconds.':'shortly.'));
 }
 if(path.startsWith('/auth/')&&r.status>=500)throw Error('Sign-in service unavailable. Try again shortly.');
 if(auth&&r.status===401&&headers.Authorization==='Bearer '+token){
   logout();location.replace(location.pathname);throw Error('Session expired.');
 }
 const action=path.split('?')[0].split('/').pop().replaceAll('_',' ');
 const detail=problem.message||problem.error_description||problem.msg||problem.error;
 throw new Error(path.startsWith('/auth/')?'Sign-in failed. Check the email and password or sign in again.':action+': '+(typeof detail==='string'?detail:'Unable to complete request ('+r.status+'). Refresh and try again.'));
}const text=await r.text();return text?JSON.parse(text):null}
async function login(email,password){const submit=()=> request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},auth:false});const s=await (navigator.locks?.request?navigator.locks.request('qa-admin-signin',submit):submit());if(!s?.access_token)throw Error('Incomplete sign-in response. Try again.');token=s.access_token;sessionStorage.setItem('zomeal_admin_session',JSON.stringify(s));return s}
async function restore(){try{let s=JSON.parse(sessionStorage.getItem('zomeal_admin_session'));if(!s?.access_token)return false;const expiresAt=Number(s.expires_at||0);if(expiresAt&&expiresAt<=Math.floor(Date.now()/1000)+30&&s.refresh_token){s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token},auth:false});sessionStorage.setItem('zomeal_admin_session',JSON.stringify(s))}token=s.access_token;return true}catch{logout();return false}}function logout(){token=null;sessionStorage.removeItem('zomeal_admin_session')}
async function queue(){return request('/rest/v1/admin_approval_queue?select=*&order=submitted_at.asc')}
async function createProvider(payload){return request('/rest/v1/rpc/admin_create_provider_draft',{method:'POST',body:{payload}})}
async function updateProvider(id,payload,reason){return request('/rest/v1/rpc/admin_update_provider',{method:'POST',body:{target_id:id,payload,change_reason:reason}})}
async function review(type,id,decision,reason=null){return type==='PROVIDER'?request('/rest/v1/rpc/admin_review_provider',{method:'POST',body:{target_id:id,decision,review_reason:reason}}):request('/rest/v1/rpc/admin_review_request',{method:'POST',body:{entity_type:type,target_id:id,decision,review_reason:reason}})}
async function saveProvider(id,payload,reason='Admin provider workspace save'){return request('/rest/v1/rpc/admin_save_provider_workspace',{method:'POST',body:{target_id:id,payload,change_reason:reason}})}
async function providerWorkspace(id){return request('/rest/v1/rpc/admin_provider_workspace',{method:'POST',body:{target_id:id}})}
async function providerMealReviews(id){return request('/rest/v1/rpc/admin_provider_meal_reviews',{method:'POST',body:{target_provider:id,target_limit:100}})}
async function providers(status=null,search=null){return request('/rest/v1/rpc/admin_provider_directory',{method:'POST',body:{status_filter:status,search_text:search}})}
async function saveDeliveryPeople(id,people){return request('/rest/v1/rpc/admin_save_delivery_people',{method:'POST',body:{target_provider_id:id,people}})}
async function uploadMedia(id,itemId,type,file,alt,isPrimary=false){const path=`${id}/admin/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'-')}`;const headers={apikey:c.supabaseAnonKey,Authorization:`Bearer ${token}`,'Content-Type':file.type,'x-upsert':'false'};const response=await fetch(`${c.supabaseUrl}/storage/v1/object/provider-media/${path}`,{method:'POST',headers,body:file});if(!response.ok)throw new Error((await response.json().catch(()=>({}))).message||'Photo upload failed');return request('/rest/v1/rpc/admin_register_provider_media',{method:'POST',body:{target_provider_id:id,target_menu_item_id:itemId,media_kind:type,object_path:path,mime:file.type,bytes:file.size,alt_text_value:alt,is_primary_value:isPrimary}})}
async function replaceMenu(id,menu){return request('/rest/v1/rpc/admin_replace_provider_menu',{method:'POST',body:{target_provider_id:id,menu_payload:menu}})}
async function enrichItem(id,details){return request('/rest/v1/rpc/admin_enrich_menu_item',{method:'POST',body:{target_item_id:id,item_description:details.description,ingredient_list:details.ingredients,allergen_list:details.allergens,nutrition:details.nutrition}})}
async function mediaUrl(path,bucket='provider-media'){
 if(!['provider-media','provider-documents'].includes(bucket)||path.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('Invalid media location');
 path=path.split('/').map(encodeURIComponent).join('/');
 const r=await fetch(`${c.supabaseUrl}/storage/v1/object/authenticated/${bucket}/${path}`,{headers:{apikey:c.supabaseAnonKey,Authorization:`Bearer ${token}`}});if(!r.ok)throw new Error('Could not load photo');return URL.createObjectURL(await r.blob())}
async function manageStaff(action='list',payload={}){return request('/functions/v1/admin-staff-management',{method:'POST',body:{action,...payload}})}
async function accountAccess(){return request('/rest/v1/rpc/can_manage_accounts',{method:'POST',body:{}})}
async function accountSearch(search_text,page_number=0){return request('/rest/v1/rpc/super_admin_account_search',{method:'POST',body:{search_text,page_number}})}
async function customerDirectory(search_text='',customer_filter='ALL',page_number=0){return request('/rest/v1/rpc/admin_customer_directory',{method:'POST',body:{search_text,customer_filter,page_number}})}
async function lowWalletCustomers(search_text='',page_number=0){return request('/rest/v1/rpc/admin_low_wallet_customers',{method:'POST',body:{search_text,page_number}})}
async function notifyLowWalletCustomer(target_customer,target_title,target_message){return request('/rest/v1/rpc/admin_notify_low_wallet_customer_custom',{method:'POST',body:{target_customer,target_title,target_message}})}
async function notifyAllLowWalletCustomers(target_title,target_message){return request('/rest/v1/rpc/admin_notify_all_low_wallet_customers_custom',{method:'POST',body:{target_title,target_message}})}
async function sendPushNotification(payload){return request('/functions/v1/send-fcm-notification',{method:'POST',body:payload})}
async function notificationCenter(search_text=''){return request('/rest/v1/rpc/admin_notification_center',{method:'POST',body:{search_text}})}
async function notificationPhoneCustomer(target_phone){return request('/rest/v1/rpc/admin_notification_phone_customer',{method:'POST',body:{target_phone}})}
async function accountDetail(target_kind,target_id,page_number=0){return request('/rest/v1/rpc/super_admin_account_detail',{method:'POST',body:{target_kind,target_id,page_number}})}
async function accountDeletePreview(target_kind,target_id){return request('/rest/v1/rpc/super_admin_deletion_preview',{method:'POST',body:{target_kind,target_id}})}
async function accountDelete(target_kind,target_id,confirmation,reason){return request('/rest/v1/rpc/super_admin_delete_account',{method:'POST',body:{target_kind,target_id,confirmation,reason}})}
async function accountCleanup(action,job_id){return request('/functions/v1/admin-account-cleanup',{method:'POST',body:{action,job_id}})}



function inviteLinkSession(){const hash=new URLSearchParams(location.hash.replace(/^#/,'')),accessToken=hash.get('access_token');if(!accessToken)return null;return{access_token:accessToken,refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600),token_type:hash.get('token_type')||'bearer'}}
function inviteAccessToken(){return new URLSearchParams(location.search).get('staff-invite')==='1'||Boolean(inviteLinkSession())}
function hasInviteLinkSession(){return Boolean(inviteLinkSession())}
async function completeInvite(email,otp,password){let session=inviteLinkSession();if(!session){const verify=await fetch(`${c.supabaseUrl}/auth/v1/verify`,{method:'POST',headers:{apikey:c.supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify({email,token:otp,type:'email'})});session=await verify.json().catch(()=>({}));if(!verify.ok||!session.access_token)throw new Error(session.msg||session.message||'The email OTP is invalid or expired')}const update=await fetch(`${c.supabaseUrl}/auth/v1/user`,{method:'PUT',headers:{apikey:c.supabaseAnonKey,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({password})});const updated=await update.json().catch(()=>({}));if(!update.ok)throw new Error(updated.msg||updated.message||'Could not create password');token=session.access_token;const finalized=new URLSearchParams(location.search).has('work')?await businessDashboard.workspace('staff_workspace',{op:'activate'}):await manageStaff('finalize_otp');sessionStorage.setItem('zomeal_admin_session',JSON.stringify(session));history.replaceState(null,'',location.pathname);return finalized}
async function updateMedia(id,alt,status,type,itemId=null){return request('/rest/v1/rpc/admin_update_provider_media',{method:'POST',body:{target_media_id:id,new_alt_text:alt,new_status:status,new_media_type:type,new_menu_item_id:itemId}})}
async function saveFormDraft(id,scope,payload){return request('/rest/v1/rpc/save_provider_form_draft',{method:'POST',body:{target_provider_id:id,scope_name:scope,draft_payload:payload}})}
async function getFormDraft(id,scope){return request('/rest/v1/rpc/get_provider_form_draft',{method:'POST',body:{target_provider_id:id,scope_name:scope}})}
async function payoutQueue(status=null,search=null){return request('/rest/v1/rpc/admin_payout_queue',{method:'POST',body:{status_filter:status,search_text:search}})}
async function payoutDetail(id){return request('/rest/v1/rpc/admin_payout_detail',{method:'POST',body:{target_request:id}})}
async function reviewPayout(id,status,paymentReference=null,note=null){return request('/rest/v1/rpc/admin_review_provider_payout',{method:'POST',body:{target_request:id,target_status:status,target_payment_reference:paymentReference,target_note:note}})}
async function financeSettings(){return request('/rest/v1/finance_configuration?select=payout_hold_hours,updated_at&singleton=eq.true')}
async function setPayoutHold(hours){return request('/rest/v1/rpc/admin_set_payout_hold_hours',{method:'POST',body:{target_hours:hours}})}
async function advanceCandidates(){return request('/rest/v1/rpc/desk_advance_candidates',{method:'POST',body:{}})}


async function advanceQueue(status=null){return request('/rest/v1/rpc/admin_advance_queue',{method:'POST',body:{status_filter:status}})}
async function reviewAdvance(id,status,paymentReference=null,note=null){return request('/rest/v1/rpc/admin_review_provider_advance',{method:'POST',body:{target_request:id,target_status:status,target_payment_reference:paymentReference,target_note:note}})}
async function setAdvanceApprovedAmount(id,amountPaise,note){return request('/rest/v1/rpc/admin_set_advance_approved_amount',{method:'POST',body:{target_request:id,target_approved_amount_paise:amountPaise,target_note:note}})}
async function allocateAdvance(providerId,amountPaise,purpose,paymentReference,note=null){return request('/rest/v1/rpc/admin_allocate_provider_advance',{method:'POST',body:{target_provider:providerId,target_amount_paise:amountPaise,target_purpose:purpose,target_payment_reference:paymentReference,target_note:note}})}
async function providerCommission(providerId=null){return request('/rest/v1/rpc/provider_commission_summary',{method:'POST',body:{target_provider:providerId}})}
async function setProviderCommission(providerId,basisPoints,note,agreed=true){return request('/rest/v1/rpc/admin_set_provider_commission',{method:'POST',body:{target_provider:providerId,target_basis_points:basisPoints,target_note:note,target_agreed:agreed}})}
async function payoutDestinationQueue(status=null){return request('/rest/v1/rpc/admin_payout_destination_queue',{method:'POST',body:{target_status:status}})}
async function reviewPayoutDestination(id,status,note=null){return request('/rest/v1/rpc/admin_review_payout_destination',{method:'POST',body:{target_destination:id,target_status:status,target_note:note}})}
async function financeReconciliation(fromDate,toDate){return request('/rest/v1/rpc/admin_finance_reconciliation',{method:'POST',body:{target_from:fromDate,target_to:toDate}})}
async function recordExternalTransaction(type,reference,amountPaise,occurredAt,status='SETTLED',note=null){return request('/rest/v1/rpc/admin_record_external_transaction',{method:'POST',body:{target_type:type,target_reference:reference,target_amount_paise:amountPaise,target_occurred_at:occurredAt,target_status:status,target_note:note}})}
async function reverseFinanceJournal(entryId,reason){return request('/rest/v1/rpc/admin_reverse_finance_journal',{method:'POST',body:{target_entry:entryId,target_reason:reason}})}
async function providerChangeQueue(status='PENDING',search=null){return request('/rest/v1/rpc/admin_provider_change_queue',{method:'POST',body:{status_filter:status,search_text:search}})}
async function providerChangeDetail(id){const detail=await request('/rest/v1/rpc/admin_provider_change_detail',{method:'POST',body:{target_request:id}});try{const areas=await request('/rest/v1/rpc/admin_provider_change_service_areas',{method:'POST',body:{target_request:id}});detail.before.service_areas=areas.service_areas||[]}catch{detail.before.service_areas=[]}return detail}
async function saveProviderChange(id,payload,note=null){return request('/rest/v1/rpc/admin_save_provider_change_request',{method:'POST',body:{target_request:id,revised_payload:payload,target_note:note}})}
async function reviewProviderChange(id,decision,note,payload){return request('/rest/v1/rpc/admin_review_provider_business_update',{method:'POST',body:{target_request:id,target_decision:decision,target_note:note,revised_payload:payload}})}
async function menuSync(id,apply=false){return request('/rest/v1/rpc/admin_menu_sync',{method:'POST',body:{target_request:id,apply_changes:apply}})}
async function datedMenuChanges(id=null,decision=null,note=null){return request('/rest/v1/rpc/admin_dated_menu_changes',{method:'POST',body:{target_id:id,decision,note}})}
async function websiteLeads(status=null,search=null){return request('/rest/v1/rpc/admin_website_leads',{method:'POST',body:{status_filter:status,search_text:search}})}
async function updateWebsiteLead(id,status){return request('/rest/v1/rpc/admin_update_website_lead',{method:'POST',body:{target_lead:id,target_status:status}})}
async function businessDashboard(fromDate,toDate){return request('/rest/v1/rpc/admin_business_dashboard',{method:'POST',body:{target_from:fromDate,target_to:toDate}})}
businessDashboard.workspace=(name,body)=>{if(!['desk_kitchen_gate','desk_leadership','desk_audit','desk_legal','desk_insights','desk_safety','desk_accounts_board','desk_partner_intake','investor_workspace','planning_workspace','company_workspace','company_results','ceo_command','biki_brief','marketing_workspace','support_workspace','people_workspace','team_workspace','sales_workspace','staff_workspace','admin_transactions','admin_ceo_report','admin_payment_register','admin_customer_action','admin_demo_workspace'].includes(name))throw new Error('Unknown workspace action');return request('/rest/v1/rpc/'+name,{method:'POST',body})};
async function referralSettings(){return request('/rest/v1/rpc/admin_referral_settings',{method:'POST',body:{}})}
async function updateReferralSettings(values){return request('/rest/v1/rpc/admin_update_referral_settings',{method:'POST',body:values})}
async function campaignPreview(kind,segment,targets=[],search_text=''){return request('/rest/v1/rpc/admin_campaign_preview',{method:'POST',body:{kind,segment,targets,search_text}})}
async function campaignSchedules(){return request('/rest/v1/rpc/admin_notification_schedules',{method:'POST',body:{}})}
async function mealReminders(payload=null){return request('/rest/v1/rpc/admin_meal_reminders',{method:'POST',body:{payload}})}
async function saveCampaign(payload){return request('/rest/v1/rpc/admin_save_notification_schedule',{method:'POST',body:{payload}})}
async function campaignState(target_id,target_state){return request('/rest/v1/rpc/admin_notification_schedule_state',{method:'POST',body:{target_id,target_state}})}
async function homeBanners(){return request('/rest/v1/home_banners?select=*&order=sort_order.asc,created_at.desc')}
async function saveHomeBanner(payload,expected_updated_at=null){return request('/rest/v1/rpc/admin_save_home_banner',{method:'POST',body:{payload,expected_updated_at}})}
async function deleteHomeBanner(target_id,expected_updated_at){return request('/rest/v1/rpc/admin_delete_home_banner',{method:'POST',body:{target_id,expected_updated_at}})}
function homeBannerUrl(path){if(!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(webp|jpg|png)$/.test(path||''))return '';return c.supabaseUrl+'/storage/v1/object/public/home-banners/'+path}
async function uploadHomeBanner(blob){if(blob.size>1048576)throw new Error('Image exceeds 1 MB after optimisation');const path='images/'+crypto.randomUUID()+'.webp';const r=await fetch(c.supabaseUrl+'/storage/v1/object/home-banners/'+path,{method:'POST',headers:{apikey:c.supabaseAnonKey,Authorization:'Bearer '+token,'Content-Type':'image/webp','x-upsert':'false'},body:blob});if(!r.ok)throw new Error((await r.json().catch(()=>({}))).message||'Upload failed');return path}
async function mealFeedback(offset=0){return request('/rest/v1/rpc/meal_feedback_feed',{method:'POST',body:{target_offset:offset}})}
async function reviewComplaint(id,status,note,amount=0){return request('/rest/v1/rpc/admin_meal_complaint_action',{method:'POST',body:{target_id:id,target_status:status,target_note:note,target_refund:amount}})}
async function complaintPhoto(path){const r=await fetch(c.supabaseUrl+'/storage/v1/object/authenticated/complaint-evidence/'+path,{headers:{apikey:c.supabaseAnonKey,Authorization:'Bearer '+token}});if(!r.ok)throw new Error('Photo unavailable');return URL.createObjectURL(await r.blob())}
const cashBook=()=>request('/rest/v1/rpc/partner_cash_book',{method:'POST',body:{finance:true}});
const reviewCash=(receipt_id,decision,bank_reference,reason)=>request('/rest/v1/rpc/admin_cash_review',{method:'POST',body:{receipt_id,decision,bank_reference,reason}});
const reviewTarget=target=>request('/rest/v1/rpc/admin_review_target',{method:'POST',body:{target}});
const transferTarget=request_id=>request('/rest/v1/rpc/admin_settlement_target',{method:'POST',body:{request_id}});
async function intakeUpload(path,kind,blob){
 if(!configured||!token)throw Error('Staff sign-in required');
 const bucket=kind==='KITCHEN'?'provider-media':'provider-documents';
 const r=await fetch(c.supabaseUrl+'/storage/v1/object/'+bucket+'/'+path,{method:'POST',headers:{apikey:c.supabaseAnonKey,Authorization:'Bearer '+token,'Content-Type':'image/jpeg','x-upsert':'false'},body:blob});
 if(!r.ok){
   const err=await r.json().catch(()=>({}));
   if(err.error!=='Duplicate'&&err.code!=='ResourceAlreadyExists')throw Error(err.message||'Upload failed');
 }
}
return{auditHistory:()=>request('/rest/v1/audit_logs?select=id,action,entity_type,occurred_at&order=occurred_at.desc,id.desc&limit=100'),deskDiscounts:body=>request('/rest/v1/rpc/desk_discounts',{method:'POST',body}),intakeUpload,reviewTarget,cashBook,reviewCash,transferTarget,datedMenuChanges,menuSync,mealFeedback,reviewComplaint,complaintPhoto,mealReminders,campaignPreview,campaignSchedules,saveCampaign,campaignState,customerDirectory,notificationPhoneCustomer,homeBanners,saveHomeBanner,deleteHomeBanner,homeBannerUrl,uploadHomeBanner,configured,login,restore,logout,queue,createProvider,updateProvider,review,saveProvider,providerWorkspace,providerMealReviews,providers,saveDeliveryPeople,uploadMedia,replaceMenu,enrichItem,mediaUrl,updateMedia,saveFormDraft,getFormDraft,payoutQueue,payoutDetail,reviewPayout,financeSettings,setPayoutHold,advanceCandidates,advanceQueue,reviewAdvance,setAdvanceApprovedAmount,allocateAdvance,providerCommission,setProviderCommission,payoutDestinationQueue,reviewPayoutDestination,financeReconciliation,recordExternalTransaction,reverseFinanceJournal,providerChangeQueue,providerChangeDetail,saveProviderChange,reviewProviderChange,websiteLeads,updateWebsiteLead,businessDashboard,referralSettings,updateReferralSettings,manageStaff,inviteAccessToken,hasInviteLinkSession,completeInvite,accountAccess,accountSearch,accountDetail,accountDeletePreview,accountDelete,accountCleanup,lowWalletCustomers,notifyLowWalletCustomer,notifyAllLowWalletCustomers,sendPushNotification,notificationCenter}})();
