package com.zomeal.provider

import androidx.compose.foundation.clickable

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

private val KitchenGreen = Color(0xFF087F43)
private val KitchenInk = Color(0xFF14221B)
private val KitchenMuted = Color(0xFF68736D)

private data class PrepDish(val name:String,val amount:Long,val unit:String,val main:Boolean) {
    val id get() = "$main:$amount:$unit:$name"
}

@Composable
private fun PrepList(mains:List<PrepDish>, extras:List<PrepDish>, data:JSONObject, label:String, profile:JSONObject?, repository:SupabaseProviderRepository) {
    val date = data.optString("date")
    Text("What to cook",color=KitchenInk,fontSize=17.sp,fontWeight=FontWeight.Bold)
    mains.chunked(2).forEach { pair ->
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            pair.forEach { dish ->
                PrepCard(dish,repository,kitchenDishPhoto(profile,date,label,dish.name),pair.size==2,
                    Modifier.weight(1f))
            }
        }
    }
    if(extras.isNotEmpty()) Text("BASES & SIDES",color=KitchenGreen,fontSize=11.sp,fontWeight=FontWeight.Bold)
    extras.forEach { dish ->
        PrepCard(dish,repository,kitchenDishPhoto(profile,date,label,dish.name,false),false,
            Modifier.fillMaxWidth())
    }
}

@Composable
private fun PrepCard(dish:PrepDish, repo:SupabaseProviderRepository, path:String, grid:Boolean, modifier:Modifier) {
    val photo: @Composable () -> Unit = {
        val size = if(!dish.main) 34.dp else if(grid) 80.dp else 68.dp
        val frame = Modifier.size(size).clip(androidx.compose.foundation.shape.CircleShape)
        if(path.isNotBlank()) ProviderApprovedPhoto(repo,path,dish.name,frame,compact=true)
        else Icon(Icons.Outlined.Restaurant,null,frame.background(Color(0xFFE3EEDC)).padding(size/4),tint=KitchenGreen)
    }
    val amount: @Composable () -> Unit = {
        Text("${dish.amount} ${if(dish.amount==1L && dish.unit=="portions") "portion" else dish.unit}",color=KitchenGreen,fontWeight=FontWeight.Bold,fontSize=14.sp)
    }
    Surface(modifier=modifier,shape=RoundedCornerShape(14.dp),
        color=Color(0xFFF0F5E7)) {
        if(grid) {
            Box(Modifier.fillMaxWidth().padding(7.dp)) {
                Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally) {
                    photo()
                    Text(dish.name,fontSize=13.sp,fontWeight=FontWeight.Bold)
                    amount()
                }
            }
        } else Row(Modifier.heightIn(min=50.dp).padding(8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(7.dp)) {
            photo()
            Text(dish.name,Modifier.weight(1f),fontSize=13.sp,fontWeight=FontWeight.SemiBold)
            amount()
        }
    }
}

