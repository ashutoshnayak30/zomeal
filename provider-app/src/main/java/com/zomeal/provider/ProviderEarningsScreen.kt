package com.zomeal.provider

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import android.widget.Toast
import java.time.*
import kotlinx.coroutines.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

private val EBrand = Color(0xFF087F43)
private val EInk = Color(0xFF14221B)
private val EMuted = Color(0xFF68736D)
private val EMist = Color(0xFFF0F7F2)

@Composable
fun ProviderEarningsScreen(
    repository: SupabaseProviderRepository, onBikiSaved:()->Unit,
    onDashboard:()->Unit, onOrders:()->Unit, onProfile:()->Unit, onCosts:()->Unit
) {
    var page by rememberSaveable { mutableStateOf("Earnings & payouts") }
    var period by rememberSaveable { mutableStateOf("Today") }
    var refresh by remember { mutableIntStateOf(0) }
    var summary by remember { mutableStateOf<JSONObject?>(null) }
    var bank by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var request by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var receipt by remember { mutableStateOf<JSONObject?>(null) }
    val context = LocalContext.current
    val root = page=="Earnings & payouts"
    fun home(){ page="Earnings & payouts"; receipt=null }
    fun back(){
        when {
            root -> onDashboard()
            page=="Order earnings" -> page="Earnings breakdown"
            page=="Payout receipt" -> page="Payout history"
            page=="Payment help" && receipt!=null -> page="Payout receipt"
            else -> home()
        }
    }
    androidx.activity.compose.BackHandler(!root){back()}
    var simulations by remember {mutableStateOf(emptyList<JSONObject>())}
    DisposableEffect(refresh) {
        var live=true
        summary=null;bank=null;error=null
        simulations=emptyList()
        repository.loadDemoPayments { if(live) simulations=jsonList(it?.optJSONArray("runs")) }
        repository.loadEarningsSummary { s,e -> if(live){summary=s;error=e} }
        repository.loadPayoutDestination { b,_ -> if(live) bank=b }
        onDispose { live=false }
    }
    val available=summary?.optLong("available_paise",-1L) ?: -1L
    val choices=jsonList(bank?.optJSONArray("choices")).ifEmpty { listOfNotNull(bank?.takeIf{it.has("method")}) }
    var method by remember { mutableStateOf("") }
    val selected=choices.find { (if(it.optInt("slot")==2)"UPI2" else it.optString("method"))==method }
    val verified=selected?.optString("status")=="VERIFIED"
    var now by remember { mutableStateOf(OffsetDateTime.now()) }
    LaunchedEffect(page){while(true){now=OffsetDateTime.now();delay(15000)}}
    fun unlockAt(d:JSONObject)=runCatching{OffsetDateTime.parse(d.getString("submitted_at")).plusHours(24)}.getOrNull()
    fun displayTime(t:OffsetDateTime)=t.atZoneSameInstant(ZoneId.of("Asia/Kolkata")).format(java.time.format.DateTimeFormatter.ofPattern("dd MMM, h:mm a 'IST'",java.util.Locale.ENGLISH))
    val ready=verified && selected?.let{unlockAt(it)}?.let{!now.isBefore(it)}==true
    var manual by remember{mutableStateOf(false)}
    var note by remember{mutableStateOf("")}
    if(request) AlertDialog(onDismissRequest={if(!busy)request=false},
        title={Text(if(manual)"Cash pickup" else if(method=="BANK_TRANSFER")"Bank transfer" else "UPI transfer",fontSize=17.sp)},
        text={Column{
            Text("Request ${cashInr(available)} · "+if(manual)"Arrange collection with finance" else selected?.optString("masked_destination").orEmpty(),fontSize=13.sp)
            if(manual){
                Text("Collect cash in person. Enter who will collect it and where. A signed receipt is required.",fontSize=12.sp)
                OutlinedTextField(note,{note=it.take(180)},label={Text("Collector and pickup location",fontSize=12.sp)})
            }
        }},
        confirmButton={TextButton(enabled=!busy && available>=100000 && (if(manual)note.isNotBlank() else ready),onClick={
            busy=true
            repository.requestPayout(available,if(manual)"CASH" else method,if(manual)note else ""){ result ->
                busy=false;request=false;refresh++
                Toast.makeText(context,result.message ?: "Check payout history",Toast.LENGTH_LONG).show()
            }
        }){Text("Confirm")}},dismissButton={TextButton(enabled=!busy,onClick={request=false}){Text("Cancel")}})
    val today=LocalDate.now(ZoneId.of("Asia/Kolkata"))
    val start=when(period){"Week"->today.minusDays((today.dayOfWeek.value-1).toLong());"Month"->today.withDayOfMonth(1);else->today}
    var month by remember { mutableStateOf(YearMonth.from(today)) }
    val statement=page=="Statements"
    val from=if(statement) month.atDay(1) else start
    val until=if(statement) month.atEndOfMonth() else today
    val entries=remember(from,until,refresh){ mutableStateOf<List<JSONObject>?>(null) }
    var problem by remember(from,until,refresh){mutableStateOf<String?>(null)}
    DisposableEffect(from,until,refresh){
        var live=true
        val all=mutableListOf<JSONObject>()
        fun read(m:LocalDate,cursor:JSONObject?=null){
            repository.transactionPage(m.toString(),cursor?.optString("created_at"),cursor?.optString("id")){res,err->
                if(!live)return@transactionPage
                if(res?.optJSONArray("entries")==null || err!=null){problem=err ?: "Ledger unavailable";return@transactionPage}
                val batch=jsonList(res.optJSONArray("entries")).take(50)
                all.addAll(batch)
                when {
                    res.optBoolean("has_more") && batch.isNotEmpty() && batch.last().optString("id")!=cursor?.optString("id") -> read(m,batch.last())
                    res.optBoolean("has_more") -> problem="Incomplete ledger. Refresh to retry."
                    m.plusMonths(1)<=until -> read(m.plusMonths(1))
                    else -> entries.value=all.distinctBy{it.optString("id")}.filter{posted(it) in from..until}
                }
            }
        }
        read(from.withDayOfMonth(1))
        onDispose{live=false}
    }
    val meals=remember(entries.value){entries.value.orEmpty().filter{it.optString("entry_type") in listOf("MEAL_EARNING","REVERSAL")}}
    val net=meals.sumOf{it.optLong("provider_net_paise")}
    val gap=summary?.optLong("shortfall_paise") ?: 0L
    val rate=summary?.optDouble("commission_rate_percent",Double.NaN) ?: Double.NaN
    val history=jsonList(summary?.optJSONArray("payout_requests"))
    val open=summary?.optJSONObject("open_payout") ?: history.firstOrNull{it.optString("status") in listOf("PENDING","APPROVED","PROCESSING")}
    val route=when(open?.optString("preferred_method")){"CASH"->"Cash pickup";"UPI"->"UPI transfer";else->"Bank transfer"}
    val deadline=runCatching{displayTime(OffsetDateTime.parse(open!!.getString("due_at")))}.getOrNull()
    val headline=when{
        open==null->"Available for payout"
        gap>0->"Adjusted balance"
        else->"Payout · "+open.optString("status").lowercase().replaceFirstChar{it.uppercase()}
    }
    val shown=open?.let{(it.optLong("amount_paise")-gap).coerceAtLeast(0L)} ?: available
    val detail=when{
        open==null->"After deductions"
        gap>0->"Finance review needed"
        else->route+(deadline?.let{"\nTarget: $it"} ?: "")
    }
    Scaffold(modifier=Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).imePadding(),
        containerColor=Color(0xFFFFFCF6),
        topBar={
            Row(Modifier.fillMaxWidth().background(EBrand,RoundedCornerShape(bottomStart=18.dp,bottomEnd=18.dp)).padding(vertical=6.dp),
                verticalAlignment=Alignment.CenterVertically){
                IconButton({back()}){Icon(Icons.Outlined.ArrowBack,"Back",tint=Color.White)}
                Column(Modifier.weight(1f)){
                    Text(page,color=Color.White,fontSize=17.sp,fontWeight=FontWeight.Bold)
                    Text(if(root)"Zomeal Partner" else "Earnings & payouts",fontSize=11.sp,color=Color.White)
                }
                if(page!="Bank account") IconButton({refresh++}){Icon(Icons.Outlined.Refresh,"Refresh",tint=Color.White)}
            }
        },bottomBar={ProviderNavigation("Earnings",onDashboard,onOrders,{home()},onCosts)}
    ){padding->
        Box(Modifier.padding(padding).consumeWindowInsets(padding)){
            if(page=="Bank account"){
                ProviderPayoutDetailsScreen(repository,embedded=true){home()}
                DisposableEffect(Unit){onDispose{refresh++}}
                return@Box
            }
            key(page){
                LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(14.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
                    if(error!=null)item{EarningsNotice(error!!,true)}
                    if(summary==null && error==null)item{LinearProgressIndicator(Modifier.fillMaxWidth(),color=EBrand)}
                    if(root || page in listOf("Earnings breakdown","Order earnings","Statements")){
                        if(problem!=null)item{EarningsNotice(problem!!,true)}
                        else if(entries.value==null)item{Text("Loading ledger…",fontSize=12.sp)}
                    }
                    when(page){
                        "Earnings & payouts"->{
                            item{Surface(onClick={page="Payout status"},contentColor=Color.White,color=Color(0xFF006940),shape=round){
                                Column(Modifier.fillMaxWidth().background(androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(Color(0xFF007445),Color(0xFF00683F)))).padding(start=14.dp,end=6.dp,top=10.dp,bottom=12.dp)){
                                    Row(verticalAlignment=Alignment.CenterVertically){
                                        Column(Modifier.weight(1f)){
                                            Text(headline,fontSize=14.sp,fontWeight=FontWeight.Bold)
                                            Text(if(available>=0)cashInr(shown) else "—",fontSize=24.sp,fontWeight=FontWeight.Bold)
                                            Text(detail,fontSize=12.sp,lineHeight=17.sp)
                                        }
                                        PartnerCardArt(true,Modifier.fillMaxWidth(.39f).aspectRatio(212f/178f))
                                    }
                                    HorizontalDivider(Modifier.padding(top=2.dp,bottom=8.dp,end=8.dp),color=Color.White.copy(alpha=.4f))
                                    Row(verticalAlignment=Alignment.CenterVertically) {
                                        Icon(Icons.Outlined.Info,null,Modifier.size(15.dp))
                                        Text(if(open!=null)"  View status and payout history  ›" else "  ₹1,000 minimum · View payout options  ›",fontSize=12.sp)
                                    }
                                }
                            }}
                            item{PeriodTabs(listOf("Today","Week","Month"),period){period=it}}
                            item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                MetricBox("Delivered",if(entries.value==null)"—" else meals.count{it.optString("entry_type")=="MEAL_EARNING"}.toString(),EMist,Modifier.weight(1f))
                                MetricBox("Net earnings",if(entries.value==null)"—" else cashInr(net),sand,Modifier.weight(1f))
                            }}
                            item{Sheet{
                                listOf("Payout options" to Icons.Outlined.Payments,"Customer cash" to Icons.Outlined.ReceiptLong,"Earnings breakdown" to Icons.Outlined.ReceiptLong,"Payout history" to Icons.Outlined.History,"Bank account" to Icons.Outlined.AccountBalance,"Statements" to Icons.Outlined.Description).forEach{(title,icon)->
                                    NavLine(if(title=="Bank account")"Bank or UPI" else title,icon){page=if(title=="Payout options")"Payout status" else title}
                                    HorizontalDivider(color=EMist)
                                }
                                Row(verticalAlignment=Alignment.CenterVertically){
                                    Box(Modifier.weight(1f)){NavLine("Payment help",Icons.Outlined.HelpOutline){receipt=null;page="Payment help"}}
                                    BikiAssistant(repository,docked=true,onSaved=onBikiSaved)
                                }
                            }}
                            item{NavLine("Business insights",Icons.Outlined.BarChart){page="Business insights"}}
                        }
                        "Business insights"->item{EarningsInfographics(repository,refresh,onCosts,rate)}
                        "Earnings breakdown"->if(entries.value!=null){
                            item{Text("Posted · $start – $today",fontSize=12.sp)}
                            items(listOf("LUNCH","DINNER")){slot->
                                val group=meals.filter{it.optString("meal_slot")==slot}
                                MetricBox(slot+" · "+group.count{it.optString("entry_type")=="MEAL_EARNING"}+" meals",cashInr(group.sumOf{it.optLong("provider_net_paise")}),if(slot=="LUNCH")sand else EMist,Modifier.fillMaxWidth())
                            }
                            item{Sheet{
                                Text("After commission",fontWeight=FontWeight.Bold)
                                MoneyRow("Commission", -meals.sumOf{it.optLong("commission_paise")})
                                if(rate.isFinite())Text("Current rate: ${formatRate(rate)}% · includes applicable GST",fontSize=11.sp,color=EMuted)
                                MoneyRow("Partner transfer fee",0)
                                HorizontalDivider()
                                MoneyRow("Net meal earnings",meals.sumOf{it.optLong("provider_net_paise")},true)
                                Text("Before separate adjustments and withholding",fontSize=11.sp,color=EMuted)
                                NavLine("View orders",Icons.Outlined.ReceiptLong){page="Order earnings"}
                            }}
                        }
                        "Order earnings"->orderList(meals)
                        "Payout status"->item{
                            if(available>=0){
                                Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
                                    Column(Modifier.fillMaxWidth().background(EBrand,round).padding(16.dp)){
                                        Text(headline,color=Color.White,fontSize=14.sp,fontWeight=FontWeight.Bold)
                                        Text(cashInr(shown),color=Color.White,fontSize=28.sp,fontWeight=FontWeight.Bold)
                                        Text(detail,color=Color.White,fontSize=12.sp)
                                        if(open!=null && gap==0L){
                                            Spacer(Modifier.height(12.dp))
                                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                                                listOf("Requested","Approved","Processing","Paid").forEachIndexed { index,label->
                                                    val reached=index<=listOf("PENDING","APPROVED","PROCESSING","PAID").indexOf(open.optString("status"))
                                                    Column(Modifier.weight(1f)){
                                                        Box(Modifier.fillMaxWidth().height(4.dp).background(if(reached)Color(0xFFFFCE54) else Color.White.copy(alpha=.3f),round))
                                                        Text(label,fontSize=10.sp,color=Color.White)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    OutlinedButton({page="Payout history"},Modifier.fillMaxWidth().heightIn(min=48.dp)){
                                        Icon(Icons.Outlined.History,null,tint=EBrand)
                                        Text("  View payout history",color=EBrand,fontSize=13.sp)
                                    }
                                    Sheet{
                                        MoneyRow("Available now",available,true)
                                        MoneyRow("Reserved for payout",summary!!.optLong("reserved_paise"))
                                        MoneyRow("Awaiting release",summary!!.optLong("pending_48h_paise"))
                                        if(gap>0)MoneyRow("Shortfall",gap)
                                        if(open==null && available<100000)Text("${cashInr(100000-available)} more to reach ₹1,000.",fontSize=12.sp)
                                    }
                                    Sheet{
                                        Text("Method for next request",fontWeight=FontWeight.Bold,fontSize=15.sp)
                                        if(open!=null)Text("Your current request is locked to $route. Choosing below won’t change it or send money.",fontSize=12.sp,color=EMuted)
                                        fun choose(key:String){method=key;manual=key=="CASH";note=""}
                                        @Composable fun option(key:String,title:String,subtitle:String){
                                            val chosen=method==key
                                            Row(Modifier.fillMaxWidth().background(if(chosen)EMist else Color(0xFFF7F8F8),round).clickable{choose(key)}.padding(10.dp),verticalAlignment=Alignment.CenterVertically){
                                                RadioButton(chosen,null,colors=RadioButtonDefaults.colors(selectedColor=EBrand))
                                                Spacer(Modifier.width(10.dp))
                                                Column{
                                                    Text(title,fontSize=13.sp,fontWeight=FontWeight.Bold)
                                                    Text(subtitle,fontSize=12.sp,color=EMuted,lineHeight=17.sp)
                                                }
                                            }
                                        }
                                        choices.forEach { d ->
                                            val key=if(d.optInt("slot")==2)"UPI2" else d.optString("method")
                                            val label=when(key){"BANK_TRANSFER"->"Bank transfer";"UPI2"->"UPI 2";else->"UPI 1"}
                                            val unlock=unlockAt(d)
                                            val state=when{
                                                d.optString("status")!="VERIFIED"->d.optString("status")
                                                unlock==null->"Refresh to check availability"
                                                now.isBefore(unlock)->"Verified · Hold ends "+displayTime(unlock)
                                                else->"Verified · Hold complete"
                                            }
                                            option(key,label+" · "+d.optString("masked_destination").takeLast(10),state)
                                        }
                                        option("CASH","Cash pickup","Collect in person with a signed receipt")
                                        NavLine("Manage bank and UPI",Icons.Outlined.AccountBalance){page="Bank account"}
                                        val reason=when{
                                            open!=null->"An existing payout is open. Contact finance if you need to change it."
                                            available<100000->"Minimum payout: ₹1,000"
                                            method.isBlank()->"Select a method above"
                                            !manual && !ready->"Wait for verification and the security hold to finish."
                                            summary?.has("minimum_paise")!=true->"Refresh to check eligibility"
                                            else->null
                                        }
                                        if(reason!=null)Text(reason,fontSize=12.sp,color=EMuted)
                                        Button({request=true},enabled=reason==null && !busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),colors=ButtonDefaults.buttonColors(containerColor=EBrand)){
                                            Text("Review payout",fontSize=13.sp)
                                        }
                                    }
                                    Spacer(Modifier.height(80.dp))
                                }
                            }
                        }
                        "Payout history"->{
                            if(simulations.isNotEmpty())item{Sheet{
                                Text("DEMO · No money transferred",fontSize=14.sp,fontWeight=FontWeight.Bold)
                                simulations.forEach { demo ->
                                    NavLine("Demo · "+cashInr(demo.optLong("amount_paise"))+" · "+demo.optString("status"),Icons.Outlined.ReceiptLong){receipt=demo; page="Payout receipt"}
                                }
                                Text("Live payouts below",fontSize=12.sp,color=EMuted)
                            }}
                            payoutList(history,{receipt=it;page="Payout receipt"},{page="Statements"})
                        }
                        "Payout receipt"->receipt?.let{row->item{Receipt(row){page="Payment help"}}}
                        "Statements"->item{Statement(month,entries.value,{month=it})}
                        "Customer cash"->item{CashPanel(repository,refresh){refresh++}}
                        "Payment help"->item{Help(receipt){page="Bank account"}}
                    }
                }
            }
        }
    }
}
@Composable private fun CashPanel(repo:SupabaseProviderRepository,version:Int,refresh:()->Unit){
    var data by remember(version){mutableStateOf<JSONObject?>(null)}
    var error by remember(version){mutableStateOf<String?>(null)}
    var search by remember{mutableStateOf("")}
    var customer by remember{mutableStateOf<JSONObject?>(null)}
    var amount by remember{mutableStateOf("")}
    var receipt by remember{mutableStateOf("")}
    var deposit by remember{mutableStateOf("")}
    var route by remember{mutableStateOf("Deduct from payout")}
    var busy by remember{mutableStateOf(false)}
    val context=LocalContext.current
    LaunchedEffect(version){repo.cashBook{d,e->data=d;error=e}}
    val paise=runCatching{amount.toBigDecimal().movePointRight(2).longValueExact()}.getOrDefault(0L)
    Sheet{
        Text("Cash collected from customers",fontWeight=FontWeight.Bold,fontSize=15.sp)
        Text("Finance verifies each receipt before wallet credit. Leave the number blank to generate one.",fontSize=12.sp)
        val autoId=rememberSaveable(customer?.optString("id")){"AUTO-"+java.util.UUID.randomUUID().toString().uppercase()}
        error?.let{EarningsNotice(it,true)}
        if(data==null)return@Sheet
        if(customer==null){
            OutlinedTextField(search,{search=it},label={Text("Subscriber name or last 4 digits",fontSize=12.sp)},modifier=Modifier.fillMaxWidth())
            if(search.trim().length>=2) jsonList(data?.optJSONArray("customers")).filter{(it.optString("name")+it.optString("last4")).contains(search.trim(),true)}.take(5).forEach{c->
                TextButton({customer=c}){Text(c.optString("name")+" · "+c.optString("last4"),fontSize=12.sp)}
            }
        }else TextButton({customer=null}){Text(customer!!.optString("name")+" · "+customer!!.optString("last4")+" · Change")}
        OutlinedTextField(amount,{if(it.matches(Regex("[0-9]{0,6}([.][0-9]{0,2})?")))amount=it},label={Text("Amount received (₹)")},keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth())
        OutlinedTextField(receipt,{receipt=it.uppercase().take(48)},label={Text("Receipt number (optional)")},modifier=Modifier.fillMaxWidth())
        PeriodTabs(listOf("Deduct from payout","Bank deposit"),route){route=it}
        val bank=route=="Bank deposit"
        if(bank){
            Text("Transfer this exact amount to Zomeal’s confirmed bank account first. One transfer per receipt.",fontSize=12.sp)
            OutlinedTextField(deposit,{deposit=it.uppercase().take(64)},label={Text("Bank UTR")},modifier=Modifier.fillMaxWidth())
        }else Text("Deduct the full cash amount from earnings. Any shortfall carries forward.",fontSize=12.sp)
        Button(enabled=!busy && customer!=null && paise in 1L..10000000L && receipt.matches(Regex("[A-Z0-9-]{0,48}")) && (!bank||deposit.matches(Regex("[A-Z0-9-]{6,64}"))),
            onClick={
                busy=true
                repo.reportCash(customer!!.getString("id"),paise,receipt.ifBlank{autoId},if(bank)deposit else ""){_,e->
                    busy=false;error=e
                    if(e==null){search="";customer=null;amount="";receipt="";deposit="";refresh();Toast.makeText(context,"Sent for finance verification",Toast.LENGTH_SHORT).show()}
                }
            },modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=EBrand)){Text("Submit for verification")}
        Text("Recent receipts",fontWeight=FontWeight.Bold)
        jsonList(data?.optJSONArray("receipts")).forEach{c->
            MoneyRow(c.optString("customer")+" · "+c.optString("receipt"),c.optLong("amount_paise"))
            Text(c.optString("status")+" "+(if(c.isNull("note"))"" else c.optString("note")),fontSize=11.sp)
        }
    }
}
private val round=RoundedCornerShape(15.dp)
private val sand=Color(0xFFFFF0CC)
private fun cashInr(p:Long)=NumberFormat.getCurrencyInstance(Locale("en","IN")).format(java.math.BigDecimal.valueOf(p,2))
private fun posted(r:JSONObject)=OffsetDateTime.parse(r.getString("created_at")).atZoneSameInstant(ZoneId.of("Asia/Kolkata")).toLocalDate()
@Composable private fun Sheet(body:@Composable ColumnScope.()->Unit){
    Column(Modifier.fillMaxWidth().background(Color.White,round).padding(13.dp),verticalArrangement=Arrangement.spacedBy(8.dp),content=body)
}
@Composable private fun Primary(label:String,click:()->Unit){
    Button(click,Modifier.fillMaxWidth().heightIn(min=48.dp),shape=round,colors=ButtonDefaults.buttonColors(containerColor=EBrand)){ Text(label,fontSize=13.sp) }
}
@Composable private fun MetricBox(label:String,value:String,bg:Color,m:Modifier){
    Column(m.background(bg,round).padding(12.dp)){
        Text(label,fontSize=12.sp,color=EInk)
        Text(value,fontSize=19.sp,fontWeight=FontWeight.Bold,color=EInk)
    }
}
@Composable private fun NavLine(label:String,icon:ImageVector,click:()->Unit){
    Row(Modifier.fillMaxWidth().clickable(onClick=click).heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically){
        Icon(icon,null,Modifier.size(19.dp),tint=EBrand)
        Text(label,Modifier.weight(1f).padding(horizontal=9.dp),fontSize=13.sp,fontWeight=FontWeight.SemiBold)
        Icon(Icons.Outlined.ChevronRight,null)
    }
}
@Composable private fun PeriodTabs(values:List<String>,selected:String,pick:(String)->Unit){
    Row(Modifier.fillMaxWidth().background(EMist,round)){
        values.forEach{v->Surface(onClick={pick(v)},modifier=Modifier.weight(1f),shape=round,color=if(v==selected) Color(0xFFFFC341) else Color.Transparent){
            Box(Modifier.heightIn(min=46.dp),contentAlignment=Alignment.Center){Text(v,fontSize=12.sp,fontWeight=FontWeight.SemiBold)}
        }}
    }
}
private fun LazyListScope.orderList(meals:List<JSONObject>){
    item{OrderRows(meals)}
}
@Composable private fun OrderRows(meals:List<JSONObject>){
    var filter by remember{mutableStateOf("Lunch")}
    var query by remember{mutableStateOf("")}
    var limit by remember(query,filter){mutableIntStateOf(25)}
    val matches=meals.filter{it.optString("meal_slot").equals(filter,true) && it.optString("id").contains(query.trim(),true)}
    Column(verticalArrangement=Arrangement.spacedBy(9.dp)){
        PeriodTabs(listOf("Lunch","Dinner"),filter){filter=it}
        OutlinedTextField(query,{query=it},label={Text("Search ledger ID",fontSize=12.sp)},modifier=Modifier.fillMaxWidth(),singleLine=true)
        if(matches.isEmpty())EmptyEarnings("No matching meal earnings")
        matches.take(limit).forEach{r->key(r.optString("id")){
            var expanded by remember{mutableStateOf(false)}
            Sheet{
                NavLine("#"+r.optString("id").take(8)+"   "+cashInr(r.optLong("provider_net_paise")),Icons.Outlined.Restaurant){expanded=!expanded}
                if(expanded){
                    Text(r.optString("service_date")+" · "+r.optString("entry_type").replace('_',' '),fontSize=12.sp)
                    MoneyRow("Commission",-r.optLong("commission_paise"))
                    MoneyRow("Net",r.optLong("provider_net_paise"),true)
                }
            }
        }}
        if(limit<matches.size)TextButton({limit+=25}){Text("Show more")}
    }
}
private fun LazyListScope.payoutList(rows:List<JSONObject>,pick:(JSONObject)->Unit,download:()->Unit){
    item{
        var filter by remember{mutableStateOf("All")}
        val months=rows.map{it.optString("requested_at").take(7)}.distinct()
        var month by remember(months){mutableStateOf("All months")}
        var menu by remember{mutableStateOf(false)}
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Box{
                NavLine(month,Icons.Outlined.CalendarMonth){menu=true}
                DropdownMenu(menu,{menu=false}){(listOf("All months")+months).forEach{v->DropdownMenuItem(text={Text(v)},onClick={month=v;menu=false})}}
            }
            PeriodTabs(listOf("All","Paid","Processing","Failed"),filter){filter=it}
            Text("Latest 25 requests · by request month",fontSize=11.sp,color=EMuted)
            val visible=rows.filter{r->(month=="All months" || r.optString("requested_at").startsWith(month)) && when(filter){
                "Paid"->r.optString("status")=="PAID"
                "Processing"->r.optString("status") in listOf("PENDING","APPROVED","PROCESSING")
                "Failed"->r.optString("status") in listOf("FAILED","REJECTED")
                else->true
            }}
            if(visible.isEmpty())EmptyEarnings("No matching payouts")
            visible.forEach{r->Box(Modifier.clickable{pick(r)}){PayoutRequestCard(r)}}
            Primary("Download statement",download)
        }
    }
}
@Composable private fun Receipt(row:JSONObject,help:()->Unit){
    val paid=row.optString("status")=="PAID"
    val demo=row.optBoolean("demo")
    val lines=listOf("Payout ID" to row.optString("id"),"Requested" to row.optString("requested_at"),"Method" to row.optString("preferred_method"),"Paid at" to row.optString("paid_at"),"Reference" to row.optString("payment_reference")).filter{it.second.isNotBlank()&&it.second!="null"}
    Sheet{
        val amount=cashInr(row.optLong("amount_paise"))
        if(demo) Text("DEMO ONLY · No money transferred",fontWeight=FontWeight.Bold,color=EBrand)
        MetricBox(if(demo)"DEMO · "+row.optString("status") else row.optString("status"),amount,if(paid)EMist else sand,Modifier.fillMaxWidth())
        lines.forEach{(label,v)->Text(label,fontSize=11.sp,color=EMuted);androidx.compose.foundation.text.selection.SelectionContainer{Text(v,fontSize=13.sp)}}
        if(paid)Export(if(demo)"DEMO-Receipt" else "Receipt","PDF",listOf(if(demo)"DEMO ONLY - No funds sent - $amount" else "Paid $amount")+lines.map{it.first+": "+it.second})
        NavLine("Report an issue",Icons.Outlined.HelpOutline,help)
    }
}
@Composable private fun Statement(month:YearMonth,entries:List<JSONObject>?,pick:(YearMonth)->Unit){
    var report by remember{mutableStateOf("Earnings & deductions")}
    var format by remember{mutableStateOf("PDF")}
    Sheet{
        Row(verticalAlignment=Alignment.CenterVertically){
            IconButton({pick(month.minusMonths(1))}){Icon(Icons.Outlined.ChevronLeft,"Earlier month")}
            Text(month.format(java.time.format.DateTimeFormatter.ofPattern("MMMM yyyy")),Modifier.weight(1f),fontSize=14.sp,fontWeight=FontWeight.Bold)
            IconButton({pick(month.plusMonths(1))},enabled=month<YearMonth.now(ZoneId.of("Asia/Kolkata"))){Icon(Icons.Outlined.ChevronRight,"Next month")}
        }
        Text("Choose report",fontWeight=FontWeight.Bold,fontSize=14.sp)
        listOf("Earnings & deductions","Payouts","Commission invoices","Tax documents").forEach{v->
            Row(Modifier.fillMaxWidth().clickable{report=v},verticalAlignment=Alignment.CenterVertically){
                Text(v,Modifier.weight(1f),fontSize=13.sp)
                RadioButton(report==v,{report=v},colors=RadioButtonDefaults.colors(selectedColor=EBrand))
            }
        }
        if(report=="Commission invoices" || report=="Tax documents") EmptyEarnings("Contact support@zomeal.in for issued documents.")
        else if(entries!=null){
            PeriodTabs(listOf("PDF","CSV"),format){format=it}
            val rows=entries.filter{(it.optString("entry_type")=="PAYOUT")==(report=="Payouts")}
            if(rows.isEmpty())EmptyEarnings("No posted transactions in this month.")
            else Export("$report-$month",format,listOf("Posted,Type,Slot,Commission INR,Ledger net INR,Ledger ID")+rows.map{r->
                listOf(posted(r),r.optString("entry_type"),r.optString("meal_slot").replace("null",""),java.math.BigDecimal.valueOf(r.optLong("commission_paise"),2),java.math.BigDecimal.valueOf(r.optLong("provider_net_paise"),2),r.optString("id")).joinToString(",")
            })
        }
    }
}
@Composable private fun Export(name:String,format:String,lines:List<String>){
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val save=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument(if(format=="PDF")"application/pdf" else "text/csv")){uri->
        if(uri!=null)scope.launch{
            val success=withContext(Dispatchers.IO){runCatching{
                requireNotNull(context.contentResolver.openOutputStream(uri)).use{out->
                    if(format=="CSV")out.write(lines.joinToString("\r\n").toByteArray())
                    else {
                        val pdf=android.graphics.pdf.PdfDocument()
                        try {
                        val paint=android.graphics.Paint().apply{textSize=10f}
                        lines.chunked(38).forEachIndexed{i,chunk->
                            val page=pdf.startPage(android.graphics.pdf.PdfDocument.PageInfo.Builder(842,595,i+1).create())
                            page.canvas.drawText("Zomeal Partner · $name",24f,26f,paint)
                            chunk.forEachIndexed{n,line->page.canvas.drawText(line.replace(",","    "),24f,50f+n*14,paint)}
                            pdf.finishPage(page)
                        }
                        pdf.writeTo(out)
                        } finally { pdf.close() }
                    }
                }
            }.isSuccess}
            Toast.makeText(context,if(success)"Saved" else "Unable to save",Toast.LENGTH_SHORT).show()
        }
    }
    Primary("Download $format"){save.launch("Zomeal-$name."+format.lowercase())}
}
@Composable private fun Help(row:JSONObject?,bank:()->Unit){
    val ctx=LocalContext.current
    var msg by remember{mutableStateOf("")}
    var proof by remember{mutableStateOf<android.net.Uri?>(null)}
    val attach=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()){proof=it}
    Sheet{
        row?.let{PayoutRequestCard(it)}
        NavLine("Check bank details",Icons.Outlined.AccountBalance,bank)
        Text("Contact support",fontSize=16.sp,fontWeight=FontWeight.Bold)
        OutlinedTextField(msg,{msg=it.take(500)},label={Text("Describe the issue",fontSize=12.sp)},minLines=4,modifier=Modifier.fillMaxWidth())
        TextButton({attach.launch("image/*")}){Text(if(proof==null)"Attach proof" else "Replace attached image")}
        if(proof!=null)TextButton({proof=null}){Text("Remove attachment")}
        Text("Review and send in your email app. Do not share PINs or OTPs.",fontSize=11.sp)
        Primary("Email support"){
            val intent=android.content.Intent(android.content.Intent.ACTION_SEND).apply{
                type=if(proof!=null)"image/*" else "text/plain"
                putExtra(android.content.Intent.EXTRA_EMAIL,arrayOf("support@zomeal.in"))
                putExtra(android.content.Intent.EXTRA_SUBJECT,"Payout help "+row?.optString("id").orEmpty())
                putExtra(android.content.Intent.EXTRA_TEXT,msg)
                proof?.let{putExtra(android.content.Intent.EXTRA_STREAM,it);addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)}
            }
            runCatching{ctx.startActivity(android.content.Intent.createChooser(intent,"Email Zomeal support"))}
                .onFailure{Toast.makeText(ctx,"Email support@zomeal.in",Toast.LENGTH_LONG).show()}
        }
    }
}


