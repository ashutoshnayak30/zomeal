package com.zomeal.provider

import android.content.Intent
import android.content.Context
import android.app.DatePickerDialog
import android.net.Uri
import androidx.compose.foundation.background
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val OBrand = Color(0xFF087F43)
private val OInk = Color(0xFF14221B)
private val OMuted = Color(0xFF68736D)
private val OMist = Color(0xFFF0F7F2)

@Composable
fun ProviderDailyOrdersScreen(repository: SupabaseProviderRepository, onDashboard: () -> Unit, onProfile: () -> Unit, onEarnings: () -> Unit, onCosts: () -> Unit, initialSlot: String = "AUTO") {
    val context = LocalContext.current
    val operationsZone = remember { java.util.TimeZone.getTimeZone("Asia/Kolkata") }
    val isoDate = remember { SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false; timeZone = operationsZone } }
    val friendlyDate = remember { SimpleDateFormat("EEE, dd MMM yyyy", Locale.ENGLISH).apply { timeZone = operationsZone } }
    var selectedDate by rememberSaveable { mutableStateOf(isoDate.format(Date())) }
    var slot by remember(initialSlot) { mutableStateOf(initialSlot.takeIf { it in setOf("LUNCH", "DINNER") } ?: currentAutomaticMealSlot()) }
    var automaticSession by rememberSaveable { mutableStateOf(currentAutomaticMealSlot()) }
    var observedToday by rememberSaveable { mutableStateOf(isoDate.format(Date())) }
    var dashboard by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf("ALL") }
    var manage by remember(slot, selectedDate) { mutableStateOf(false) }
    var routeAssigning by remember { mutableStateOf(false) }
    var routeMessage by remember { mutableStateOf<String?>(null) }
    var showSummary by rememberSaveable { mutableStateOf(false) }
    var lists by remember(slot,selectedDate){mutableStateOf(false)}
    var pendingShare by remember(slot,selectedDate) { mutableStateOf<Pair<JSONObject, List<JSONObject>>?>(null) }
    val requests = remember { OperationsRequestGate() }
    DisposableEffect(Unit) { onDispose { requests.invalidate() } }
    fun moveDate(days:Int){
        if (routeAssigning) return
        val calendar=Calendar.getInstance(operationsZone).apply{time=isoDate.parse(selectedDate)?:Date();add(Calendar.DAY_OF_MONTH,days)}
        selectedDate=isoDate.format(calendar.time)
    }
    fun openCalendar(){
        if (routeAssigning) return
        val calendar=Calendar.getInstance(operationsZone).apply{time=isoDate.parse(selectedDate)?:Date()}
        DatePickerDialog(context,{_,year,month,day->
            selectedDate=isoDate.format(Calendar.getInstance(operationsZone).apply{set(year,month,day,12,0,0);set(Calendar.MILLISECOND,0)}.time)
        },calendar.get(Calendar.YEAR),calendar.get(Calendar.MONTH),calendar.get(Calendar.DAY_OF_MONTH)).show()
    }
    fun load(quiet: Boolean = false) {
        val request = requests.next()
        val requestedSlot = slot
        val requestedDate = selectedDate
        if (!quiet) { loading = true; dashboard = null; pendingShare = null }
        error = null
        repository.loadDailyDashboard(requestedSlot,requestedDate) { result, message ->
            if (requests.accepts(request) && slot == requestedSlot && selectedDate == requestedDate) {
                if (result != null || !quiet) dashboard = result
                error = message ?: if (result == null) "Could not load orders. Please refresh." else null
                loading = false
            }
        }
    }
    LaunchedEffect(slot,selectedDate) { search = ""; statusFilter = "ALL"; routeMessage = null; load() }
    // Switch at 02:30 / 14:30 IST, independent of customer change cutoffs.
    // Poll only while visible; fresh data unlocks the manifest at either cutoff.
    LaunchedEffect(slot, selectedDate) {
        while (true) {
            kotlinx.coroutines.delay(15_000L)
            val activity = context as? androidx.activity.ComponentActivity
            if (activity != null && !activity.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) continue
            if (manage || routeAssigning || pendingShare != null || loading) continue
            val now = Calendar.getInstance(operationsZone)
            val today = isoDate.format(now.time)
            if (observedToday != today) {
                val followedToday = selectedDate == observedToday
                observedToday = today
                if (followedToday) { selectedDate = today; continue }
            }
            val nextSession = automaticMealSlot(now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE))
            if (selectedDate == today && automaticSession != nextSession) {
                automaticSession = nextSession
                if (slot != nextSession) { slot = nextSession; continue }
            }
            load(quiet = true)
        }
    }
    val isFinal = dashboard?.optBoolean("is_final") == true
    val preview = dashboard?.optBoolean("preview_mode") == true
    val unlockedForTesting = isFinal || preview
    var manifest by remember(dashboard) { mutableStateOf(jsonObjects(dashboard?.optJSONArray("manifest"))) }
    val visible = manifest.filter { customer ->
        val address = addressText(customer.optJSONObject("address"))
        val matchesSearch = search.isBlank() || listOf(customer.optString("customer_name"), customer.optString("main_course"), customer.optString("partner_area"), address).any { it.contains(search, true) }
        val matchesStatus = statusFilter == "ALL" || customer.optString("status") == statusFilter
        matchesSearch && matchesStatus
    }
    val grouped = visible.sortedBy { when(it.optString("status")) { "PAUSED" -> 2; "CANCELLED" -> 3; "DELIVERED" -> 1; else -> 0 } }
        .groupBy { when(it.optString("status")) { "PAUSED" -> "Paused"; "CANCELLED" -> "Cancelled"; "DELIVERED" -> "Delivered"; else -> "Active meals" } }
    val riderGroups = manifest.filter { isPreparationMeal(it) && it.optString("delivery_person").isNotBlank() && it.optString("status") in setOf("SCHEDULED", "PREPARING", "PACKING", "READY", "OUT_FOR_DELIVERY") }
        .groupBy { it.optString("delivery_person_id").ifBlank { it.optString("delivery_person") } }
        .map { (_, customers) -> customers.first() to customers }
    val unassignedCount = manifest.count { isPreparationMeal(it) && it.optString("status") != "DELIVERED" && it.optString("delivery_person").isBlank() }
    val metrics=dashboard?.optJSONObject("metrics")?:JSONObject()
    val commission=dashboard?.optJSONObject("commission")?:JSONObject()
    val packageBreakdown=jsonObjects(dashboard?.optJSONArray("package_breakdown"))
    val choices=jsonObjects(dashboard?.optJSONArray("choices"))

    if (manage) DeliveryManager(repository, dashboard?.optString("provider_id").orEmpty(), selectedDate, slot,
        if (isFinal) manifest else emptyList(), { manage = false }, {
            manage = false
            routeMessage = "Regular riders saved for lunch and dinner."
            lists=true
            load()
        })
    if(lists && pendingShare==null) PartnerWorkspace({lists=false},"Delivery lists",
        "${slot.lowercase().replaceFirstChar(Char::uppercase)} · $selectedDate",
        confirmButton={TextButton({lists=false}){ Text("Back to orders") }},
        text={LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp)){
            if(loading) item{LinearProgressIndicator(Modifier.fillMaxWidth())}
            else if(error!=null) item{Text(error.orEmpty())}
            else {
                item{RouteTag("${riderGroups.sumOf{it.second.size}} assigned · $unassignedCount pending",unassignedCount>0)}
                item{Text("Share privately",fontSize=16.sp,fontWeight=FontWeight.Bold)}
                items(riderGroups){(rider,customers)->
                    RoutePanel {
                        RoutePerson(rider.optString("delivery_person"),indianPhoneDisplay(rider.optString("delivery_person_phone")))
                        Text(customers.groupingBy{it.optString("partner_area").ifBlank{routeLabel(it.optJSONObject("address"))}}.eachCount().entries.joinToString(" · "){"${it.key} (${it.value})"},fontSize=13.sp)
                        OutlinedButton({pendingShare=rider to customers},Modifier.fillMaxWidth(),enabled=!routeAssigning && rider.optString("delivery_person_phone").isNotBlank(),shape=RoundedCornerShape(12.dp)){
                            Icon(Icons.Outlined.Send,null,Modifier.size(17.dp))
                            Text("  Preview WhatsApp list",fontSize=13.sp)
                        }
                    }
                }
            }
        }})
    pendingShare?.let { (rider, customers) ->
        var part by remember(rider){ mutableIntStateOf(0) }
        var snapshot by remember(rider){ mutableStateOf<List<String>?>(null) }
        var issue by remember(rider){ mutableStateOf("") }
        val gate=remember(rider){OperationsRequestGate()}
        DisposableEffect(rider){onDispose{gate.invalidate()}}
        val recipient=whatsappPhone(rider.optString("delivery_person_phone"))
        PartnerWorkspace({if(!routeAssigning) pendingShare=null},"Message preview","To "+rider.optString("delivery_person"),
            text={LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp)){
                if(issue.isNotBlank()) item{Text(issue,color=Color(0xFFB3261E),fontSize=12.sp)}
                item{RouteTag("$selectedDate · $slot · ${customers.size} to deliver")}
                item{RoutePanel{
                    Text("Confirm the rider before sharing private customer details.",fontSize=13.sp)
                    HorizontalDivider(color=OMist)
                    Text(snapshot?.getOrNull(part) ?: deliveryManifestText(slot,selectedDate,rider,customers,false),fontSize=13.sp,lineHeight=19.sp)
                }}
                item{Text("The latest assigned list is fetched when you open WhatsApp.",fontSize=12.sp,color=OMuted)}
            }},
            confirmButton = {
                Button(enabled=!routeAssigning,onClick = {
                    routeAssigning = true
                    issue=""
                    val request=gate.next()
                    repository.loadDeliveryShare(slot, selectedDate, rider.optString("delivery_person_id")) share@{ result, message ->
                        routeAssigning = false
                        if(!gate.accepts(request)) return@share
                        if(result==null){ issue=message?:"Could not refresh list.";return@share }
                        val fresh=jsonObjects(result.optJSONArray("customers"))
                        val phone=whatsappPhone(result.optString("rider_phone"))
                        fun identity(rows:List<JSONObject>)=rows.groupingBy {
                            Triple(it.optString("customer_name"),addressText(it.optJSONObject("address")),it.optString("main_course"))
                        }.eachCount()
                        if(phone!=recipient || !phone.matches(Regex("91[6-9][0-9]{9}")) || fresh.isEmpty() || identity(fresh)!=identity(customers)){
                            issue="Route changed. Reopen Orders and review the rider.";return@share
                        }
                        val pages=routePages(fresh,1600,{Uri.encode(it).length}) { records ->
                            deliveryManifestText(slot,selectedDate,rider,records,false)
                        }
                        when {
                            pages.isEmpty() -> issue="A single address is too long to share. Check the order."
                            snapshot!=null && snapshot!=pages -> issue="List changed. Reopen Orders and review the route."
                            snapshot==null && pages.size>1 -> snapshot=pages
                            !shareOnWhatsApp(context,phone,"Part ${part+1}/${pages.size}\n"+pages[part]) -> issue="Open WhatsApp or WhatsApp Business and try again."
                            part+1<pages.size -> part++
                            else -> pendingShare=null
                        }
                    }
                }) { Text(snapshot?.let{"WhatsApp ${part+1}/${it.size}"}?:"Open WhatsApp") }
            },
            dismissButton = { TextButton(enabled=!routeAssigning,onClick = { pendingShare = null }) { Text("Cancel") } }
        )
    }

    Scaffold(
        modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing),
        containerColor = Color(0xFFF7FAF7),
        topBar = {
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)).background(Brush.horizontalGradient(listOf(Color(0xFF006B3B), OBrand, Color(0xFFA9D73D))))) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onDashboard) { Icon(Icons.Outlined.ArrowBack, "Dashboard", tint = Color.White) }
                    Column(Modifier.weight(1f)) { Text("Daily orders & routes", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold); Text(if (loading) "Loading meal list…" else if (isFinal) "Final preparation list" else "Provisional preparation list", color = Color.White.copy(alpha = 0.9f), fontSize = ProviderType.caption) }
                    IconButton(onClick = { load() }) { Icon(Icons.Outlined.Refresh, "Refresh", tint = Color.White) }
                }
            }
        },
        bottomBar = { ProviderNavigation("Orders", onDashboard, {}, onEarnings, onCosts) }
    ) { padding ->
        LazyColumn(Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(start = 15.dp, end = 15.dp, top = 15.dp, bottom = 100.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
            item {
                Surface(color=Color.White,shape=RoundedCornerShape(16.dp),shadowElevation=1.dp){
                    Row(Modifier.fillMaxWidth().padding(horizontal=4.dp),verticalAlignment=Alignment.CenterVertically){
                        IconButton(onClick={moveDate(-1)}){Icon(Icons.Outlined.ChevronLeft,"Previous date",tint=OBrand)}
                        TextButton(onClick={openCalendar()},enabled=!routeAssigning,modifier=Modifier.weight(1f).heightIn(min=48.dp),shape=RoundedCornerShape(13.dp)){
                            Icon(Icons.Outlined.CalendarMonth,null,Modifier.size(18.dp));Spacer(Modifier.width(7.dp))
                            Text(friendlyDate.format(isoDate.parse(selectedDate)?:Date()),fontWeight=FontWeight.Bold,fontSize=12.sp)
                        }
                        IconButton(onClick={moveDate(1)}){Icon(Icons.Outlined.ChevronRight,"Next date",tint=OBrand)}
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    SlotOrderButton("Lunch", Icons.Outlined.WbSunny, slot == "LUNCH", Modifier.weight(1f), !routeAssigning) { slot = "LUNCH" }
                    SlotOrderButton("Dinner", Icons.Outlined.DarkMode, slot == "DINNER", Modifier.weight(1f), !routeAssigning) { slot = "DINNER" }
                }
            }
            if (loading) item { Box(Modifier.fillMaxWidth().height(180.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = OBrand) } }
            error?.let { item { OrderNotice(it, true); TextButton(onClick = { load() }) { Text("Retry loading", fontSize = ProviderType.body) } } }
            if (!loading && dashboard != null && !isFinal && !preview) item { OrderNotice("Customer details for $selectedDate unlock after ${operationsCutoff(dashboard)}. Until then, choices may still change.", false) }
            if (!loading && preview) item { OrderNotice("Preview mode is active. Customer details remain hidden until the production cutoff.", false) }
            if(!loading&&dashboard!=null){
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OrderStatusMetric("Active", metrics.optInt("active"), Color(0xFFE5F5EB), OBrand, Modifier.weight(1f))
                        OrderStatusMetric("Paused", metrics.optInt("paused", manifest.count { it.optString("status") == "PAUSED" }), Color(0xFFFFF5DE), Color(0xFFAD7100), Modifier.weight(1f))
                        OrderStatusMetric("Cancelled", metrics.optInt("cancelled", manifest.count { it.optString("status") == "CANCELLED" }), Color(0xFFFCECEF), Color(0xFFAF344D), Modifier.weight(1f))
                    }
                }
                item { Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                    if(!preview) dashboard?.optString("provider_id")?.takeIf{it.isNotBlank()}?.let { SubscriberAreas(repository,it,orders=true,onSaved={load(true)}){} }
                    TextButton(onClick = { showSummary = !showSummary }, modifier = Modifier.fillMaxWidth()) {
                    Text(if (showSummary) "Hide summary" else "Meal summary", fontSize = ProviderType.caption)
                    Icon(if (showSummary) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                } }
                }
                if (showSummary) {
                    item{OrderBusinessSummary(slot,metrics,commission)}
                    if(packageBreakdown.isNotEmpty())item{OrderPackageBreakdown(packageBreakdown)}
                    if(choices.isNotEmpty())item{OrderPreparationSummary(choices)}
                }
            }
            if (!loading && dashboard != null && !preview && selectedDate == isoDate.format(Date())) item {
                RoutePanel {
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        Icon(Icons.Outlined.Route,null,tint=OBrand)
                        Column(Modifier.weight(1f)){
                            Text("Delivery routes",fontWeight=FontWeight.Bold,fontSize=16.sp)
                            Text(if(!isFinal) "Assignment opens after cutoff" else "$unassignedCount pending · ${riderGroups.size} riders assigned",fontSize=12.sp,color=OMuted)
                        }
                    }
                Button(onClick = { manage = true }, enabled = !routeAssigning,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 49.dp),
                    shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(containerColor = OBrand)) {

                    Text(if(unassignedCount>0) "Assign riders →" else "Manage riders →", fontSize = ProviderType.body)
                }
                if(riderGroups.isNotEmpty()) TextButton({lists=true},Modifier.fillMaxWidth()){Text("Share delivery lists",fontSize=13.sp)}
                }
            }
            routeMessage?.let { message -> item { Text(message, color = OBrand, fontSize = ProviderType.caption) } }
            if (!loading && unlockedForTesting && manifest.isNotEmpty()) {
                item {
                    RouteSearch(search,"Search name, area or meal"){ search=it }
                }
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("ALL" to "All", "PAUSED" to "Paused", "CANCELLED" to "Cancelled").forEach { (code,label) ->
                            FilterChip(colors=FilterChipDefaults.filterChipColors(selectedContainerColor=OBrand,selectedLabelColor=Color.White),selected=statusFilter == code,onClick= { statusFilter = code }, label={ Text(label, fontSize = ProviderType.caption) }, modifier = Modifier.weight(1f).heightIn(min = 48.dp))
                        }
                    }
                }
                if(riderGroups.isNotEmpty() && selectedDate!=isoDate.format(Date())) item {
                    TextButton({lists=true}){Text("View delivery lists")}
                }
                grouped.forEach { (area, customers) ->
                    item { Text(area, color = OBrand, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 5.dp)) }
                    items(customers, key = { it.optString("meal_id") }) { customer -> CustomerOrderCard(customer) }
                }
            }
            if (!loading && isFinal && !preview && manifest.isEmpty()) item { OrderNotice("No ${slot.lowercase()} meals found for $selectedDate.", false) }
            item { Spacer(Modifier.height(5.dp)) }
        }
    }
}

