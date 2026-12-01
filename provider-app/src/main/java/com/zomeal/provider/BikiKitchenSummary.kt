package com.zomeal.provider

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.math.BigDecimal

private val SummaryGreen=Color(0xFF087F43)
private fun summaryRows(a:JSONArray?)=(0 until (a?.length()?:0)).mapNotNull{a?.optJSONObject(it)}

/** Separate meal, stock and cost pages; read-only, never allocates daily costs to a slot. */
@Composable internal fun BikiKitchenSummary(repository:SupabaseProviderRepository,onClose:()->Unit,onAction:(String)->Unit){
 var page by rememberSaveable{mutableIntStateOf(0)}
 var slot by rememberSaveable{mutableStateOf("LUNCH")}
 var refresh by remember{mutableIntStateOf(0)}
 var demo by rememberSaveable{mutableStateOf(false)}
 var demoCustomers by rememberSaveable{mutableIntStateOf(100)}
 var meal by remember{mutableStateOf<JSONObject?>(null)}
 var stock by remember{mutableStateOf<JSONObject?>(null)}
 var costs by remember{mutableStateOf<JSONObject?>(null)}
 val errors=remember{mutableStateMapOf<String,String>()}
 val gate=remember{OperationsRequestGate()}
 DisposableEffect(Unit){onDispose{gate.invalidate()}}
 val today=LocalDate.now(ZoneId.of("Asia/Kolkata")).toString()
 LaunchedEffect(refresh,slot,today,demo,demoCustomers){
  val request=gate.next();meal=null;stock=null;costs=null;errors.clear()
  if(demo){
   val sample=summaryDemo(demoCustomers,slot,today)
   meal=sample.getJSONObject("meal");stock=sample.getJSONObject("stock");costs=sample.getJSONObject("costs")
   return@LaunchedEffect
  }
  repository.loadDailyDashboard(slot,today){d,e->if(gate.accepts(request)){meal=d;if(e!=null||d==null)errors["Meals"]=e?:"Unavailable"}}
  repository.stockReference{d,e->if(gate.accepts(request)){stock=d;if(e!=null||d==null)errors["Stock"]=e?:"Unavailable"}}
  repository.kitchenBook(today.take(7)+"-01"){d,e->if(gate.accepts(request)){costs=d;if(e!=null||d==null)errors["Costs"]=e?:"Unavailable"}}
 }
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false,decorFitsSystemWindows=false)){
  Surface(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.union(WindowInsets.ime)),color=Color(0xFFF5F9F6)){
   Column(Modifier.fillMaxSize()){
    Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=4.dp),verticalAlignment=Alignment.CenterVertically){
     Icon(Icons.Outlined.SmartToy,null,tint=SummaryGreen)
     Column(Modifier.weight(1f).padding(start=8.dp)){Text("Kitchen summary",fontWeight=FontWeight.Bold,fontSize=18.sp);Text(today,color=SummaryGreen,fontSize=12.sp)}
     IconButton(onClick={refresh++}){Icon(Icons.Outlined.Refresh,"Refresh summary")}
     IconButton(onClick=onClose){Icon(Icons.Outlined.Close,"Close summary")}
    }
    Row(Modifier.fillMaxWidth().padding(horizontal=16.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
     listOf("LUNCH","DINNER").forEach{s->FilterChip(selected=slot==s,onClick={slot=s},label={Text(s.lowercase().replaceFirstChar(Char::uppercase),fontSize=13.sp)},colors=FilterChipDefaults.filterChipColors(selectedContainerColor=SummaryGreen,selectedLabelColor=Color.White,selectedLeadingIconColor=Color.White),leadingIcon={Icon(if(s=="LUNCH")Icons.Outlined.LightMode else Icons.Outlined.DarkMode,null,Modifier.size(16.dp))},modifier=Modifier.weight(1f))}
    }
    Row(Modifier.fillMaxWidth().padding(horizontal=16.dp)){
     listOf("Meals","Stock","Costs").forEachIndexed{i,name->Column(Modifier.weight(1f)){
      TextButton(onClick={page=i},modifier=Modifier.fillMaxWidth()){Text(name,fontSize=14.sp,fontWeight=if(page==i)FontWeight.Bold else FontWeight.Normal,color=if(page==i)SummaryGreen else Color(0xFF52665A))}
      Box(Modifier.fillMaxWidth().height(2.dp).background(if(page==i)SummaryGreen else Color.Transparent))
     }}
    }
    key(page){Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal=16.dp,vertical=12.dp).padding(bottom=56.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
     Surface(shape=RoundedCornerShape(18.dp),color=if(demo)Color(0xFFFFF3DB) else Color(0xFFE6F3EB)){
      Column(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=8.dp)){
       Row(verticalAlignment=Alignment.CenterVertically){
        Column(Modifier.weight(1f)){Text(if(demo)"DEMO · $demoCustomers customers" else "Explore a busy kitchen",fontWeight=FontWeight.SemiBold,fontSize=13.sp);Text(if(demo)"Sample data · actions disabled" else "Preview 100–500 customers",fontSize=11.sp)}
        Switch(checked=demo,onCheckedChange={gate.invalidate();meal=null;stock=null;costs=null;errors.clear();demo=it})
       }
       if(demo)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
        listOf(100,200,500).forEach{count->FilterChip(selected=demoCustomers==count,onClick={demoCustomers=count},modifier=Modifier.weight(1f),colors=FilterChipDefaults.filterChipColors(selectedContainerColor=SummaryGreen,selectedLabelColor=Color.White),label={Text("$count",fontSize=12.sp)})}
       }
      }
     }
     val section=listOf("Meals","Stock","Costs")[page]
     if(errors.containsKey(section)){
      SummaryTile("Couldn't load $section","Refresh to try again",Icons.Outlined.CloudOff,Color(0xFFFFEDE7))
     }else if((page==0&&meal==null)||(page==1&&stock==null)||(page==2&&costs==null))LinearProgressIndicator(Modifier.fillMaxWidth())
     else when(page){
      0->{
       val m=meal?.optJSONObject("metrics")
       if(m==null||!m.has("active")||m.isNull("active"))SummaryTile("Meal counts unavailable","No estimated counts shown",Icons.Outlined.Restaurant,Color(0xFFFFF3DB))
       else{
        val total=m.optInt("active").coerceAtLeast(0);val delivered=m.optInt("delivered").coerceAtLeast(0)
        Surface(shape=RoundedCornerShape(16.dp),color=Color.White){Row(Modifier.fillMaxWidth().padding(12.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
         SummaryRing(if(total>0)delivered.toFloat()/total else 0f,"$delivered","Delivered")
         Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(12.dp)){
          Text("$total planned",fontSize=14.sp,fontWeight=FontWeight.SemiBold)
          Text(if(total==0)"No active meals" else "${(total-delivered).coerceAtLeast(0)} remaining",fontSize=14.sp,color=SummaryGreen)
         }
        }}
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
         SummaryStat("${m.optInt("out_for_delivery")}","On the way",Icons.Outlined.LocalShipping,Color(0xFFE6F2FC),Modifier.weight(1f))
         SummaryStat("${m.optInt("paused")}","Paused",Icons.Outlined.PauseCircle,Color(0xFFFFF2D6),Modifier.weight(1f))
         SummaryStat("${m.optInt("cancelled")}","Cancelled",Icons.Outlined.Cancel,Color(0xFFF0EBFC),Modifier.weight(1f))
        }
        Text("Today's dishes",fontSize=16.sp,fontWeight=FontWeight.Bold)
        val dishes=summaryRows(meal?.optJSONArray("choices"))
        if(dishes.isEmpty())Text("No dish breakdown available",color=Color.Gray)
        Surface(color=Color.White,shape=RoundedCornerShape(16.dp)){Column{dishes.forEachIndexed{i,d->
         SummaryListRow(d.optString("name"),"${d.optInt("count")} portions",dish=true)
         if(i<dishes.lastIndex)HorizontalDivider(color=Color(0xFFEDF1EE))
        }}}
       }
       Button(onClick={onAction("PLAN")},enabled=!demo,modifier=Modifier.fillMaxWidth()){Text("Ingredients & what to buy")}
      }
      1->{
       val rows=summaryRows(stock?.optJSONArray("rows"))
       SummaryTile("${rows.size} counted items",if(stock?.optString("kind")=="CLOSE")"Latest closing count" else if(rows.isEmpty())"Start with opening stock" else "Opening count · closing pending",Icons.Outlined.Inventory2,Color(0xFFE1F2E8))
       if(rows.isNotEmpty())Text("Counted "+runCatching{java.time.OffsetDateTime.parse(stock!!.getString("counted_at")).atZoneSameInstant(ZoneId.of("Asia/Kolkata")).format(java.time.format.DateTimeFormatter.ofPattern("dd MMM · HH:mm"))}.getOrDefault("—")+" IST · whole kitchen",fontSize=12.sp,color=Color.Gray)
       Text("Last counted, not live availability",fontSize=13.sp,color=SummaryGreen)
       Surface(color=Color.White,shape=RoundedCornerShape(16.dp)){Column{
        Row(Modifier.fillMaxWidth().padding(12.dp)){Text("Item",Modifier.weight(1f),fontSize=12.sp,color=Color.Gray);Text("Last counted",fontSize=12.sp,color=Color.Gray)}
        rows.forEachIndexed{i,r->SummaryListRow(r.optString("item"),"${r.optString("quantity")} ${r.optString("unit")}");if(i<rows.lastIndex)HorizontalDivider(color=Color(0xFFEDF1EE))}
       }}
       Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
        OutlinedButton(onClick={onAction("OPEN")},enabled=!demo,modifier=Modifier.weight(1f)){Text("Opening")}
        Button(onClick={onAction("CLOSE")},enabled=!demo,modifier=Modifier.weight(1f)){Text("Closing")}
       }
       OutlinedButton(onClick={onAction("HISTORY")},enabled=!demo,modifier=Modifier.fillMaxWidth()){Text("History & comparisons")}
       Text("Stock is shared by lunch and dinner. Check it before planning purchases.",fontSize=12.sp,color=Color.Gray)
      }
      2->{
       val entries=summaryRows(costs?.optJSONArray("entries")).filter{it.optString("entry_date")==today&&it.optString("kind")=="EXPENSE"&&it.optString("cost_type")!="EXCLUDED"}
       val total=entries.sumOf{it.optLong("amount_paise")}
       fun money(p:Long)="₹"+BigDecimal(p).movePointLeft(2).setScale(2).toPlainString()
       SummaryTile(money(total),"Today's recorded expenses",Icons.Outlined.AccountBalanceWallet,Color(0xFFE1F2E8))
       Text("Whole day · lunch + dinner",color=SummaryGreen,fontSize=13.sp)
       if(entries.isEmpty())SummaryTile("No expenses recorded","Add purchases when ready",Icons.Outlined.ShoppingBasket,Color.White)
       Text("Cost breakdown",fontSize=16.sp,fontWeight=FontWeight.Bold)
       entries.groupBy{it.optString("category")}.entries.sortedByDescending{it.value.sumOf{r->r.optLong("amount_paise")}}.forEachIndexed{index,(category,items)->
        val amount=items.sumOf{it.optLong("amount_paise")}
        val accent=listOf(Color(0xFFDD7180),Color(0xFFCC9A25),Color(0xFF51A86B),Color(0xFF9A7BD1),Color(0xFF599CD5),Color(0xFFC098D2))[index%6]
        Surface(shape=RoundedCornerShape(12.dp),color=Color.White){Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
         Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Text(category,Modifier.weight(1f),fontSize=14.sp);Text(money(amount),fontWeight=FontWeight.SemiBold,fontSize=14.sp)}
         Canvas(Modifier.fillMaxWidth().height(5.dp)){
          drawLine(Color(0xFFE5E9E7),androidx.compose.ui.geometry.Offset(0f,size.height/2),androidx.compose.ui.geometry.Offset(size.width,size.height/2),strokeWidth=size.height,cap=StrokeCap.Round)
          val fraction=if(total>0)(amount.toFloat()/total).coerceIn(0f,1f) else 0f
          if(fraction>0)drawLine(accent,androidx.compose.ui.geometry.Offset(0f,size.height/2),androidx.compose.ui.geometry.Offset(size.width*fraction,size.height/2),strokeWidth=size.height,cap=StrokeCap.Round)
         }
        }}
       }
       Button(onClick={onAction("PURCHASE")},enabled=!demo,modifier=Modifier.fillMaxWidth()){Text("Record purchases")}
       Text("Recorded costs only—not consumption or profit. Monthly overhead is not spread into this total.",fontSize=12.sp,color=Color.Gray)
      }
     }
    }}
   }
  }
 }
}

