package com.zomeal.provider

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.math.BigDecimal
import java.math.RoundingMode

internal data class ServingRule(val item:String,val quantity:String,val unit:String,val people:Int,val price:String,val basis:String)
internal fun servingRuleCost(rule:ServingRule):BigDecimal? {
 require(rule.item.isNotBlank() && rule.item.length<=100)
 require(rule.people in 1..10000 && recipeFamily(rule.unit)!="unknown")
 require(rule.quantity.toBigDecimal()>BigDecimal.ZERO && rule.quantity.toBigDecimal()<=BigDecimal("1000000"))
 require(rule.price.isBlank() || rule.price.toBigDecimal() in BigDecimal.ZERO..BigDecimal("1000000"))
 return recipeBatchCost(rule.quantity,rule.unit,rule.price,rule.basis)?.divide(rule.people.toBigDecimal(),12,RoundingMode.HALF_UP)
}

/** A reviewed draft only. Persistence uses the existing menu-linked recipe save. */
@Composable internal fun BikiServingRule(enabled:Boolean, onUse:(ServingRule)->Unit) {
 var expanded by remember { mutableStateOf(false) }
 var item by remember { mutableStateOf("") }
 var quantity by remember { mutableStateOf("1") }
 var unit by remember { mutableStateOf("kg") }
 var people by remember { mutableStateOf("") }
 var price by remember { mutableStateOf("") }
 var basis by remember { mutableStateOf("kg") }
 var reviewed by remember { mutableStateOf(false) }
 Surface(color=Color(0xFFE7F3EB),shape=MaterialTheme.shapes.medium) {
  Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
   TextButton({expanded=!expanded},enabled=enabled){Text(if(expanded)"Hide serving rule" else "Teach BIKI a serving rule")}
   if(expanded) {
    Text("Example: 1 kg raw rice feeds 7 people, at ₹35 per kg. Choose the menu dish above first.",fontSize=12.sp)
    OutlinedTextField(item,{item=it;reviewed=false},label={Text("Raw ingredient · e.g. Rice")},enabled=enabled,singleLine=true,modifier=Modifier.fillMaxWidth())
    OutlinedTextField(quantity,{quantity=it;reviewed=false},label={Text("Batch quantity")},enabled=enabled,singleLine=true,modifier=Modifier.fillMaxWidth())
    Row(Modifier.horizontalScroll(rememberScrollState())){listOf("kg","g","litre","ml","piece").forEach{u->TextButton({unit=u;basis=when(u){"g"->"kg";"ml"->"litre";else->u};reviewed=false},enabled=enabled){Text(if(unit==u)"[$u]" else u,fontSize=12.sp)}}}
    OutlinedTextField(people,{people=it;reviewed=false},label={Text("This quantity feeds how many people?")},enabled=enabled,singleLine=true,modifier=Modifier.fillMaxWidth())
    OutlinedTextField(price,{price=it;reviewed=false},label={Text("Price ₹ · optional, blank means unknown")},enabled=enabled,singleLine=true,modifier=Modifier.fillMaxWidth())
    Row{listOf(when(unit){"g"->"kg";"ml"->"litre";else->unit},"batch").forEach{p->FilterChip(basis==p,{basis=p;reviewed=false},label={Text(if(p=="batch")"Full batch cost" else "₹ per $p")},enabled=enabled)}}
    val rule=ServingRule(item.trim(),quantity,unit,people.toIntOrNull()?:0,price,basis)
    val result=runCatching{servingRuleCost(rule)}
    if(result.isSuccess) {
     val perPerson=recipeScale(quantity,rule.people,1)*recipeBase(unit)
     val base=when(recipeFamily(unit)){"mass"->"g";"volume"->"ml";else->"piece"}
     Text("Per person: ${recipeQuantity(perPerson,base)}",fontSize=14.sp)
     Text(result.getOrNull()?.let{"Ingredient cost per person: ₹${it.setScale(2,RoundingMode.HALF_UP)}"}?:"Ingredient cost per person: price needed",fontSize=14.sp)
    } else Text("Enter a positive quantity and 1–10,000 people. Price must be blank or a non-negative number.",fontSize=12.sp)
    Text("Raw ingredient cost only, not full meal cost. Add oil, spices and other ingredients separately. Piece weights are not guessed.",fontSize=12.sp)
    Row{Checkbox(reviewed,{reviewed=it},enabled=enabled&&result.isSuccess);Text("I checked the quantity, people and price basis",fontSize=12.sp,modifier=Modifier.weight(1f).padding(top=12.dp))}
    Button({onUse(rule);expanded=false;reviewed=false},enabled=enabled&&result.isSuccess&&reviewed,modifier=Modifier.fillMaxWidth()){Text("Use rule in recipe draft")}
    Text("Not saved yet. Review the complete recipe, then save to your kitchen.",fontSize=11.sp)
   }
  }
 }
}