@Composable
private fun OrderStatusMetric(label: String, count: Int, background: Color, foreground: Color, modifier: Modifier) {
    Surface(modifier, color = background, shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)) {
            Icon(when (label) { "Paused" -> Icons.Outlined.PauseCircle; "Cancelled" -> Icons.Outlined.Cancel; else -> Icons.Outlined.Groups }, null, tint = foreground, modifier = Modifier.size(20.dp))
            Text(count.toString(), color = foreground, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }
            Text(label, color = foreground, fontSize = ProviderType.caption)
        }
    }
}

@Composable
private fun OrderBusinessSummary(slot:String,metrics:JSONObject,commission:JSONObject){
    val active=metrics.optInt("active")
    val gross=metrics.optLong("gross_paise")
    val net=commission.optLong("provider_net_paise")
    val rate=commission.optDouble("rate_percent",Double.NaN)
    Surface(color=Color.White,shape=RoundedCornerShape(17.dp),shadowElevation=1.dp){
        Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(11.dp)){
            Row(verticalAlignment=Alignment.CenterVertically){
                Surface(color=OMist,shape=CircleShape){Icon(if(slot=="LUNCH")Icons.Outlined.WbSunny else Icons.Outlined.DarkMode,null,tint=OBrand,modifier=Modifier.padding(9.dp).size(19.dp))}
                Spacer(Modifier.width(9.dp));Column(Modifier.weight(1f)){Text("${slot.lowercase().replaceFirstChar(Char::uppercase)} order summary",color=OInk,fontSize=15.sp,fontWeight=FontWeight.Bold);Text("Meal value estimates · not your payout balance",color=OMuted,fontSize = ProviderType.caption)}
            }
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                OrderMetric("Orders",active.toString(),Icons.Outlined.Groups,Modifier.weight(1f))
                OrderMetric("Gross",formatOrderRupees(gross),Icons.Outlined.Payments,Modifier.weight(1f))
            }
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                OrderMetric("Estimated net",if (commission.has("provider_net_paise") && !commission.isNull("provider_net_paise")) formatOrderRupees(net) else "Unavailable",Icons.Outlined.AccountBalanceWallet,Modifier.weight(1f))
                OrderMetric("Delivery areas",metrics.optInt("areas").toString(),Icons.Outlined.LocationOn,Modifier.weight(1f))
            }
            Text("Zomeal commission: ${if (rate.isFinite()) formatRate(rate) + "%" else "unavailable"} · Earnings become payable according to your configured payout hold period.",color=OMuted,fontSize = ProviderType.caption,lineHeight=13.sp)
        }
    }
}