@Composable private fun MoneyRow(label: String, value: Long, strong: Boolean = false) { Row { Text(label, color = if (strong) EInk else EMuted, fontSize = if (strong) 13.sp else 11.sp, fontWeight = if (strong) FontWeight.Bold else FontWeight.Normal, modifier = Modifier.weight(1f)); Text((if (value < 0) "− " else "") + money(kotlin.math.abs(value)), color = if (strong) EBrand else EInk, fontSize = if (strong) 15.sp else 11.sp, fontWeight = FontWeight.Bold) } }

@Composable private fun PayoutRequestCard(item: JSONObject) {
    Surface(color = Color.White, shape = RoundedCornerShape(15.dp)) { Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(38.dp).clip(CircleShape).background(EMist), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.ReceiptLong, null, tint = EBrand) }
        Spacer(Modifier.width(9.dp)); Column(Modifier.weight(1f)) { Text(money(item.optLong("amount_paise")), color = EInk, fontSize = 14.sp, fontWeight = FontWeight.Bold); Text("${item.optString("preferred_method").replace('_', ' ')} · ${shortDate(item.optString("requested_at"))}", color = EMuted, fontSize = ProviderType.caption) }
        StatusPill(item.optString("status"))
    } }
}

@Composable internal fun LedgerEntryCard(item: JSONObject) {
    val type = item.optString("entry_type")
    val amount = item.optLong("provider_net_paise")
    val payout = amount < 0
    val label = when(type) { "PAYOUT" -> "Payout"; "REVERSAL" -> "Meal earning reversal"; "ADVANCE_RECOVERY" -> "Advance recovery"; "ADJUSTMENT" -> "Ledger adjustment"; "MEAL_EARNING" -> "${item.optString("meal_slot").lowercase().replaceFirstChar(Char::uppercase)} meal earning"; else -> type.replace('_', ' ').lowercase().replaceFirstChar(Char::uppercase).ifBlank { "Ledger entry" } }
    Surface(color = Color.White, shape = RoundedCornerShape(15.dp)) { Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(if (payout) Icons.Outlined.NorthEast else Icons.Outlined.SouthWest, null, tint = if (payout) Color(0xFFC6473D) else EBrand)
        Spacer(Modifier.width(9.dp)); Column(Modifier.weight(1f)) { Text(label, color = EInk, fontSize = 12.sp, fontWeight = FontWeight.Bold); Text(item.optString("service_date").ifBlank { shortDate(item.optString("created_at")) }, color = EMuted, fontSize = ProviderType.caption) }
        Text((if (payout) "− " else "+ ") + money(kotlin.math.abs(amount)), color = if (payout) Color(0xFFC6473D) else EBrand, fontSize = 12.sp, fontWeight = FontWeight.Bold)
    } }
}

