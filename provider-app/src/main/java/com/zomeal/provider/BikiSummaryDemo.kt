package com.zomeal.provider

import org.json.JSONArray
import org.json.JSONObject

/** Synthetic local-only fixtures. Never passed to a repository/save method. */
internal fun summaryDemo(customers:Int,slot:String,date:String):JSONObject {
 require(customers in listOf(100,200,500))
 require(slot in listOf("LUNCH","DINNER"))
 val scale=customers/100
 val lunch=slot=="LUNCH"
 val active=92*scale
 val delivered=(if(lunch)72 else 28)*scale
 val choices=JSONArray().apply{
  put(JSONObject().put("name",if(lunch)"Chicken curry + rice" else "Chicken masala + roti").put("count",40*scale))
  put(JSONObject().put("name",if(lunch)"Dal, rice & seasonal vegetables" else "Dal tadka, roti & vegetables").put("count",32*scale))
  put(JSONObject().put("name",if(lunch)"Egg curry + rice" else "Egg masala + roti").put("count",20*scale))
 }
 val stock=JSONArray()
 listOf(Triple("Rice",12,"kg"),Triple("Atta",8,"kg"),Triple("Dal",4,"kg"),Triple("Onion",6,"kg"),Triple("Tomato",4,"kg"),Triple("Chicken",7,"kg"),Triple("Eggs",60,"piece"),Triple("Oil",3,"litre")).forEach{(name,q,unit)->
  stock.put(JSONObject().put("item",name).put("quantity",q*scale).put("unit",unit))
 }
 val expenses=JSONArray()
 listOf("Grains" to 180000L,"Vegetables" to 115000L,"Meat & eggs" to 360000L,"Oil & spices" to 95000L,"Packaging" to 46000L,"Delivery" to 60000L).forEach{(category,paise)->
  expenses.put(JSONObject().put("entry_date",date).put("kind","EXPENSE").put("cost_type","VARIABLE").put("category",category).put("amount_paise",paise*scale))
 }
 return JSONObject().put("meal",JSONObject().put("metrics",JSONObject().put("active",active).put("delivered",delivered)
  .put("paused",5*scale).put("cancelled",3*scale).put("out_for_delivery",(if(lunch)12 else 24)*scale)).put("choices",choices))
  .put("stock",JSONObject().put("kind","OPEN").put("counted_at",date+"T07:00:00+05:30").put("rows",stock))
  .put("costs",JSONObject().put("entries",expenses))
}
