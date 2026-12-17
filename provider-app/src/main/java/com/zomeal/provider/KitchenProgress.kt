package com.zomeal.provider

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

@Composable
internal fun KitchenProgress(data: JSONObject, session: String, repository: SupabaseProviderRepository, onOrders: () -> Unit, onRefresh: () -> Unit) {
    val metrics = data.optJSONObject("metrics") ?: return
    val active = metrics.optInt("active")
    if (active <= 0) return
    val date = data.optString("date")
    var pending by remember(date, session) { mutableStateOf<String?>(null) }
    var busy by remember(date, session) { mutableStateOf(false) }
    var error by remember(date, session) { mutableStateOf<String?>(null) }
    val requests = remember { OperationsRequestGate() }
    DisposableEffect(date, session) { onDispose { requests.invalidate() } }
    val final = data.optBoolean("is_final")
    val preparing = metrics.optInt("preparing")
    val packing = metrics.optInt("packing") + metrics.optInt("ready")
    val dispatched = metrics.optInt("out_for_delivery") + metrics.optInt("delivered")
    val scheduled = (active - preparing - packing - dispatched).coerceAtLeast(0)
    val transit=metrics.optInt("out_for_delivery")
    val next=when {
        scheduled>0 -> "PREPARING"
        preparing>0 -> "PACKING"
        packing>0 -> "OUT_FOR_DELIVERY"
        transit>0 -> "DELIVERED"
        else -> ""
    }
    val blocked=next=="OUT_FOR_DELIVERY" && metrics.optInt("unassigned_delivery")>0
    val action=when(next){
        "PREPARING" -> "Start cooking"
        "PACKING" -> "Finish cooking & start packing"
        "OUT_FOR_DELIVERY" -> "Finish packing & dispatch"
        else -> "Finish all deliveries"
    }
    pending?.let { code ->
        AlertDialog(onDismissRequest = { if (!busy) pending = null }, title = { Text(action + "?") },
            text = { Text("Update eligible $session meals for $date. Paused, cancelled and delivered meals stay unchanged." + if (code == "OUT_FOR_DELIVERY") " Confirm the meals have been handed to their assigned riders." else if(code=="DELIVERED") " Only confirm if all $transit remaining deliveries have reached customers." else "") },
            confirmButton = { TextButton(enabled = !busy, onClick = {
                busy = true; error = null
                val request = requests.next()
                val done: (AuthResult)->Unit = { result ->
                    if (requests.accepts(request)) {
                        busy = false; pending = null
                        if (result.success) onRefresh() else error = result.message ?: "Could not update stage. Retry."
                    }
                }
                if(code!="DELIVERED") repository.advanceKitchenStage(session.uppercase(),date,code,done)
                else repository.loadDailyDashboard(session.uppercase(),date){ current,_ ->
                    val m=current?.optJSONObject("metrics")
                    if(requests.accepts(request)){
                        if(current?.optBoolean("is_final")==true && current.optString("date")==date &&
                            !current.optBoolean("preview_mode") && m!=null && m.optInt("active")==active &&
                            m.optInt("out_for_delivery")==transit && m.optInt("delivered")+transit==active)
                            repository.updateDailyMealStatus(session.uppercase(),code,date,done)
                        else done(AuthResult(false,"Meal counts changed. Refresh before finishing."))
                    }
                }
            }) { Text(if (busy) "Saving…" else "Confirm") } },
            dismissButton = { TextButton(enabled = !busy, onClick = { pending = null }) { Text("Cancel") } })
    }
    Surface(Modifier.fillMaxWidth().padding(horizontal = 16.dp), color = Color.White, shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Kitchen progress", fontSize = 17.sp, fontWeight = FontWeight.Bold)
            Text(when(next){
                "PREPARING" -> "$scheduled ready to cook"
                "PACKING" -> "Cooking · $preparing meals. Packing starts when you finish."
                "OUT_FOR_DELIVERY" -> "Packing · $packing meals. Dispatch at rider handoff."
                "DELIVERED" -> "Out for delivery · $transit remaining"
                else -> "All $active delivered"
            },color=Color(0xFF076640),fontSize=13.sp)
            if(!final) Text("Available after the meal cutoff",fontSize=12.sp)
            else if(blocked) OutlinedButton(onOrders){Text("Assign riders to dispatch →")}
            else if(next.isNotEmpty()) Button({pending=next},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),
                shape=RoundedCornerShape(13.dp),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFF087F43))){
                Text(action,fontSize=13.sp)
            }
            error?.let { Text(it, color = Color(0xFFB3261E), fontSize = 12.sp) }
        }
    }
}