@Composable private fun StatusPill(status: String) { Surface(color = when(status) { "PAID" -> Color(0xFFE5F5E9); "REJECTED", "CANCELLED" -> Color(0xFFFFECEA); else -> Color(0xFFFFF3D6) }, shape = CircleShape) { Text(status.lowercase().replaceFirstChar(Char::uppercase), color = EInk, fontSize = ProviderType.caption, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)) } }
@Composable private fun EarningsNotice(text: String, error: Boolean) { Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp)).background(if (error) Color(0xFFFFECEA) else Color(0xFFE8F5EB)).padding(12.dp)) { Icon(if (error) Icons.Outlined.ErrorOutline else Icons.Outlined.Info, null, tint = if (error) Color(0xFFB23A32) else EBrand); Spacer(Modifier.width(7.dp)); Text(text, color = if (error) Color(0xFF8D302A) else EInk, fontSize = ProviderType.caption, lineHeight = 14.sp) } }
@Composable private fun EmptyEarnings(text: String) { Text(text, color = EMuted, fontSize = ProviderType.caption, lineHeight = 16.sp, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).padding(14.dp)) }


private fun money(paise: Long): String = NumberFormat.getCurrencyInstance(Locale("en", "IN")).format(paise / 100.0)
private fun shortDate(value: String): String = value.takeUnless { it == "null" }.orEmpty().take(10).ifBlank { "Date unavailable" }
private fun formatRate(value: Double): String = if (value % 1.0 == 0.0) value.toInt().toString() else String.format(Locale.US,"%.2f",value).trimEnd('0').trimEnd('.')
private fun jsonList(array: JSONArray?): List<JSONObject> = if (array == null) emptyList() else (0 until array.length()).mapNotNull(array::optJSONObject)
