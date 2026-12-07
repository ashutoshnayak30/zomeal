package com.zomeal.app

import androidx.compose.foundation.background
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

private val OrderGreen=Color(0xFF078A45)
private val OrderInk=Color(0xFF10231B)
private val OrderMuted=Color(0xFF66716B)
private val LunchTint=Color(0xFFB86C08)
private val DinnerTint=Color(0xFF7051A5)
private fun dayLabel(date:String)=LocalDate.parse(date).format(DateTimeFormatter.ofPattern("dd MMM yyyy",Locale.ENGLISH))
private fun periodLabel(mode:String,key:String):String = if(mode=="Weekly") "${dayLabel(key)} – ${LocalDate.parse(key).plusDays(6).format(DateTimeFormatter.ofPattern("dd MMM",Locale.ENGLISH))}" else YearMonth.parse(key).format(DateTimeFormatter.ofPattern("MMMM yyyy",Locale.ENGLISH))

@Composable
internal fun OrdersHistoryScreen(
    bottomBar:@Composable ()->Unit,onBack:()->Unit,onSupport:()->Unit,
    reviewContent:@Composable (CustomerMealExperience,()->Unit)->Unit,
    complaintContent:@Composable (CustomerMealExperience,()->Unit)->Unit
) {
    val context=LocalContext.current
    val repository=remember { SupabaseCustomerRepository(context) }
    var rows by remember { mutableStateOf<List<HistoryOrder>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableStateOf(0) }
    var mode by rememberSaveable { mutableStateOf("Daily") }
    var filter by rememberSaveable { mutableStateOf("All") }
    var selectedPeriod by rememberSaveable { mutableStateOf("") }
    var expandedDay by rememberSaveable { mutableStateOf<String?>(null) }
    var picker by remember { mutableStateOf(false) }
    var datePicker by remember { mutableStateOf(false) }
    var chosenDate by rememberSaveable { mutableStateOf<String?>(null) }
    var daysShown by rememberSaveable { mutableStateOf(7) }
    var selected by remember { mutableStateOf<HistoryOrder?>(null) }
    var review by remember { mutableStateOf<CustomerMealExperience?>(null) }
    var complaint by remember { mutableStateOf<CustomerMealExperience?>(null) }
    var detailBusy by remember { mutableStateOf(false) }
    var detailError by remember { mutableStateOf<String?>(null) }
    val today=PlanDisplay.today()
    LaunchedEffect(reload) {
        var active=true
        loading=true;error=null
        repository.orderHistory { result,failure -> if(active) { rows=result;error=failure;loading=false } }
        try { kotlinx.coroutines.awaitCancellation() } finally { active=false }
    }
    review?.let { meal -> reviewContent(meal) { review=null;reload++ };return }
    complaint?.let { meal -> complaintContent(meal) { complaint=null };return }
    val keys=remember(rows,mode,today) {
        (rows.map { if(mode=="Weekly")OrderHistoryModel.week(it.date) else it.date.take(7) } +
            if(mode=="Weekly")OrderHistoryModel.week(today) else today.take(7)).distinct().sortedDescending()
    }
    val period=selectedPeriod.takeIf { it in keys } ?: if(mode=="Weekly")OrderHistoryModel.week(today) else today.take(7)
    val periodRows=remember(rows,mode,period) { OrderHistoryModel.period(rows,mode,period) }
    fun open(order:HistoryOrder) { selected=order;detailError=null }
    Scaffold(containerColor=Color.White,bottomBar=bottomBar) { padding ->
        LazyColumn(Modifier.fillMaxSize().padding(padding),contentPadding=PaddingValues(bottom=12.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            item {
                AppSectionHeader("Orders", "Your meal history", Icons.Default.ReceiptLong, onBack)
            }
            item {
                Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(12.dp),border=BorderStroke(1.dp,Color(0xFFD9DEDA)),color=Color.White) {
                    Row {
                        listOf("Daily","Weekly","Monthly").forEach { value ->
                            Box(Modifier.weight(1f).heightIn(min=36.dp).clip(RoundedCornerShape(11.dp))
                                .background(if(mode==value)OrderGreen else Color.Transparent)
                                .clickable { mode=value;selectedPeriod="";expandedDay=null;daysShown=7 }.padding(vertical=9.dp),contentAlignment=Alignment.Center) {
                                Text(value,fontSize=12.sp,color=if(mode==value)Color.White else OrderInk,fontWeight=if(mode==value)FontWeight.Bold else FontWeight.Medium)
                            }
                        }
                    }
                }
            }
            if(loading) item { LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal=12.dp),color=OrderGreen) }
            error?.let { message -> item { Column(Modifier.padding(horizontal=12.dp)) { Text(message,color=Color(0xFFB3261E),fontSize=12.sp);TextButton(onClick={reload++}){Text("Retry")}} } }
            if(!loading && error==null) {
                if(mode=="Daily") item {
                    Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        OrderSelector("All dates",Icons.Default.FormatListBulleted,chosenDate==null,Modifier.weight(1f)) {chosenDate=null;daysShown=7}
                        OrderSelector(chosenDate?.let{dayLabel(it)}?:"Choose date",Icons.Default.CalendarMonth,chosenDate!=null,Modifier.weight(1f)) {datePicker=true}
                    }
                } else item {
                    Column(Modifier.padding(horizontal=12.dp),verticalArrangement=Arrangement.spacedBy(3.dp)) {
                        Text(if(mode=="Weekly")"Choose week" else "Choose month",fontSize=11.sp,color=OrderInk)
                        OrderSelector(periodLabel(mode,period),Icons.Default.CalendarMonth,false,Modifier.fillMaxWidth(),true) {picker=true}
                    }
                }
                item {
                    Text(if(mode=="Daily")"All-time summary" else "Selected ${if(mode=="Weekly")"week" else "month"}",modifier=Modifier.padding(horizontal=12.dp),fontSize=if(mode=="Daily")15.sp else 10.sp,fontWeight=if(mode=="Daily")FontWeight.Bold else FontWeight.Normal,color=if(mode=="Daily")OrderInk else OrderMuted)
                    Spacer(Modifier.height(6.dp))
                    val next=rows.filter{OrderHistoryModel.upcoming(it,today)}.minWithOrNull(compareBy<HistoryOrder>{it.date}.thenBy{it.slot!="LUNCH"})
                    Row(Modifier.fillMaxWidth().padding(horizontal=12.dp).height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        val nextText=next?.let { "${it.slot.lowercase().replaceFirstChar{c->c.uppercase()}} · ${if(it.date==today)"Today" else LocalDate.parse(it.date).format(DateTimeFormatter.ofPattern("dd MMM",Locale.ENGLISH))}" }?:"None scheduled"
                        OrderMetric(if(mode=="Daily")"Next meal" else "Upcoming",if(mode=="Daily")nextText else periodRows.count{OrderHistoryModel.upcoming(it,today)}.toString(),if(mode=="Daily")Color(0xFFF2EDFF) else Color(0xFFE9F4FF),if(mode=="Daily")Color(0xFF241064) else Color(0xFF0066DA),if(mode=="Daily")Icons.Default.DarkMode else Icons.Default.Schedule,Modifier.weight(1f).fillMaxHeight(),mode=="Daily")
                        OrderMetric("Delivered",periodRows.count{it.status=="DELIVERED" && it.date<=today}.toString(),Color(0xFFE8FBE8),Color(0xFF00601D),Icons.Default.CheckCircleOutline,Modifier.weight(1f).fillMaxHeight(),mode=="Daily")
                        OrderMetric("Paused",periodRows.count{it.status=="PAUSED" && (mode!="Daily" || it.date<=today)}.toString(),Color(0xFFFFEEE4),Color(0xFF9F3604),Icons.Default.PauseCircleOutline,Modifier.weight(1f).fillMaxHeight(),mode=="Daily")
                    }
                }
                if(mode!="Daily") item {
                    Row(Modifier.fillMaxWidth().padding(horizontal=12.dp).height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                        listOf("LUNCH","DINNER").forEach { slot ->
                            val delivered=OrderHistoryModel.deliveredDays(periodRows,slot)
                            val total=OrderHistoryModel.scheduledDays(periodRows,slot)
                            MealPeriodMetric(slot,if(mode=="Weekly")"$delivered of $total" else "$delivered",Modifier.weight(1f))
                        }
                    }
                }
                if(mode=="Daily") {
                    item {
                        Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                            listOf("All","Upcoming","Delivered","Paused").forEach { value ->
                                val tint=when(value){"Upcoming"->Color(0xFF0058BF);"Paused"->Color(0xFF9F3604);else->Color(0xFF005A25)}
                                val bg=when(value){"Upcoming"->Color(0xFFDFF0FF);"Paused"->Color(0xFFFFE9DE);else->Color(0xFFE5F9E3)}
                                Box(Modifier.weight(if(value=="All").75f else 1f).clip(RoundedCornerShape(22.dp)).background(if(filter==value)OrderGreen else bg).clickable{filter=value;daysShown=7}.padding(vertical=8.dp),contentAlignment=Alignment.Center) {
                                    Text(value,fontSize=10.sp,color=if(filter==value)Color.White else tint,fontWeight=FontWeight.Bold,maxLines=1)
                                }
                            }
                        }
                    }
                    val visible=OrderHistoryModel.daily(rows,filter,today,chosenDate)
                    val groups=visible.groupBy{it.date}.entries.toList()
                    if(groups.isEmpty()) item { Text("No orders in this view.",Modifier.padding(16.dp),color=OrderMuted,fontSize=12.sp) }
                    groups.take(daysShown).forEach { (date,orders) ->
                        item(key="date-$date") { OrderDateGroup(date,orders,::open) }
                    }
                    if(groups.size>daysShown) item {
                        Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center) {
                            TextButton(onClick={daysShown+=7}) { Text(if(filter=="Upcoming")"Load more orders" else "Load earlier orders",fontSize=11.sp,color=Color(0xFF005A25),fontWeight=FontWeight.Bold);Icon(Icons.Default.KeyboardArrowDown,null,tint=OrderGreen,modifier=Modifier.size(17.dp)) }
                        }
                    }
                } else if(mode=="Weekly") {
                    item { WeeklyOrdersTable(period,periodRows) {order -> open(order)} }
                    item {
                        Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(10.dp),color=Color(0xFFEDF8F0)) {
                            Row(Modifier.padding(9.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                                Text("✓ Delivered",fontSize=9.sp,color=OrderGreen)
                                Text("Ⅱ Paused",fontSize=9.sp,color=Color(0xFFB3450C))
                                Text("◷ Upcoming",fontSize=9.sp,color=Color(0xFF0066DA))
                                Spacer(Modifier.weight(1f))
                                Text("Total: ${periodRows.size}",fontSize=10.sp,fontWeight=FontWeight.Bold,color=OrderInk)
                            }
                        }
                    }
                } else {
                    item {
                        Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(9.dp),color=Color(0xFFF0F1F2)) {
                            Row(Modifier.padding(9.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                                Icon(Icons.Default.Block,null,Modifier.size(17.dp),tint=OrderInk)
                                Text("Cancelled / ${periodRows.count{it.status in setOf("CANCELLED","CANCELED","SKIPPED")}} meals",fontSize=11.sp,color=OrderInk)
                            }
                        }
                    }
                    item {
                        Text("Weeks in ${YearMonth.parse(period).format(DateTimeFormatter.ofPattern("MMMM",Locale.ENGLISH))}",modifier=Modifier.padding(horizontal=12.dp),fontSize=15.sp,fontWeight=FontWeight.Bold,color=Color(0xFF004D25))
                    }
                    item {
                        Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(12.dp),border=BorderStroke(1.dp,Color(0xFFDCE4DF)),color=Color.White) {
                            Column {
                                OrderHistoryModel.monthRanges(period).forEachIndexed { index,(from,to) ->
                                    if(index>0)HorizontalDivider(color=Color(0xFFE3E6E4))
                                    val weekRows=periodRows.filter{it.date in from..to}
                                    Row(Modifier.fillMaxWidth().heightIn(min=42.dp).clickable{expandedDay=if(expandedDay==from)null else from}.padding(horizontal=11.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically) {
                                        Icon(Icons.Default.CalendarMonth,null,Modifier.size(18.dp),tint=OrderInk);Spacer(Modifier.width(10.dp))
                                        Text("${from.takeLast(2)}–${to.takeLast(2)} ${YearMonth.parse(period).format(DateTimeFormatter.ofPattern("MMM",Locale.ENGLISH))}",Modifier.weight(1f),fontSize=12.sp,fontWeight=FontWeight.Bold,color=OrderInk)
                                        Text("Lunch ${OrderHistoryModel.deliveredDays(weekRows,"LUNCH")} · Dinner ${OrderHistoryModel.deliveredDays(weekRows,"DINNER")}",fontSize=10.sp,color=OrderInk)
                                        Icon(if(expandedDay==from)Icons.Default.KeyboardArrowDown else Icons.Default.ChevronRight,null,Modifier.size(17.dp),tint=OrderInk)
                                    }
                                    if(expandedDay==from) {
                                        if(weekRows.isEmpty())Text("No meals in this week",Modifier.padding(12.dp),fontSize=11.sp,color=OrderMuted)
                                        weekRows.groupBy{it.date}.toSortedMap().forEach { (date,orders) ->
                                            Text(dayLabel(date),Modifier.fillMaxWidth().background(Color(0xFFE3F2E8)).padding(8.dp),fontSize=11.sp,fontWeight=FontWeight.Bold)
                                            orders.sortedWith(compareBy<HistoryOrder>{it.slot!="LUNCH"}.thenBy{it.guest}).forEach { order -> CompactOrderRow(order){open(order)} }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    item { Text("Totals reflect the selected period",Modifier.fillMaxWidth().padding(4.dp),fontSize=10.sp,color=OrderMuted,textAlign=androidx.compose.ui.text.style.TextAlign.Center) }
                }
                item { Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center) { TextButton(onClick={reload++}) { Icon(Icons.Default.Refresh,null,Modifier.size(14.dp));Spacer(Modifier.width(5.dp));Text("Refresh orders",fontSize=10.sp) } } }
            }
        }
    }
    if(datePicker) AlertDialog(onDismissRequest={datePicker=false},title={Text("Choose date",fontSize=17.sp)},text={
        LazyColumn(Modifier.heightIn(max=360.dp)) {
            items((rows.map{it.date}+today).distinct().sortedDescending()) { date ->
                TextButton(onClick={chosenDate=date;daysShown=7;datePicker=false},modifier=Modifier.fillMaxWidth()){Text(dayLabel(date),fontSize=12.sp)}
            }
        }
    },confirmButton={TextButton(onClick={datePicker=false}){Text("Close")}})
    if(picker) AlertDialog(onDismissRequest={picker=false},title={Text(if(mode=="Weekly")"Choose week" else "Choose month",fontSize=17.sp)},text={
        LazyColumn(Modifier.heightIn(max=360.dp)) { items(keys) { key -> TextButton(onClick={selectedPeriod=key;expandedDay=null;picker=false},modifier=Modifier.fillMaxWidth()) { Text(periodLabel(mode,key),fontSize=12.sp) } } }
    },confirmButton={TextButton(onClick={picker=false}){Text("Close")}})
    selected?.let { order ->
        fun loadExperience(forReview:Boolean) {
            detailBusy=true;detailError=null
            repository.mealExperiences(if(order.status=="DELIVERED")order.date.take(7) else null) { meals,failure ->
                if(selected?.id==order.id) {
                    detailBusy=false
                    val found=meals.firstOrNull{it.mealId==order.id}
                    if(failure!=null || found==null) detailError=failure ?: "Details unavailable. Please use Get help."
                    else { selected=null;if(forReview)review=found else complaint=found }
                }
            }
        }
        AlertDialog(onDismissRequest={selected=null;detailBusy=false},title={Text(order.name.ifBlank{"Meal details"},fontSize=17.sp)},text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Text("${dayLabel(order.date)} · ${order.slot.lowercase()}${if(order.guest>0)" · Guest ${order.guest}" else ""}",fontSize=12.sp)
            Text(order.status.lowercase().replace('_',' '),color=OrderGreen,fontSize=12.sp)
            detailError?.let{Text(it,color=Color(0xFFB3261E),fontSize=12.sp)}
            if(detailBusy)LinearProgressIndicator(Modifier.fillMaxWidth())
            if(order.status=="DELIVERED")Button(enabled=!detailBusy,onClick={loadExperience(true)},modifier=Modifier.fillMaxWidth()){Text("Rate / view review",fontSize=12.sp)}
            OutlinedButton(enabled=!detailBusy,onClick={loadExperience(false)},modifier=Modifier.fillMaxWidth()){Text("Meal support",fontSize=12.sp)}
        }},confirmButton={TextButton(onClick={selected=null;detailBusy=false}){Text("Done")}},dismissButton={TextButton(onClick={selected=null;onSupport()}){Text("Get help")}})
    }
}

