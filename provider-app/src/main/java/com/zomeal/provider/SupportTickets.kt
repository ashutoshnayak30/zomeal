package com.zomeal.provider

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.util.UUID

@Composable
internal fun SupportTickets(repository: SupabaseProviderRepository, kitchen:String, onClose:()->Unit) {
    var data by remember { mutableStateOf(JSONObject()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var subject by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("Other") }
    var dropdown by remember { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    var page by remember { mutableIntStateOf(0) }
    var token by remember { mutableStateOf(UUID.randomUUID().toString()) }
    val ticket=data.optJSONObject("case")
    val rows=data.optJSONArray("rows")
    val messages=data.optJSONArray("messages")
    fun request(op:String,id:Long=0,rating:Int=0,next:Int=page) {
        if(busy)return
        busy=true
        error=""
        fun send(action:String,params:JSONObject,done:(JSONObject)->Unit) {
            repository.support(action,params.put("mode","Partner").put("kitchen",kitchen)){ result,problem ->
                if(result==null || problem!=null){
                    busy=false
                    error=problem?:"Please refresh and try again"
                } else done(result)
            }
        }
        fun show(result:JSONObject){ data=result;creating=false;busy=false;page=next }
        val args=JSONObject().put("page",next)
        if(id>0)args.put("id",id)
        if(op=="list"||op=="read")send(op,args,::show)
        else {
            args.put("version",ticket?.optInt("version")).put("rating",rating)
                .put("subject",subject.trim()).put("category",category).put("message",text.trim()).put("token",token)
            send(op,args){ result ->
                token=UUID.randomUUID().toString()
                text="";subject="";creating=false
                send("read",JSONObject().put("id",result.getLong("id")),::show)
            }
        }
    }
    fun back(){
        if(busy)return
        text="";error=""
        when{
            creating -> {creating=false;subject=""}
            ticket!=null -> {data=JSONObject();request("list",next=0)}
            else -> onClose()
        }
    }
    BackHandler { back() }
    LaunchedEffect(Unit){ request("list") }
    Surface(Modifier.fillMaxSize(),color=Color(0xFFFFFCF6)){
        key(ticket?.optLong("id"),creating,page){
            LazyColumn(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp),
                contentPadding=PaddingValues(vertical=14.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                item {
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                        TextButton(enabled=!busy,onClick={back()}){Text("‹ Back")}
                        if(!creating) TextButton(enabled=!busy,onClick={
                            if(ticket==null)request("list") else request("read",ticket.getLong("id"))
                        }){Text("Refresh")}
                    }
                    Text("Help & support",style=MaterialTheme.typography.headlineSmall,color=Color(0xFF006545))
                    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
                    if(error.isNotEmpty())Text(error,color=MaterialTheme.colorScheme.error)
                }
                if(creating) item {
                    Box{
                        OutlinedButton(onClick={dropdown=true}){Text("Category: $category ▾")}
                        DropdownMenu(expanded=dropdown,onDismissRequest={dropdown=false}){
                            listOf("Delivery","Food safety","Meal","Payout","Account","Technical","Other").forEach { c ->
                                DropdownMenuItem(text={Text(c)},onClick={category=c;dropdown=false})
                            }
                        }
                    }
                    OutlinedTextField(subject,{subject=it.take(120)},Modifier.fillMaxWidth(),label={Text("Subject")})
                }
                else if(ticket==null){
                    item {
                        Button(enabled=!busy,onClick={creating=true;category="Other";token=UUID.randomUUID().toString()}){
                            Text("New ticket")
                        }
                        if(!busy && data.optInt("total")==0 && error.isEmpty())Text("No tickets yet")
                    }
                    items(rows?.length()?:0){ i ->
                        val r=rows!!.getJSONObject(i)
                        OutlinedButton(enabled=!busy,onClick={request("read",r.getLong("id"))},modifier=Modifier.fillMaxWidth()){
                            Text("#"+r.getLong("id")+" · "+r.getString("subject")+"\n"+r.getString("state")+" · "+r.getString("category"))
                        }
                    }
                    item {
                        Row {
                            if(page>0)TextButton(enabled=!busy,onClick={request("list",next=page-1)}){Text("Previous")}
                            if((page+1)*25<data.optInt("total"))TextButton(enabled=!busy,onClick={request("list",next=page+1)}){Text("Next")}
                        }
                    }
                } else {
                    item {
                        Text("#"+ticket.getLong("id")+" · "+ticket.getString("state"),color=Color(0xFF006545))
                        Text(ticket.getString("subject"),style=MaterialTheme.typography.titleMedium)
                        Text(ticket.getString("description"))
                    }
                    items(messages?.length()?:0){ i ->
                        val m=messages!!.getJSONObject(i)
                        Card(Modifier.fillMaxWidth()){
                            Column(Modifier.padding(14.dp)){
                                val label=when(m.getString("event")){
                                    "followup","reopen","rate" -> "You"
                                    else -> "Zomeal support"
                                }
                                Text(label+" · "+m.getString("sent").take(16).replace("T"," ")+" UTC",style=MaterialTheme.typography.labelSmall)
                                Text(m.getString("message"))
                            }
                        }
                    }
                    if(ticket.getString("state")=="Resolved" && ticket.isNull("rating")) item {
                        Text("Rate this resolution · 1 poor to 5 excellent")
                        Row(Modifier.fillMaxWidth()){
                            (1..5).forEach{ n -> TextButton(enabled=!busy,onClick={request("rate",ticket.getLong("id"),n)},modifier=Modifier.weight(1f)){Text(n.toString())} }
                        }
                    }
                }
                if(creating||ticket!=null)item{
                    val closed=ticket?.optString("state")=="Resolved"
                    Text("Never share PINs, OTPs or bank credentials.",style=MaterialTheme.typography.bodySmall)
                    OutlinedTextField(text,{text=it.take(1800)},Modifier.fillMaxWidth(),enabled=!busy,minLines=3,
                        label={Text(if(creating)"Describe the issue (10+ characters)" else "Your message")})
                    Button(enabled=!busy && (if(creating)subject.trim().length>=3 && text.trim().length>=10 else text.trim().length>=3),
                        onClick={request(if(creating)"create" else if(closed)"reopen" else "followup",ticket?.optLong("id")?:0)}){
                        Text(if(creating)"Submit ticket" else if(closed)"Reopen ticket" else "Send message")
                    }
                }
            }
        }
    }
}
