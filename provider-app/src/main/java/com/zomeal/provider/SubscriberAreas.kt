package com.zomeal.provider

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

@Composable
internal fun SubscriberAreas(repo:SupabaseProviderRepository,kitchen:String,orders:Boolean=false,onSaved:()->Unit={},onUnread:(Int)->Unit) {
    var summary by remember { mutableStateOf<JSONObject?>(null) }
    var open by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf("") }
    var rider by remember { mutableStateOf("") }
    var label by remember { mutableStateOf("") }
    var request by remember { mutableIntStateOf(0) }
    var pendingOnly by remember { mutableStateOf(!orders) }
    val green=Color(0xFF087F43)
    val lifecycle=(androidx.compose.ui.platform.LocalContext.current as? androidx.activity.ComponentActivity)?.lifecycle
    fun fetch(row:JSONObject?=null) {
        val token=++request
        busy=true
        error=""
        repo.subscribers(kitchen,open,row,label.trim(),rider) { data,message ->
            if(token==request) {
                busy=false
                error=message.orEmpty()
                if(data!=null) {
                    val changed=summary?.optInt("new_count")!=data.optInt("new_count")
                    summary=data
                    if(row!=null) { onSaved(); editing=""; query=""; if(data.optInt("missing")==0) { pendingOnly=false; if(!orders) open=false } }
                    if(changed || row!=null) repo.loadNotifications { feed,_ -> feed?.let { onUnread(it.optInt("unread_count")) } }
                }
            }
        }
    }
    LaunchedEffect(kitchen) {
        if(orders) return@LaunchedEffect
        while(true) {
            if(!open && !busy && lifecycle?.currentState?.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)!=false) fetch()
            kotlinx.coroutines.delay(30000)
        }
    }
    val fresh=summary?.optInt("new_count") ?: 0
    val missing=summary?.optInt("missing") ?: 0
    val total=summary?.optInt("total") ?: 0
    if(orders) TextButton({open=true;fetch()}) { Text("Subscriber areas",color=green,fontSize=12.sp) } else if(missing>0) {
        Surface(onClick={open=true;fetch()},modifier=Modifier.fillMaxWidth().padding(horizontal=16.dp),
            shape=androidx.compose.foundation.shape.RoundedCornerShape(14.dp),color=Color(0xFFFFF2D6)) {
            Row(Modifier.padding(14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                Icon(Icons.Outlined.LocationOn,null,tint=Color(0xFF904900))
                Column(Modifier.weight(1f)){
                    Text(if(missing==1)"1 subscriber needs an area" else "$missing subscribers need areas",fontWeight=FontWeight.Bold,color=Color(0xFF713F0A),fontSize=14.sp)
                    Text(if(error.isNotBlank()) "Tap to retry" else if(fresh>0) "$fresh new · Set delivery areas" else "Set delivery areas",fontSize=12.sp)
                }
                Icon(Icons.Outlined.ChevronRight,null,tint=Color(0xFF904900))
            }
        }
    }
    if(!open) return
    val records=summary?.optJSONArray("items")
    val rows=List(records?.length() ?: 0) { records!!.getJSONObject(it) }
    fun address(row:JSONObject)=listOf("house_number","address_line","landmark","locality","city","pincode")
        .mapNotNull { row.optJSONObject("address")?.optString(it)?.takeUnless { s->s.isBlank() || s=="null" } }.joinToString(", ")
    fun close() { if(!busy) { open=false; editing=""; query="" } }
    val editRow=rows.find { it.getString("id")==editing }
    if(editRow!=null) {
        fun cancel(){ if(!busy) editing="" }
        PartnerWorkspace({cancel()},"Set delivery area","Subscriber details",
            confirmButton={Button({fetch(editRow)},Modifier.fillMaxWidth(),enabled=!busy && label.trim().length>=2 && label.any(Char::isLetter),
                colors=ButtonDefaults.buttonColors(containerColor=green)){Text("Save details")}},
            dismissButton={TextButton({cancel()}){Text("Back")}},
            text={LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp)){
                item {
                    RoutePanel {
                    RoutePerson(editRow.optString("name"),editRow.optString("plan"))
                    HorizontalDivider(color=Color(0xFFE4F0EB))
                    Text(address(editRow),fontSize=13.sp,color=Color(0xFF52695E)) }
                }
                item { OutlinedTextField(label,{label=it.take(80)},Modifier.fillMaxWidth(),enabled=!busy,singleLine=true,
                    shape=RoundedCornerShape(13.dp),label={Text("Area or landmark")},placeholder={Text("ITER, OUAT, Jagamara…")}) }
                val team=summary?.optJSONArray("riders")?.let { list -> List(list.length()) { list.getJSONObject(it) } }.orEmpty()
                item { Text("Regular rider · Lunch & dinner",fontWeight=FontWeight.Bold) }
                if(team.isEmpty()) item { Text("Add riders in Orders → Manage riders. You can save the area first.",fontSize=13.sp) }
                else items(team) { person ->
                    val id=person.getString("id")
                    Surface(onClick={rider=id},enabled=!busy,shape=RoundedCornerShape(12.dp),
                        color=if(rider==id) Color(0xFFE1F6EA) else Color.White) {
                        Row(Modifier.fillMaxWidth().padding(10.dp),verticalAlignment=Alignment.CenterVertically) {
                            RadioButton(rider==id,null)
                            Text(person.getString("name")+" · "+person.getString("phone").takeLast(4),Modifier.padding(start=10.dp))
                        }
                    }
                }
                if(error.isNotBlank()) item {Text(error,color=Color.Red)}
                val tags=rows.sortedByDescending{it.optJSONObject("address")?.optString("pincode")==editRow.optJSONObject("address")?.optString("pincode")}.map{it.optString("area")}.filter{it.isNotBlank()&&it!="null"}.distinct()
                if(tags.isNotEmpty()) item {Text("Saved areas",color=green,fontSize=13.sp)}
                items(tags.chunked(2)){pair-> Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    pair.forEach{tag-> OutlinedButton({label=tag},Modifier.weight(1f),enabled=!busy){Text(tag,fontSize=12.sp)} }
                }}
            }})
        return
    }
    PartnerWorkspace(onDismissRequest={close()},heading="Subscriber areas",hint=if(missing==0) "All areas saved" else "$missing awaiting an area",
        confirmButton={TextButton({close()},enabled=!busy){Text("Close")}},
        text={
            Column {
                RouteSearch(query,"Name, area or pincode"){query=it}
                if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if(error.isNotBlank()) Text(error,color=Color(0xFFB3261E),fontSize=12.sp)
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    listOf(true,false).forEach { pending ->
                        FilterChip(pendingOnly==pending,{pendingOnly=pending},{Text(if(pending) "Needs area · $missing" else "All · $total",fontSize=12.sp)},
                            modifier=Modifier.weight(1f).heightIn(min=48.dp),colors=FilterChipDefaults.filterChipColors(selectedContainerColor=Color(0xFFDCF6E7),selectedLabelColor=green))
                    }
                }
                LazyColumn(Modifier.weight(1f,fill=false),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                    items(rows.filter { (!pendingOnly || it.optString("area").isBlank()) && (it.optString("name")+" "+address(it)+" "+it.optString("area")).contains(query.trim(),true) },
                        key={it.getString("id")}) { row ->
                        val id=row.getString("id")
                        val area=row.optString("area")
                        RoutePanel {
                            RoutePerson(row.optString("name"),row.optString("plan")+" · "+row.optString("start"))
                            Text(address(row),fontSize=13.sp,lineHeight=18.sp,color=Color(0xFF53635B))
                            HorizontalDivider(color=Color(0xFFE4F0EB))
                            Row(verticalAlignment=Alignment.CenterVertically){
                                Box(Modifier.weight(1f)){ RouteTag(area.ifBlank{"Area needed"},area.isBlank()) }
                                TextButton({editing=id;label=area;rider=row.optString("regular_rider").takeUnless { it=="null" }.orEmpty()},enabled=!busy){
                                    Text(if(area.isBlank())"Set area →" else "Area & rider",color=green,fontSize=13.sp)
                                }
                            }
                        }
                    }
                }
            }
        })
}