@Composable private fun OrderMetric(label:String,value:String,icon:androidx.compose.ui.graphics.vector.ImageVector,modifier:Modifier){
    Surface(modifier,color=OMist,shape=RoundedCornerShape(13.dp)){Column(Modifier.padding(11.dp)){Icon(icon,null,tint=OBrand,modifier=Modifier.size(18.dp));Spacer(Modifier.height(5.dp));Text(value,color=OInk,fontSize=15.sp,fontWeight=FontWeight.Bold);Text(label,color=OMuted,fontSize = ProviderType.caption)}}
}

@Composable private fun OrderPackageBreakdown(rows:List<JSONObject>){
    Surface(color=Color.White,shape=RoundedCornerShape(17.dp),shadowElevation=1.dp){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
        Text("Package-wise orders",color=OInk,fontSize=14.sp,fontWeight=FontWeight.Bold)
        Text("Lunch-only, dinner-only and combined-plan values are calculated separately.",color=OMuted,fontSize = ProviderType.caption)
        rows.forEachIndexed{index,row->
            if(index>0)HorizontalDivider(color=Color(0xFFE5ECE7))
            Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(row.optString("label"),color=OInk,fontSize = ProviderType.caption,fontWeight=FontWeight.SemiBold);Text("${row.optInt("customers")} customers · ${formatOrderRupees(row.optLong("average_value_paise"))}/meal",color=OMuted,fontSize = ProviderType.caption)};Text(formatOrderRupees(row.optLong("gross_paise")),color=OBrand,fontSize=12.sp,fontWeight=FontWeight.Bold)}
        }
    }}
}

