package com.zomeal.provider

import androidx.compose.foundation.background
import androidx.compose.foundation.BorderStroke
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalDensity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PartnerWorkspace(onDismissRequest:()->Unit,heading:String,hint:String,
    confirmButton:@Composable ()->Unit,dismissButton:(@Composable ()->Unit)?=null,text:@Composable ()->Unit) {
    val host = LocalView.current
    Dialog(onDismissRequest,properties=DialogProperties(usePlatformDefaultWidth=false,decorFitsSystemWindows=false)) {
        val view = LocalView.current
        val density = LocalDensity.current
        // A full-screen dialog can extend below the activity's visible frame on
        // three-button devices. Measure both in screen coordinates, not window coordinates.
        var bottomPx by remember(view,density) { mutableIntStateOf(with(density) { 56.dp.roundToPx() }) }
        DisposableEffect(view,host,density) {
            val frame = android.graphics.Rect()
            val location = IntArray(2)
            val listener = android.view.ViewTreeObserver.OnPreDrawListener {
                host.getWindowVisibleDisplayFrame(frame)
                view.getLocationOnScreen(location)
                val bars = ViewCompat.getRootWindowInsets(host)
                    ?.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.navigationBars())?.bottom ?: 0
                if (frame.height() > 0 && view.height > 0) {
                    bottomPx = maxOf(bars, location[1] + view.height - frame.bottom)
                        .coerceIn(0, view.height)
                }
                true
            }
            view.viewTreeObserver.addOnPreDrawListener(listener)
            onDispose {
                if(view.viewTreeObserver.isAlive) view.viewTreeObserver.removeOnPreDrawListener(listener)
            }
        }
        val safeBottom = maxOf(bottomPx, WindowInsets.safeDrawing.getBottom(density),
            WindowInsets.ime.getBottom(density), WindowInsets.navigationBarsIgnoringVisibility.getBottom(density))
        Column(Modifier.fillMaxSize().background(Color(0xFFF5F9F6))
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top))
            .padding(bottom=with(density) { safeBottom.toDp() } + 12.dp)) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart=24.dp,bottomEnd=24.dp))
                .background(Brush.horizontalGradient(listOf(Color(0xFF005C39),Color(0xFF078243),Color(0xFF79B939))))
                .padding(20.dp,16.dp)) {
                Text(heading,fontSize=20.sp,fontWeight=FontWeight.Bold,color=Color.White)
                Text(hint,fontSize=12.sp,color=Color.White)
            }
            Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal=13.dp,vertical=12.dp)) { text() }
            Row(Modifier.fillMaxWidth().background(Color.White).padding(16.dp,8.dp),
                horizontalArrangement=Arrangement.End,verticalAlignment=Alignment.CenterVertically) {
                dismissButton?.invoke()
                Spacer(Modifier.width(10.dp))
                Box(Modifier.weight(1f),contentAlignment=Alignment.CenterEnd){ confirmButton() }
            }

        }
    }
}

@Composable
internal fun RoutePanel(content:@Composable ColumnScope.()->Unit) {
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(17.dp),color=Color.White,
        border=BorderStroke(1.dp,Color(0xFFDFEBE4)),shadowElevation=1.dp) {
        Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp),content=content)
    }
}

@Composable
internal fun RoutePerson(name:String,detail:String,modifier:Modifier=Modifier) {
    Row(modifier,verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
        Surface(shape=RoundedCornerShape(50),color=Color(0xFFDFF6E9)){
            Box(Modifier.size(38.dp),contentAlignment=Alignment.Center){
                Text(name.trim().take(1).uppercase(),fontSize=15.sp,fontWeight=FontWeight.Bold,color=Color(0xFF00633F))
            }
        }
        Column(Modifier.weight(1f)){
            Text(name,fontSize=14.sp,fontWeight=FontWeight.Bold,color=Color(0xFF132D23))
            Text(detail,fontSize=12.sp,lineHeight=17.sp,color=Color(0xFF597066))
        }
    }
}

@Composable
internal fun RouteTag(value:String,warning:Boolean=false){
    Surface(shape=RoundedCornerShape(11.dp),color=if(warning) Color(0xFFFFF2D6) else Color(0xFFDFF6E9)){
        Text(value,Modifier.padding(horizontal=10.dp,vertical=6.dp),color=if(warning) Color(0xFF904900) else Color(0xFF00633F),fontWeight=FontWeight.SemiBold,fontSize=12.sp)
    }
}

@Composable
internal fun RouteSearch(query:String,hint:String,change:(String)->Unit){
    OutlinedTextField(query,change,Modifier.fillMaxWidth(),singleLine=true,shape=RoundedCornerShape(13.dp),
        leadingIcon={Icon(Icons.Outlined.Search,null,tint=Color(0xFF597066))},
        placeholder={Text(hint,fontSize=13.sp)},colors=OutlinedTextFieldDefaults.colors(
            unfocusedContainerColor=Color.White,focusedContainerColor=Color.White,unfocusedBorderColor=Color(0xFFCDDED5)))
}