@Composable
private fun OrderSelector(label:String,icon:ImageVector,selected:Boolean,modifier:Modifier,arrow:Boolean=false,onClick:()->Unit) {
    Surface(modifier.clickable(onClick=onClick),shape=RoundedCornerShape(10.dp),color=if(selected)Color(0xFFE2F2E8) else Color.White,border=BorderStroke(1.dp,if(selected)Color(0xFFBEDFCE) else Color(0xFFD4DBD6))) {
        Row(Modifier.heightIn(min=36.dp).padding(horizontal=11.dp,vertical=7.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)) {
            Icon(icon,null,Modifier.size(18.dp),tint=if(arrow)OrderInk else Color(0xFF005425))
            Text(label,Modifier.weight(1f),fontSize=12.sp,fontWeight=FontWeight.SemiBold,color=if(arrow)OrderInk else Color(0xFF005425),maxLines=2)
            if(arrow)Icon(Icons.Default.KeyboardArrowDown,null,Modifier.size(17.dp),tint=OrderInk)
        }
    }
}

@Composable
private fun OrderMetric(label:String,value:String,background:Color,tint:Color,icon:ImageVector,modifier:Modifier,daily:Boolean) {
    Surface(modifier,shape=RoundedCornerShape(11.dp),color=background) {
        Column(Modifier.padding(horizontal=6.dp,vertical=9.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(3.dp)) {
            if(daily) {
                Icon(icon,null,Modifier.size(20.dp),tint=tint)
                Text(label,fontSize=11.sp,color=tint,fontWeight=FontWeight.SemiBold)
            } else Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)) {
                Icon(icon,null,Modifier.size(16.dp),tint=tint)
                Text(label,fontSize=10.sp,color=tint,fontWeight=FontWeight.SemiBold)
            }
            Text(value,fontSize=if(label=="Next meal")11.sp else 21.sp,lineHeight=if(label=="Next meal")15.sp else 23.sp,color=tint,fontWeight=FontWeight.Bold,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
        }
    }
}