@Composable private fun SummaryTile(value:String,label:String,icon:ImageVector,tint:Color,modifier:Modifier=Modifier){
 Surface(modifier.fillMaxWidth(),shape=RoundedCornerShape(16.dp),color=tint){Row(Modifier.padding(14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
  Icon(icon,null,tint=SummaryGreen,modifier=Modifier.size(26.dp));Column(Modifier.weight(1f)){Text(value,fontWeight=FontWeight.Bold,fontSize=18.sp);Text(label,fontSize=12.sp,color=Color(0xFF52665A))}
 }}
}
@Composable private fun SummaryStat(value:String,label:String,icon:ImageVector,tint:Color,modifier:Modifier){
 Surface(modifier,shape=RoundedCornerShape(12.dp),color=tint){Column(Modifier.padding(10.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
  Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){Icon(icon,null,Modifier.size(18.dp),tint=SummaryGreen);Text(value,fontSize=16.sp,fontWeight=FontWeight.Bold)}
  Text(label,fontSize=11.sp)
 }}
}
@Composable private fun SummaryListRow(name:String,value:String,dish:Boolean=false){
 Row(Modifier.fillMaxWidth().padding(12.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
  BikiFoodArtwork(name,dish)
  Text(name,Modifier.weight(1f),fontSize=14.sp,fontWeight=FontWeight.Medium)
  Text(value,Modifier.widthIn(max=100.dp),fontSize=12.sp,color=Color(0xFF52665A))
 }
}
@Composable private fun SummaryRing(progress:Float,value:String,label:String){
 val animated by animateFloatAsState(progress.coerceIn(0f,1f),label="Delivery progress")
 Box(Modifier.size(132.dp).padding(6.dp).semantics{contentDescription="$value $label"},contentAlignment=Alignment.Center){
  Canvas(Modifier.fillMaxSize().padding(10.dp)){
   drawArc(Color(0xFFE7F1EA),-90f,360f,false,style=Stroke(9.dp.toPx(),cap=StrokeCap.Round))
   if(animated>0f)drawArc(SummaryGreen,-90f,360f*animated,false,style=Stroke(9.dp.toPx(),cap=StrokeCap.Round))
  }
  Column(horizontalAlignment=Alignment.CenterHorizontally){Text(value,fontSize=28.sp,fontWeight=FontWeight.Bold,color=SummaryGreen);Text(label,fontSize=11.sp)}
 }
}
