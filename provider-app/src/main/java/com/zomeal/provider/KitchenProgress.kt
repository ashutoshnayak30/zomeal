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

private fun dispatchIds(data:JSONObject):List<String> {
    val rows=data.optJSONArray("manifest") ?: return emptyList()
    return (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
        .filter { it.optString("status")=="OUT_FOR_DELIVERY" }
        .map { it.optString("meal_id") }.filter { it.isNotBlank() && it!="null" }.distinct().sorted()
}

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
    LaunchedEffect(next){ if(!busy && pending!=next) pending=null }
    pending?.let { code ->
        val expected=remember(code){dispatchIds(data)}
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
                            m.optInt("out_for_delivery")==transit && m.optInt("delivered")+transit==active && transit>0 && expected.size==transit && dispatchIds(current)==expected)
                            repository.finishDeliveries(session.uppercase(),date,expected,done)
                        else done(AuthResult(false,"Meal counts changed. Refresh before finishing."))
                    }
                }
            }) { Text(if (busy) "Saving…" else "Confirm") } },
            dismissButton = { TextButton(enabled = !busy, onClick = { pending = null }) { Text("Cancel") } })
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        val status = when {
            !final -> "Available after cutoff"
            blocked -> "Assign riders to dispatch"
            next.isEmpty() -> "All $active delivered"
            else -> action
        }
        Button({
            if (blocked) onOrders() else pending = next
        }, enabled = final && next.isNotEmpty() && !busy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            shape = RoundedCornerShape(13.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF087F43))) {
            Text(status, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
        error?.let { Text(it, color = Color(0xFFB3261E), fontSize = 12.sp) }
    }
}