@Composable
fun ProviderDashboardScreen(repository: SupabaseProviderRepository, onBikiSaved: () -> Unit = {}, bannerMessage: String? = null, onDismissBanner: () -> Unit = {}, onOrders: () -> Unit, onEarnings: () -> Unit, onProfile: () -> Unit, onManageBusiness: () -> Unit, onOrdersForSession: (String) -> Unit = { onOrders() }, onNotifications: () -> Unit, onCosts: () -> Unit, onSignOut: () -> Unit) {
    var selectedSession by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(
        if (currentAutomaticMealSlot() == "DINNER") "Dinner" else "Lunch"
    ) }
    var lunch by remember { mutableStateOf<JSONObject?>(null) }
    var dinner by remember { mutableStateOf<JSONObject?>(null) }
    var lunchUpdated by remember { mutableStateOf("") }
    var dinnerUpdated by remember { mutableStateOf("") }
    var lunchError by remember { mutableStateOf<String?>(null) }
    var dinnerError by remember { mutableStateOf<String?>(null) }
    var refresh by remember { mutableIntStateOf(0) }
    var automaticSession by remember { mutableStateOf(currentAutomaticMealSlot()) }
    val context = androidx.compose.ui.platform.LocalContext.current
    var poll by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) {
        val dayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("Asia/Kolkata") }
        var observedDay = dayFormat.format(Date())
        while (true) {
            kotlinx.coroutines.delay(15_000L)
            val activity = context as? androidx.activity.ComponentActivity
            if (activity != null && !activity.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) continue
            val session = currentAutomaticMealSlot()
            val day = dayFormat.format(Date())
            if (session != automaticSession) {
                automaticSession = session
                selectedSession = if (session == "DINNER") "Dinner" else "Lunch"
                refresh++
            } else if (day != observedDay) {
                refresh++
            }
            else poll++
            observedDay = day
        }
    }
    var unread by remember { mutableIntStateOf(0) }
    var today by remember { mutableStateOf("") }
    var profile by remember { mutableStateOf<JSONObject?>(null) }
    val requests = remember { OperationsRequestGate() }
    DisposableEffect(Unit) { onDispose { requests.invalidate() } }
    LaunchedEffect(refresh,poll) {
        val request = requests.next()
        today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("Asia/Kolkata") }.format(Date())
        if(lunch?.optString("date")!=today) lunch=null
        if(dinner?.optString("date")!=today) dinner=null
        repository.loadProviderProfileHub { result, _ -> if (requests.accepts(request) && result!=null) profile = result }
        repository.loadDailyDashboard("LUNCH", today) { result, error ->
            if (requests.accepts(request)) { lunch = result; lunchUpdated = kitchenTimestamp(); lunchError = error ?: if (result == null) "Lunch counts could not be loaded." else null }
        }
        repository.loadDailyDashboard("DINNER", today) { result, error ->
            if (requests.accepts(request)) { dinner = result; dinnerUpdated = kitchenTimestamp(); dinnerError = error ?: if (result == null) "Dinner counts could not be loaded." else null }
        }
        repository.loadNotifications { result, _ -> if (requests.accepts(request)) unread = result?.optInt("unread_count") ?: 0 }
    }
    val selectedData = if (selectedSession == "Lunch") lunch else dinner
    val selectedError = if (selectedSession == "Lunch") lunchError else dinnerError
    val updated = if (selectedSession == "Lunch") lunchUpdated else dinnerUpdated
    val name = (lunch ?: dinner)?.optString("provider_name").orEmpty().ifBlank { "Your kitchen" }
    Scaffold(
        modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing),
        containerColor = Color(0xFFFFFCF5),
        bottomBar = {
            Column {
                Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1f)) {
                        if (selectedData != null && selectedError == null && !selectedData.optBoolean("preview_mode")
                            && (selectedData.optJSONObject("metrics")?.optInt("active") ?: 0) > 0) {
                            key(selectedSession, today) {
                                KitchenProgress(selectedData, selectedSession, repository, { onOrdersForSession(selectedSession.uppercase(Locale.US)) }) { refresh++ }
                            }
                        } else TextButton({ onOrdersForSession(selectedSession.uppercase(Locale.US)) }) { Text("View $selectedSession orders") }
                    }
                    BikiAssistant(repository, docked = true, onSaved = onBikiSaved)
                }
                ProviderNavigation("Dashboard", {}, onOrders, onEarnings, onCosts)
            }
        }
    ) { padding ->
        LazyColumn(Modifier.fillMaxSize().padding(padding), verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 16.dp)) {
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart=20.dp,bottomEnd=20.dp)).background(Brush.verticalGradient(0f to Color(0xFF005C3B),.68f to Color(0xFF007347),1f to Color(0xFF158858))).padding(horizontal = 10.dp, vertical = 12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = onProfile) {
                            Icon(Icons.Outlined.Menu, "Open profile", Modifier.size(26.dp), tint = Color.White)
                        }
                        Spacer(Modifier.width(4.dp))
                        Column(Modifier.weight(1f)) {
                            Text(name, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold,
                                maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            Text(kitchenDate(today), color = Color.White.copy(alpha=.9f), fontSize = 12.sp)
                        }
                        IconButton(onClick = { refresh++ }) { Icon(Icons.Outlined.Refresh, "Refresh meal counts", tint = Color.White) }
                        IconButton(onClick = onNotifications) {
                            BadgedBox(badge = { if (unread > 0) Badge { Text(if (unread > 99) "99+" else unread.toString()) } }) {
                                Icon(Icons.Outlined.NotificationsNone, "Notifications", tint = Color.White)
                            }
                        }
                    }
                }
                Row(Modifier.background(Brush.verticalGradient(listOf(Color(0x2521A86A),Color.Transparent))).padding(start=32.dp,end=32.dp,top=8.dp).fillMaxWidth()) {
                    listOf("Lunch","Dinner").forEach { slot ->
                        val lunchSlot = slot == "Lunch"
                        Box(Modifier.weight(1f).heightIn(min=48.dp).clickable { selectedSession = slot },contentAlignment=Alignment.Center) {
                        Surface(modifier=Modifier.fillMaxWidth(),
                            color=if(selectedSession!=slot) Color(0xFFFFF1D5) else if(lunchSlot) Color(0xFFFFC347) else Color(0xFFDDD3FF),
                            shape=RoundedCornerShape(24.dp)) {
                            Row(Modifier.heightIn(min=38.dp),horizontalArrangement=Arrangement.Center,verticalAlignment=Alignment.CenterVertically) {
                                Icon(if(lunchSlot) Icons.Outlined.WbSunny else Icons.Outlined.DarkMode,null,Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(slot,fontSize=13.sp,fontWeight=FontWeight.Bold)
                            }
                            }
                        }
                    }
                }
            }
            (lunch ?: dinner)?.optString("provider_id")?.takeIf { it.isNotBlank() }?.let { kitchen ->
                item(key = "subscribers-$kitchen") {
                    SubscriberAreas(repository,kitchen) { unread = it }
                }
            }
            bannerMessage?.let { message -> item {
                Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(message, Modifier.weight(1f), color = KitchenGreen, fontSize = 12.sp)
                    IconButton(onClick = onDismissBanner) { Icon(Icons.Outlined.Close, "Dismiss message") }
                }
            } }
            item {
                KitchenPreparation(selectedSession, selectedData, selectedError, updated, { refresh++ }, repository, profile)
            }
            if (selectedData != null && selectedError == null && !selectedData.optBoolean("preview_mode") && selectedData.optJSONObject("metrics")?.has("active") == true) {
                item { KitchenDelivery(selectedData) { onOrdersForSession(selectedSession.uppercase(Locale.US)) } }
                item { Text("Kitchen progress · Cooking → Packing → Delivery  ·  $updated",Modifier.padding(horizontal=16.dp),fontSize=12.sp,color=KitchenGreen) }
            }
            item {
                TextButton(onClick = { onOrdersForSession(selectedSession.uppercase(Locale.US)) }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 48.dp)) {
                    Icon(Icons.Outlined.ReceiptLong, null, Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("View $selectedSession orders")
                }
            }
        }
    }
}