@Composable private fun OrderPreparationSummary(rows:List<JSONObject>){
    Surface(color=Color.White,shape=RoundedCornerShape(17.dp),shadowElevation=1.dp){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text("Main-course preparation",color=OInk,fontSize=14.sp,fontWeight=FontWeight.Bold)
        rows.forEach{row->Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(OMist).padding(10.dp),verticalAlignment=Alignment.CenterVertically){Icon(Icons.Outlined.RestaurantMenu,null,tint=OBrand,modifier=Modifier.size(17.dp));Spacer(Modifier.width(7.dp));Text(row.optString("name"),color=OInk,fontSize = ProviderType.caption,fontWeight=FontWeight.SemiBold,modifier=Modifier.weight(1f));Text("${row.optInt("count")} meals",color=OBrand,fontSize = ProviderType.caption,fontWeight=FontWeight.Bold)}}
    }}
}

@Composable
private fun CustomerOrderCard(customer: JSONObject) {
    val phone = maskedCustomerPhone(customer.optString("phone"))
    Surface(color = Color.White, shape = RoundedCornerShape(16.dp), shadowElevation = 1.dp) {
        Column(Modifier.fillMaxWidth().padding(11.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                RoutePerson(customer.optString("customer_name").ifBlank{"Customer"},listOf(phone,customer.optString("partner_area")).filter{it.isNotBlank()}.joinToString(" · "),Modifier.weight(1f))
                StatusBadge(customer.optString("status"))
            }
            Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Outlined.RestaurantMenu, null, tint = OBrand, modifier = Modifier.size(17.dp)); Spacer(Modifier.width(6.dp)); Text("${customer.optString("meal_type").lowercase().replaceFirstChar(Char::uppercase)} · ${customer.optString("main_course").ifBlank { "Default main course" }}", color = OInk, fontSize = ProviderType.caption, fontWeight = FontWeight.SemiBold) }
            if (!isPreparationMeal(customer)) Text("Do not prepare or deliver", color = Color(0xFFB35B00), fontSize = ProviderType.caption, fontWeight = FontWeight.Bold)
            else Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(OMist).padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.LocalShipping, null, tint = OBrand, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(6.dp))
                Text("Delivery: ${customer.optString("delivery_person").ifBlank { "Not assigned" }}", color = if (customer.optString("delivery_person").isBlank()) Color(0xFFB35B00) else OBrand, fontSize = ProviderType.caption, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

private fun formatOrderRupees(paise:Long):String="₹"+java.text.NumberFormat.getIntegerInstance(Locale("en","IN")).format(paise/100)
private fun formatRate(value:Double):String=if(value%1.0==0.0)value.toInt().toString() else String.format(Locale.US,"%.2f",value)

@Composable private fun StatusBadge(status: String) { Surface(color = OMist, shape = CircleShape) { Text(status.replace('_',' ').lowercase().replaceFirstChar(Char::uppercase), color = OBrand, fontSize = ProviderType.caption, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)) } }

