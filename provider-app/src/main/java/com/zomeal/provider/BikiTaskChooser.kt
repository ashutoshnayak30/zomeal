package com.zomeal.provider

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

@Composable internal fun BikiTaskChooser(onClose:()->Unit,onTask:(String)->Unit,tools:@Composable ()->Unit){
 var expanded by remember { mutableStateOf(false) }
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false,decorFitsSystemWindows=false)){
  Surface(color=Color(0xFFF5F9F6),modifier=Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.union(WindowInsets.ime))){
   Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom=56.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){Icon(Icons.Outlined.SmartToy,null,tint=Color(0xFF087F43));Text(" BIKI",Modifier.weight(1f),fontSize=20.sp,fontWeight=FontWeight.Bold,color=Color(0xFF087F43));TextButton(onClick=onClose){Text("Close")}}
    Text("What would you like to record?",fontSize=20.sp,lineHeight=26.sp,fontWeight=FontWeight.Bold,color=Color(0xFF183D2C))
    Text("Choose a task. Speak. Review.",fontSize=13.sp,color=Color(0xFF63746A))
    Row(Modifier.height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(12.dp)){
     BikiTaskTile("Opening stock","Before cooking",Icons.Outlined.Inventory2,Color(0xFFE5F7ED),Modifier.weight(1f).fillMaxHeight()){onTask("OPEN")}
     BikiTaskTile("Closing stock","What is left",Icons.Outlined.FactCheck,Color(0xFFFFF3DB),Modifier.weight(1f).fillMaxHeight()){onTask("CLOSE")}
    }
    Row(Modifier.height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(12.dp)){
     BikiTaskTile("Purchases","What you bought",Icons.Outlined.ShoppingBasket,Color(0xFFF0EBFC),Modifier.weight(1f).fillMaxHeight()){onTask("PURCHASE")}
     BikiTaskTile("Recipe","How you cook",Icons.Outlined.Restaurant,Color(0xFFE6F2FC),Modifier.weight(1f).fillMaxHeight()){onTask("RECIPE")}
    }
    Card(onClick={onTask("SUMMARY")},colors=CardDefaults.cardColors(containerColor=Color(0xFFE5F7ED)),shape=RoundedCornerShape(16.dp),border=BorderStroke(1.dp,Color(0xFFCDE5D6))){
     Row(Modifier.fillMaxWidth().padding(16.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
      Icon(Icons.Outlined.PieChart,null,tint=Color(0xFF087F43))
      Column(Modifier.weight(1f)){Text("Kitchen summary",fontSize=16.sp,fontWeight=FontWeight.SemiBold);Text("Meals, stock & costs",fontSize=12.sp)}
      Icon(Icons.Outlined.ArrowForward,null,tint=Color(0xFF087F43))
     }
    }
    Text("Your saved voice language appears before recording. You can change it there.",fontSize=12.sp,color=Color(0xFF63746A))
    TextButton(onClick={expanded=!expanded},modifier=Modifier.fillMaxWidth()){Text(if(expanded)"Hide kitchen tools & history ↑" else "Kitchen tools & history ↓")}
    if(expanded)tools()
    Text("No background listening. Nothing is saved until you review and confirm.",fontSize=12.sp,color=Color(0xFF63746A))
   }
  }
 }
}
@Composable private fun BikiTaskTile(title:String,subtitle:String,icon:ImageVector,tint:Color,modifier:Modifier,onClick:()->Unit){
 Card(onClick=onClick,modifier=modifier,shape=RoundedCornerShape(16.dp),colors=CardDefaults.cardColors(containerColor=tint)){
  Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
   Icon(icon,null,Modifier.size(26.dp),tint=Color(0xFF087F43))
   Text(title,fontWeight=FontWeight.SemiBold,fontSize=15.sp,color=Color(0xFF183D2C))
   Row(verticalAlignment=Alignment.CenterVertically){Text(subtitle,Modifier.weight(1f),fontSize=12.sp,color=Color(0xFF52665A));Icon(Icons.Outlined.ArrowForward,null,Modifier.size(18.dp),tint=Color(0xFF087F43))}
  }
 }
}
