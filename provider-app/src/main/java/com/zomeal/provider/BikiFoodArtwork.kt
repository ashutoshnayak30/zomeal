package com.zomeal.provider

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import java.util.Locale

// Presentation-only aliases: never used to merge inventory or calculate quantities.
internal fun bikiFoodKind(name: String): String {
 val text = name.lowercase(Locale.ROOT)
 val aliases = listOf(
  "chicken" to listOf("chicken", "ଚିକେନ", "କୁକୁଡ଼", "କୁକୁଡ", "चिकन", "मुर्ग"),
  "eggs" to listOf("egg", "ଅଣ୍ଡା", "अंड"),
  "onion" to listOf("onion", "ପିଆଜ", "प्याज"),
  "tomato" to listOf("tomato", "ଟମାଟ", "टमाट"),
  "oil" to listOf("oil", "ତେଲ", "तेल"),
  "atta" to listOf("atta", "flour", "ଅଟା", "ଆଟା", "आटा"),
  "dal" to listOf("dal", "lentil", "ଡାଲି", "ଡାଲ", "दाल"),
  "rice" to listOf("rice", "ଚାଉଳ", "ଭାତ", "चावल"),
  "potato" to listOf("potato", "ଆଳୁ", "आलू"),
  "salt" to listOf("salt", "ଲୁଣ", "नमक")
 )
 return aliases.firstOrNull { (_, words) -> words.any { word ->
  if (word.all { it in 'a'..'z' }) Regex("\\b${Regex.escape(word)}(?:s)?\\b").containsMatchIn(text)
  else text.contains(word)
 } }?.first ?: "unknown"
}

/** Bundled vector artwork: no network downloads, emoji fonts or external asset licenses. */
@Composable internal fun BikiFoodArtwork(name: String, dish: Boolean = false) {
 val kind = bikiFoodKind(name)
 Canvas(Modifier.size(24.dp)) {
  val scale = size.minDimension / 48f
  fun p(x:Float,y:Float)=Offset(x*scale,y*scale)
  fun oval(c:Color,x:Float,y:Float,w:Float,h:Float)=drawOval(c,p(x,y),Size(w*scale,h*scale))
  fun line(c:Color,x:Float,y:Float,x2:Float,y2:Float,width:Float=2f)=drawLine(c,p(x,y),p(x2,y2),width*scale)
  val green=Color(0xFF358350)
  val cream=Color(0xFFFFF5D9)
  fun bowl(grain:Color) {
   val shape=Path().apply { moveTo(5*scale,23*scale); cubicTo(8*scale,47*scale,40*scale,47*scale,43*scale,23*scale); close() }
   drawPath(shape,Color(0xFF96B6BB)); oval(Color(0xFFDFEBE8),5f,16f,38f,17f)
   oval(grain,8f,17f,32f,12f)
   repeat(15){i->oval(if(kind=="dal")Color(0xFFD99B25) else Color.White,11f+(i%5)*5.4f,19f+(i/5)*3f,3.5f,2f)}
  }
  if(dish) {
   drawCircle(Color(0xFFE7EBE6),22*scale,p(24f,24f));drawCircle(Color.White,19*scale,p(24f,24f))
   oval(Color(0xFFF4EBD2),9f,11f,15f,26f)
   repeat(13){i->oval(Color.White,11f+(i%3)*3.7f,13f+(i/3)*4.2f,3f,2f)}
   oval(Color(0xFFC87C24),24f,12f,15f,25f)
   repeat(5){i->oval(if(kind=="eggs")cream else Color(0xFFDEAD45),26f+(i%2)*5f,15f+(i/2)*7f,5f,6f)}
   repeat(4){i->oval(green,27f+(i%2)*6f,18f+(i/2)*12f,3f,2f)}
  } else when(kind) {
   "rice", "dal" -> bowl(if(kind=="dal")Color(0xFFECC34D) else cream)
   "atta", "salt" -> {
    val sack=Path().apply{moveTo(13*scale,8*scale);lineTo(35*scale,8*scale);lineTo(32*scale,17*scale);quadraticBezierTo(45*scale,41*scale,33*scale,43*scale);lineTo(15*scale,43*scale);quadraticBezierTo(3*scale,41*scale,16*scale,17*scale);close()}
    drawPath(sack,if(kind=="atta")Color(0xFFD4AD77) else Color(0xFFC5DCE3));line(Color(0xFF916A42),14f,15f,34f,15f)
    oval(cream,14f,24f,20f,12f);line(Color(0xFFB38D42),24f,26f,24f,34f)
   }
   "onion" -> {
    oval(Color(0xFFB774B0),7f,14f,34f,29f);oval(Color(0xFFDDA7CF),14f,14f,20f,29f);oval(Color(0xFFEBC5DF),21f,15f,7f,27f)
    line(green,24f,16f,20f,5f);line(green,24f,16f,29f,4f)
   }
   "tomato" -> {
    oval(Color(0xFFE65A40),6f,13f,36f,30f);oval(Color(0xFFFF8D69),11f,17f,8f,7f)
    repeat(5){i->val a=i*1.256f;line(green,24f,15f,24f+kotlin.math.cos(a)*11f,15f+kotlin.math.sin(a)*7f,3f)}
    line(green,24f,15f,27f,5f)
   }
   "eggs" -> {oval(Color(0xFFC4A78D),5f,36f,38f,6f);oval(Color(0xFFE9C7A0),8f,8f,17f,31f);oval(cream,24f,12f,17f,28f)}
   "oil" -> {
    drawRoundRect(Color(0xFFEBC345),p(13f,15f),Size(22*scale,29*scale),androidx.compose.ui.geometry.CornerRadius(5*scale))
    drawRect(Color(0xFF65914F),p(18f,5f),Size(12*scale,9*scale));drawRect(cream,p(15f,25f),Size(18*scale,11*scale));oval(green,21f,27f,6f,7f)
   }
   "chicken" -> {line(cream,29f,29f,39f,39f,7f);drawCircle(cream,4*scale,p(40f,36f));drawCircle(cream,4*scale,p(36f,41f));oval(Color(0xFFBB7039),6f,8f,28f,28f);oval(Color(0xFFDE9A54),9f,10f,21f,22f)}
   "potato" -> {oval(Color(0xFFD6B178),5f,13f,37f,27f);repeat(5){i->drawCircle(Color(0xFFAC8554),1.2f*scale,p(13f+(i%3)*9f,21f+(i/3)*10f))}}
   else -> {drawRoundRect(Color(0xFFDCE9E2),p(9f,12f),Size(30*scale,29*scale),androidx.compose.ui.geometry.CornerRadius(4*scale));drawRect(green,p(8f,9f),Size(32*scale,7*scale));drawRect(green,p(19f,24f),Size(10*scale,3*scale))}
  }
 }
}