@Composable
private fun MealPeriodMetric(slot:String,value:String,modifier:Modifier) {
    val lunch=slot=="LUNCH"
    Surface(modifier,shape=RoundedCornerShape(12.dp),color=if(lunch)Color(0xFFFFF4D8) else Color(0xFFF0E7FF)) {
        Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
            Icon(if(lunch)Icons.Default.LightMode else Icons.Default.DarkMode,null,Modifier.size(25.dp),tint=if(lunch)Color(0xFFF09A00) else Color(0xFF452098))
            Column {
                Text(if(lunch)"Lunch" else "Dinner",fontSize=12.sp,fontWeight=FontWeight.Bold,color=if(lunch)Color(0xFF8C3100) else Color(0xFF31116C))
                Text(value,fontSize=18.sp,lineHeight=21.sp,fontWeight=FontWeight.Bold,color=OrderInk)
                Text("delivered",fontSize=11.sp,color=OrderInk)
            }
        }
    }
}

@Composable
private fun OrderDateGroup(date:String,orders:List<HistoryOrder>,onOpen:(HistoryOrder)->Unit) {
    Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(12.dp),border=BorderStroke(1.dp,Color(0xFFD8E4DC)),color=Color.White) {
        Column {
            Text(dayLabel(date),Modifier.fillMaxWidth().background(Color(0xFFDFF0E6)).padding(horizontal=10.dp,vertical=7.dp),fontSize=13.sp,fontWeight=FontWeight.Bold,color=OrderInk)
            orders.sortedWith(compareBy<HistoryOrder>{it.slot!="LUNCH"}.thenBy{it.guest}).forEachIndexed { index,order ->
                if(index>0)HorizontalDivider(color=Color(0xFFE2E6E3))
                CompactOrderRow(order){onOpen(order)}
            }
        }
    }
}

