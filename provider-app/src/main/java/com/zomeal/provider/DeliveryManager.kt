package com.zomeal.provider

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

private data class Rider(val id:String,val name:String,val phone:String)

@Composable
internal fun DeliveryManager(repo:SupabaseProviderRepository, kitchen:String, date:String, slot:String,
    rows:List<JSONObject>, close:()->Unit, saved:()->Unit) {
    val stops = remember(rows) {
        rows.filter { it.optString("status") in setOf("SCHEDULED","PREPARING","PACKING","READY") }.map {
            val a = it.optJSONObject("address")
            RouteStop(it.optString("meal_id"),a?.optString("pincode").orEmpty(),it.optString("partner_area"),
                listOf("locality","address_line","house_number","landmark").joinToString(" ") { k -> a?.optString(k).orEmpty() },
                it.optString("delivery_person_id").let { id -> if(id=="null") "" else id })
        }
    }
    var riders by remember { mutableStateOf(emptyList<Rider>()) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var step by remember { mutableIntStateOf(1) }
    var area by remember { mutableStateOf("") }
    var adding by remember { mutableStateOf(false) }
    var manual by remember { mutableStateOf(emptyMap<String,String>()) }
    var offDuty by remember { mutableStateOf(emptySet<String>()) }
    fun fetch(add:Boolean) {
        busy=true
        error=""
        repo.routeRequest(kitchen,name=if(add) name.trim() else null,mobile=if(add) phone else null) { result,message ->
            busy=false
            error=message.orEmpty()
            result?.optJSONArray("riders")?.let { list ->
                riders=List(list.length()) { i ->
                    val row=list.getJSONObject(i)
                    Rider(row.getString("id"),row.getString("name"),row.getString("phone"))
                }
                adding=false
                name=""
                phone=""
            }
        }
    }
    LaunchedEffect(kitchen) { fetch(false) }
    val available=riders.map { it.id }.filterNot { it in offDuty }
    val groups=stops.groupBy { it.pin to it.area }.entries.sortedBy { it.key.second.lowercase() }
    val plan=splitRoutes(stops,available,manual)
    val changes=stops.filter { plan[it.id]!=it.rider }
    val green=Color(0xFF087F43)
    fun back(){
        if(busy) return
        error=""
        when { adding -> adding=false; step==3 && available.size==1 -> step=1; step>1 -> step--; else -> close() }
    }
    val missing=stops.any { it.area.isBlank() || it.area=="null" }
    val valid=available.isNotEmpty() && stops.isNotEmpty() && !missing
    val actions=listOf("", if(available.size==1) "Review route" else "Choose areas", "Review routes", "Save regular riders")
    val enabled=when {
        adding -> name.isNotBlank() && phone.matches(Regex("[6-9][0-9]{9}"))
        step==3 -> valid && changes.isNotEmpty() && plan.values.all { it in available }
        else -> valid
    }
    PartnerWorkspace(::back,if(adding) "Add rider" else listOf("","Choose riders","Assign areas","Review routes")[step],
        if(adding) "Delivery team" else "Step $step of 3   ·   ${slot.lowercase().replaceFirstChar(Char::uppercase)}   ·   $date",
        text={
            key(step,adding) {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if(adding) {
                    RoutePanel {
                    Text("Rider details",fontWeight=FontWeight.Bold,fontSize=16.sp)
                    OutlinedTextField(name,{name=it.take(80)},Modifier.fillMaxWidth(),singleLine=true,leadingIcon={Icon(Icons.Outlined.Person,null,tint=green)},label={Text("Rider name")},enabled=!busy,shape=RoundedCornerShape(14.dp))
                    OutlinedTextField(phone,{phone=it.filter { c -> c in '0'..'9' }.take(10)},Modifier.fillMaxWidth(),singleLine=true,
                        leadingIcon={Icon(Icons.Outlined.Phone,null,tint=green)},label={Text("WhatsApp number")},placeholder={Text("10-digit mobile")},enabled=!busy,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Phone),shape=RoundedCornerShape(14.dp))
                    }
                    RouteTag("Each rider gets a private delivery list")
                } else {
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        listOf("Riders","Areas","Review").forEachIndexed { i,t ->
                            Surface(onClick={step=i+1;error=""},enabled=!busy && (i==0 || valid),modifier=Modifier.weight(1f).heightIn(min=48.dp),color=if(i+1==step) green else Color.White,shape=RoundedCornerShape(10.dp)){
                                Box(contentAlignment=Alignment.Center){ Text("${i+1}  $t",fontSize=12.sp,color=if(i+1==step) Color.White else Color.DarkGray,fontWeight=FontWeight.SemiBold) }
                            }
                        }
                    }
                    when(step){
                        1 -> {
                            Text("Choose regular riders",fontWeight=FontWeight.Bold,fontSize=16.sp)
                            riders.forEach { r ->
                                val active=r.id in available
                                Surface(onClick={
                                    if(active){ offDuty=offDuty+r.id; manual=manual.filterValues{it!=r.id} }
                                    else offDuty=offDuty-r.id
                                },enabled=!busy,border=BorderStroke(1.dp,if(active) Color(0xFF9FD9B9) else Color(0xFFDFEBE4)),color=Color.White,shape=RoundedCornerShape(14.dp)){
                                    Row(Modifier.fillMaxWidth().padding(14.dp),verticalAlignment=Alignment.CenterVertically){
                                        RoutePerson(r.name,"Mobile ending "+r.phone.takeLast(4),Modifier.weight(1f))
                                        Checkbox(active,null,colors=CheckboxDefaults.colors(checkedColor=green))
                                    }
                                }
                            }
                            OutlinedButton({adding=true;error=""},Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(13.dp),enabled=!busy){ Text("+ Add rider",color=green) }
                            Text(when {
                                stops.isEmpty() -> "No meals ready to assign. Check again after cutoff."
                                missing -> "Set missing areas in Orders → Subscriber areas first."
                                available.isEmpty() -> "Select at least one rider to continue."
                                available.size==1 -> "One rider selected. Review all ${stops.size} deliveries before saving."
                                else -> "Saved riders continue for lunch and dinner. Paused meals stay off the list."
                            },fontSize=13.sp,color=green)
                        }
                        2 -> {
                            Text("Who covers each area?",fontWeight=FontWeight.Bold,fontSize=16.sp)
                            RouteSearch(area,"Area, landmark or pincode"){area=it}
                            Text("Choose a rider beside each area. Auto keeps on-duty routes and splits the rest.",fontSize=12.sp)
                            RoutePanel {
                            val matched=groups.filter { g -> g.value.any { it.matches("",area)||it.pin.startsWith(area.trim()) } }
                            if(matched.isEmpty()) Text("No matching areas",fontSize=13.sp)
                            matched.forEachIndexed { index,(place,list) ->
                                key(place) {
                                var expanded by remember { mutableStateOf(false) }
                                val choice=manual[list.first().id]
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                    Column(Modifier.weight(1f)){
                                        Text(place.second,fontWeight=FontWeight.Bold,fontSize=14.sp)
                                        Text(place.first+" · "+list.size+" to deliver",fontSize=12.sp)
                                    }
                                    Box(Modifier.weight(1f)){
                                        OutlinedButton({expanded=true},Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(12.dp),contentPadding=PaddingValues(8.dp)){
                                            Text((riders.find{it.id==choice}?.name?:"Auto")+" ▾",fontSize=13.sp,color=green)
                                        }
                                        DropdownMenu(expanded,{expanded=false}){
                                            DropdownMenuItem({Text("Auto / keep saved")},{manual=manual-list.map{it.id}.toSet();expanded=false})
                                            riders.filter{it.id in available}.forEach { r ->
                                                DropdownMenuItem({Text(r.name+" · "+r.phone.takeLast(4))},{manual=manual+list.associate{it.id to r.id};expanded=false})
                                            }
                                        }
                                    }
                                }
                                if(index<matched.lastIndex) HorizontalDivider(color=Color(0xFFE8EFEA))
                                }
                            }
                        }
                        }
                        3 -> {
                            RouteTag("Changes apply to future lunches and dinners too.")
                            Text("Check before saving",fontSize=16.sp,fontWeight=FontWeight.Bold)
                            RouteTag("${stops.size} meals · ${changes.count { it.rider.isNotBlank() }} reassigned")
                            Text("After saving, share each list privately from Orders.",fontSize=12.sp)
                            if(changes.isEmpty()) Text("Routes already saved.",color=green)
                        }
                    }
                    if(step==2) Text("Route totals",fontWeight=FontWeight.Bold,fontSize=15.sp)
                    if(step>1) riders.forEach { r ->
                        val assigned=stops.filter{plan[it.id]==r.id}
                        if(assigned.isNotEmpty() || r.id in available)
                        RoutePanel {
                            Row(verticalAlignment=Alignment.CenterVertically){
                                RoutePerson(r.name,"Mobile ending "+r.phone.takeLast(4),Modifier.weight(1f))
                                RouteTag("${assigned.size} "+if(assigned.size==1)"meal" else "meals")
                            }
                            if(step==3 && assigned.isNotEmpty()){
                                HorizontalDivider(color=Color(0xFFE8EFEA))
                                assigned.groupingBy{it.area to it.pin}.eachCount().forEach { (place,n) ->
                                    Row(verticalAlignment=Alignment.CenterVertically){
                                        Text(place.first+" · "+place.second,Modifier.weight(1f),fontSize=13.sp)
                                        Text(n.toString(),color=green,fontWeight=FontWeight.Bold,fontSize=13.sp)
                                    }
                                }
                            }
                            if(r.id !in available) Text("Not selected · Saved assignments will change",color=Color(0xFFA44411),fontSize=12.sp)
                        }
                    }
                }
            }}
        },
        dismissButton={TextButton({back()},enabled=!busy){Text(if(step==1&&!adding)"Close" else "Back")}},
        confirmButton={
            Column {
            if(error.isNotBlank()) Text(error.take(120),color=Color(0xFFB3261E),fontSize=12.sp)
            Button({
                if(adding){fetch(true);return@Button}
                if(step<3){step=if(available.size==1) 3 else step+1;return@Button}
                busy=true
                val array=JSONArray()
                changes.forEach { s ->
                    array.put(JSONObject().put("meal",s.id).put("rider",plan.getValue(s.id))
                        .put("previous",s.rider.takeIf { it.isNotBlank() } ?: JSONObject.NULL))
                }
                repo.routeRequest(kitchen,JSONObject().put("target_slot",slot).put("target_date",date).put("assignments",array)) { result,message ->
                    busy=false
                    if(result!=null) saved() else error=message.orEmpty()
                }
            },modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),enabled=!busy && enabled,
                shape=RoundedCornerShape(14.dp),colors=ButtonDefaults.buttonColors(containerColor=green)) {Text(if(adding)"Save rider" else actions[step],fontSize=13.sp)}
            }
        })
}