@Composable private fun SlotOrderButton(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, selected: Boolean, modifier: Modifier, enabled: Boolean = true, onClick: () -> Unit) { Button(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, shape = RoundedCornerShape(13.dp), colors = ButtonDefaults.buttonColors(containerColor = if(!selected) Color.White else if(label=="Lunch") Color(0xFFFFF2D6) else Color(0xFFEDE9FF), contentColor = if(!selected) OInk else if(label=="Lunch") Color(0xFF904900) else Color(0xFF593F9E))) { Icon(icon,null); Spacer(Modifier.width(6.dp)); Text(label,fontSize=14.sp,fontWeight=FontWeight.Bold) } }

@Composable private fun OrderNotice(text: String, error: Boolean) { Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if(error) Color(0xFFFFECEA) else Color(0xFFEAF5EC)).padding(13.dp)) { Icon(if(error) Icons.Outlined.ErrorOutline else Icons.Outlined.LockClock,null,tint=if(error) Color(0xFFB23A32) else OBrand); Spacer(Modifier.width(8.dp)); Text(text,color=if(error) Color(0xFF8D302A) else Color(0xFF345C43),fontSize = ProviderType.caption,lineHeight=16.sp) } }


private fun jsonObjects(array: JSONArray?): List<JSONObject> = if(array==null) emptyList() else (0 until array.length()).mapNotNull(array::optJSONObject)
private fun addressText(address: JSONObject?): String = if(address==null) "Address unavailable" else listOf(address.optString("house_number"),address.optString("address_line"),address.optString("locality"),address.optString("city"),address.optString("pincode")).filter{it.isNotBlank()}.joinToString(", ").ifBlank{address.toString()}
private fun routeLabel(address: JSONObject?): String = listOf(address?.optString("locality").orEmpty(), address?.optString("pincode").orEmpty()).filter { it.isNotBlank() }.joinToString(" ").ifBlank { "Other" }