private fun statusTint(status:String):Color = when(status) {
    "DELIVERED"->Color(0xFF078B18)
    "PAUSED"->Color(0xFFD14A00)
    "CANCELLED","CANCELED","SKIPPED"->Color(0xFF6F7275)
    else->Color(0xFF0074EB)
}
private fun statusIcon(status:String):ImageVector = when(status) {
    "DELIVERED"->Icons.Default.CheckCircle
    "PAUSED"->Icons.Default.PauseCircleOutline
    "CANCELLED","CANCELED","SKIPPED"->Icons.Default.Block
    else->Icons.Default.Schedule
}
private fun statusText(status:String,table:Boolean=false):String = when(status) {
    "SCHEDULED","CONFIRMED","PENDING"->if(table)"Upcoming" else "Scheduled"
    "OUT_FOR_DELIVERY"->"On the way"
    else->status.lowercase().replace('_',' ').replaceFirstChar{it.uppercase()}
}
@Composable
private fun StatusBadge(status:String,table:Boolean=false) {
    val tint=statusTint(status)
    Row(Modifier.then(if(table)Modifier else Modifier.background(tint.copy(alpha=.09f),RoundedCornerShape(18.dp)).padding(horizontal=6.dp,vertical=4.dp)),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)) {
        Icon(statusIcon(status),null,Modifier.size(13.dp),tint=tint)
        Text(statusText(status,table),fontSize=9.sp,lineHeight=12.sp,color=tint,maxLines=2)
    }
}
@Composable
private fun CompactOrderRow(order:HistoryOrder,onClick:()->Unit) {
    val lunch=order.slot=="LUNCH"
    Row(Modifier.fillMaxWidth().heightIn(min=42.dp).clickable(onClick=onClick).padding(horizontal=8.dp,vertical=6.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(7.dp)) {
        Row(Modifier.background(if(lunch)Color(0xFFFFF3D7) else Color(0xFFF3E6FF),RoundedCornerShape(20.dp)).padding(horizontal=7.dp,vertical=4.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)) {
            Icon(if(lunch)Icons.Default.LightMode else Icons.Default.DarkMode,null,Modifier.size(17.dp),tint=if(lunch)Color(0xFFF09A00) else Color(0xFF6D35AD))
            Text(if(lunch)"Lunch" else "Dinner",fontSize=10.sp,fontWeight=FontWeight.Bold,color=if(lunch)Color(0xFF8F3500) else Color(0xFF421078))
        }
        Text(order.name.ifBlank{"Menu not assigned"}+if(order.guest>0)" · Guest ${order.guest}" else "",Modifier.weight(1f),fontSize=10.sp,lineHeight=13.sp,color=OrderInk,maxLines=2,overflow=TextOverflow.Ellipsis)
        StatusBadge(order.status)
        Icon(Icons.Default.ChevronRight,"View meal details",Modifier.size(15.dp),tint=OrderInk)
    }
}

@Composable
private fun WeeklyOrdersTable(start:String,orders:List<HistoryOrder>,onOpen:(HistoryOrder)->Unit) {
    Surface(Modifier.fillMaxWidth().padding(horizontal=12.dp),shape=RoundedCornerShape(11.dp),border=BorderStroke(1.dp,Color(0xFFD8E4DC)),color=Color.White) {
        Column {
            Row(Modifier.fillMaxWidth().background(Color(0xFFDFF0E6)).padding(horizontal=12.dp,vertical=7.dp)) {
                Text("Day",Modifier.weight(.8f),fontSize=11.sp,fontWeight=FontWeight.Bold)
                Text("Lunch",Modifier.weight(1.1f),fontSize=11.sp,fontWeight=FontWeight.Bold)
                Text("Dinner",Modifier.weight(1.1f),fontSize=11.sp,fontWeight=FontWeight.Bold)
            }
            repeat(7) { index ->
                val date=LocalDate.parse(start).plusDays(index.toLong())
                HorizontalDivider(color=Color(0xFFE2E6E3))
                Row(Modifier.fillMaxWidth().heightIn(min=30.dp).padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically) {
                    Text(date.format(DateTimeFormatter.ofPattern("EEE dd",Locale.ENGLISH)),Modifier.weight(.8f),fontSize=10.sp,fontWeight=FontWeight.SemiBold,color=OrderInk)
                    listOf("LUNCH","DINNER").forEach { slot ->
                        val matching=orders.filter{it.date==date.toString() && it.slot==slot && it.guest==0}
                        val order=matching.firstOrNull()
                        Box(Modifier.weight(1.1f).then(if(order!=null)Modifier.clickable{onOpen(order)} else Modifier).padding(vertical=7.dp)) {
                            if(order==null)Text("—",fontSize=11.sp,color=OrderMuted) else StatusBadge(order.status,true)
                        }
                    }
                }
            }
        }
    }
}