@Composable
private fun KitchenPreparation(label: String, data: JSONObject?, error: String?, updated: String, retry: () -> Unit, repository: SupabaseProviderRepository, profile: JSONObject?) {
    Surface(Modifier.fillMaxWidth().padding(horizontal = 14.dp), color = Color.Transparent) {
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            when {
                error != null -> { Text(error, color = Color(0xFFB3261E), fontSize = 13.sp); TextButton(onClick = retry) { Text("Retry counts") } }
                data == null -> LinearProgressIndicator(Modifier.fillMaxWidth(), color = KitchenGreen)
                data.optBoolean("preview_mode") -> Text("Kitchen is not active. These are not confirmed cooking quantities.", color = KitchenMuted, fontSize = 13.sp)
                data.optJSONObject("metrics")?.has("active") != true || data.optJSONObject("metrics")?.isNull("active") == true -> {
                    Text("Meal totals are unavailable. Refresh before preparing food.", color = Color(0xFFB3261E), fontSize = 13.sp)
                    TextButton(onClick = retry) { Text("Retry counts") }
                }
                else -> {
                    val metrics = data.optJSONObject("metrics")
                    val active = metrics?.optInt("active") ?: 0
                    val final = data.optBoolean("is_final")
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Brush.horizontalGradient(listOf(Color(0xFF137C41),Color(0xFF007444),Color(0xFF00693F)))),
                        verticalAlignment=Alignment.CenterVertically) {
                        Column(Modifier.weight(1f).padding(start=16.dp,top=12.dp,bottom=12.dp)) {
                            Text(if(final) "TOTAL MEALS" else "TOTAL MEALS · Until ${operationsCutoff(data)}",color=Color.White,fontSize=12.sp,fontWeight=FontWeight.Bold)
                            Text("$active",color=Color.White,fontSize=40.sp,fontWeight=FontWeight.ExtraBold)
                            val subs = profile?.optInt("active_subscribers",-1)?.takeIf { it>=0 }
                            Row(verticalAlignment=Alignment.CenterVertically) {
                                Icon(Icons.Outlined.Group,null,Modifier.size(16.dp),tint=Color.White)
                                Spacer(Modifier.width(6.dp))
                                Text("${subs ?: "—"} active subscriber"+if(subs==1)"" else "s",color=Color.White,fontSize=12.sp)
                            }
                        }
                        PartnerCardArt(false, Modifier.fillMaxWidth(.47f).aspectRatio(408f/280f).align(Alignment.Bottom))
                    }
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        KitchenStat("Paused",metrics?.optInt("paused")?:0,Color(0xFFFFF3DC),Color(0xFF936015),Modifier.weight(1f))
                        KitchenStat("Cancelled",metrics?.optInt("cancelled")?:0,Color(0xFFFDEEEB),Color(0xFFAD493C),Modifier.weight(1f))
                    }
                    if ((metrics?.optInt("delivered") ?: 0) > 0) Text("Includes ${metrics?.optInt("delivered")} already delivered · not extra meals to cook", color = KitchenMuted, fontSize = 12.sp)
                    HorizontalDivider(color = Color(0xFFE5EDE7))
                    val portions = kitchenPortions(data)
                    val counted = portions.sumOf { it.second }
                    when {
                        active == 0 -> Text("No meals to prepare for $label today.", color = KitchenMuted, fontSize = 13.sp)
                        counted > active -> Text("Dish counts do not match the meal total. Refresh and check Orders before cooking.", color = Color(0xFFB3261E), fontSize = 13.sp)
                        else -> {

                            val servingNotes = kitchenServingNotes(profile, data.optString("date"), label)
                            val batches = data.optJSONArray("cooking_batches")
                            val rawBatches = List(batches?.length() ?: 0) { index ->
                                val row = batches?.optJSONObject(index)
                                val dishes = row?.optJSONArray("side_dishes")
                                CookingBatch(row?.optInt("meals") ?: 0, dishes?.let { items ->
                                    List(items.length()) { i -> items.optJSONObject(i)?.optString("name") ?: (items.opt(i) as? String).orEmpty() }
                                }, row?.optString("selected_base"))
                            }
                            val sides=cookingSides(rawBatches,active,servingNotes)
                            val mains = portions.map { PrepDish(it.first,it.second.toLong(),"portions",true) }
                            val extras = sides.items.map { PrepDish(it.name,it.pieces ?: it.people.toLong(),if(it.pieces==null) "portions" else "pcs",false) }
                            PrepList(mains,extras,data,label,profile,repository)
                            if (sides.incomplete) Text(sides.issue, color = Color(0xFF805200), fontSize = 12.sp)
                            if (servingNotes.isNotBlank()) {
                                Text("Serving size · per person", color = KitchenInk, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                Text(servingNotes, color = KitchenMuted, fontSize = 12.sp)
                            }
                            if (counted < active) Text("${active - counted} meals have no matched main course. Check Orders before preparing these portions.", color = Color(0xFFB3261E), fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

/** Final manifests count individual meals; provisional counts come from the server aggregate. */
internal fun kitchenDishPhoto(profile: JSONObject?, date: String, session: String, name: String, main: Boolean = true): String {
    val day = runCatching { java.time.LocalDate.parse(date).dayOfWeek.value }.getOrNull() ?: return ""
    val rows = profile?.optJSONArray("weekly_menu") ?: return ""
    val matches = mutableSetOf<String>()
    for (index in 0 until rows.length()) {
        val row = rows.optJSONObject(index) ?: continue
        if (row.optInt("day_of_week") != day || !row.optString("meal_slot").equals(session, true)) continue
        val items = row.optJSONArray("items") ?: continue
        for (itemIndex in 0 until items.length()) {
            val item = items.optJSONObject(itemIndex) ?: continue
            if (item.optString("category").equals("MAIN_COURSE", true) != main || !item.optString("name").trim().equals(name.trim(), true)) continue
            item.optString("photo_path").takeUnless { it.isBlank() || it == "null" }?.let(matches::add)
        }
    }
    // Never borrow another day's/slot's photo or choose an ambiguous same-name image.
    return matches.singleOrNull().orEmpty()
}

internal fun kitchenServingNotes(profile: JSONObject?, date: String, session: String): String =
    kitchenSidesForDay(profile,date,session).map { it.substringAfter(" · Portions: ", "") }.filter{it.isNotBlank()}.distinct().joinToString("\n")

private fun kitchenSidesForDay(profile: JSONObject?, date: String, session: String): List<String> {
    val day = runCatching { java.time.LocalDate.parse(date).dayOfWeek.value }.getOrNull() ?: return emptyList()
    val rows = profile?.optJSONArray("weekly_menu") ?: return emptyList()
    val notes = mutableSetOf<String>()
    for (index in 0 until rows.length()) {
        val row = rows.optJSONObject(index) ?: continue
        if (row.optInt("day_of_week") != day || !row.optString("meal_slot").equals(session, true)) continue
        val items = row.optJSONArray("items") ?: continue
        for (j in 0 until items.length()) {
            val item = items.optJSONObject(j) ?: continue
            val text = item.optString("name")
            if (item.optString("category") != "MAIN_COURSE" && text.isNotBlank()) notes += text
        }
    }
    return notes.toList()
}

@Composable
private fun KitchenStat(label: String, count: Int, background: Color, ink: Color, modifier: Modifier = Modifier) {
    Surface(modifier, color = background, shape = RoundedCornerShape(14.dp)) {
        Column(Modifier.padding(8.dp)) {
            Text(count.toString(), fontSize = 21.sp, fontWeight = FontWeight.ExtraBold, color = ink)
            Text(label, fontSize = 12.sp, color = ink)
        }
    }
}

internal fun kitchenPortions(data: JSONObject): List<Pair<String, Int>> {
    val manifestRows = data.optJSONArray("manifest")
    val manifest = manifestRows?.let { rows -> org.json.JSONArray().apply {
        for (index in 0 until rows.length()) rows.optJSONObject(index)?.takeIf(::isPreparationMeal)?.let { put(it) }
    } }
    val active = data.optJSONObject("metrics")?.optInt("active") ?: 0
    if (data.optBoolean("is_final") && manifest != null && manifest.length() == active && active > 0) {
        return (0 until manifest.length()).mapNotNull { index ->
            manifest.optJSONObject(index)?.optString("main_course")?.takeUnless { it.isBlank() || it == "null" }
        }.groupingBy { it }.eachCount().toList().sortedBy { it.first }
    }
    val choices = data.optJSONArray("choices") ?: return emptyList()
    return (0 until choices.length()).mapNotNull { index ->
        val row = choices.optJSONObject(index) ?: return@mapNotNull null
        val name = row.optString("name")
        if (name.isBlank() || name == "null") null else name to row.optInt("count").coerceAtLeast(0)
    }.sortedBy { it.first }
}

private fun kitchenTimestamp(): String = SimpleDateFormat("h:mm a", Locale.ENGLISH).apply {
    timeZone = TimeZone.getTimeZone("Asia/Kolkata")
}.format(Date())

private fun kitchenDate(value: String): String = runCatching {
    val zone = TimeZone.getTimeZone("Asia/Kolkata")
    val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }.parse(value) ?: return@runCatching value
    SimpleDateFormat("EEE, d MMM yyyy", Locale.ENGLISH).apply { timeZone = zone }.format(date)
}.getOrDefault(value)

@Composable
private fun KitchenDelivery(data: JSONObject, onOrders: () -> Unit) {
    val metrics = data.optJSONObject("metrics") ?: return
    val active = metrics.optInt("active")
    if (active <= 0) return
    val unassigned = metrics.optInt("unassigned_delivery")
    Surface(Modifier.fillMaxWidth().padding(horizontal = 16.dp), color = Color(0xFFF0F5F1), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Delivery", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = KitchenInk)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                KitchenStat("No rider", unassigned, Color(0xFFFFF3DC), Color(0xFF936015), Modifier.weight(1f))
                KitchenStat("On route", metrics.optInt("out_for_delivery"), Color(0xFFEAF0FC), Color(0xFF395B9B), Modifier.weight(1f))
                KitchenStat("Delivered", metrics.optInt("delivered"), Color(0xFFE3F3E8), KitchenGreen, Modifier.weight(1f))
            }
            val manifest = data.optJSONArray("manifest")
            val riders = (0 until (manifest?.length() ?: 0)).mapNotNull { manifest?.optJSONObject(it) }
                .filter { isPreparationMeal(it) && it.optString("delivery_person").let { name -> name.isNotBlank() && name != "null" } }
                .groupBy { it.optString("delivery_person_id") to it.optString("delivery_person") }
            riders.forEach { (rider, meals) ->
                Text("${rider.second} · ${meals.size} meals", fontSize = 13.sp, color = KitchenInk)
            }
            TextButton(onClick = onOrders) { Text("Manage deliveries →") }
        }
    }
}