private fun indianPhoneDisplay(raw: String): String {
    val digits = raw.filter(Char::isDigit).takeLast(10)
    return if (digits.length == 10) "+91 ${digits.take(5)} ${digits.takeLast(5)}" else raw
}

private fun whatsappPhone(raw: String): String {
    val digits = raw.filter(Char::isDigit)
    return if (digits.length == 10) "91$digits" else digits
}

private fun deliveryManifestText(slot: String, date: String, rider: JSONObject, customers: List<JSONObject>, preview: Boolean): String = buildString {
    appendLine("*Total meals to deliver: ${customers.size}*")
    if (preview) appendLine("*TEST / PREVIEW DATA*")
    appendLine("*Zomeal ${slot.lowercase().replaceFirstChar(Char::uppercase)} Delivery List*")
    appendLine("Date: ${date.ifBlank { "Today" }}")
    appendLine("Delivery partner: ${rider.optString("delivery_person")}")
    customers.forEachIndexed { index, customer ->
        val address = addressText(customer.optJSONObject("address"))
        appendLine()
        appendLine("*${index + 1}. ${customer.optString("customer_name").ifBlank { "Customer" }}*")
        appendLine("Phone: ${customer.optString("phone").ifBlank { "Unavailable" }}")
        appendLine("Address: $address")
        appendLine("Main course: ${customer.optString("main_course").ifBlank { "Default main course" }}")
    }
    appendLine()
    append("Customer data is confidential and must be used only for today's assigned deliveries.")
}

private fun shareOnWhatsApp(context: Context, phone: String, text: String):Boolean {
    val uri=Uri.parse("https://wa.me/$phone?text=${Uri.encode(text)}")
    return listOf("com.whatsapp","com.whatsapp.w4b").any { app ->
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW,uri).setPackage(app)) }.isSuccess
    }
}
