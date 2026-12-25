package com.zomeal.provider

import android.graphics.*
import android.graphics.pdf.PdfDocument
import org.json.JSONObject
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun writePartnerReport(out:java.io.OutputStream,name:String,rows:List<JSONObject>){
    val receipt=name.endsWith("Receipt")
    val payouts=receipt || name.startsWith("Payouts")
    val demo=name.startsWith("DEMO")
    val pages=rows.chunked(if(payouts) 1 else 17)
    val green=Color.rgb(0,96,68)
    val ink=Color.rgb(19,48,42)
    val mint=Color.rgb(231,246,237)
    val muted=Color.rgb(79,101,95)
    val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    val india=Locale("en","IN")
    val formatter=java.text.NumberFormat.getCurrencyInstance(india)
    fun money(p:Long)=formatter.format(java.math.BigDecimal.valueOf(p,2))
    fun JSONObject.field(k:String)=optString(k).takeUnless{it.isBlank()||it=="null"} ?: "-"
    fun day(d:String)=runCatching{LocalDate.parse(d).format(DateTimeFormatter.ofPattern("dd MMM yyyy",india))}.getOrDefault("-")
    fun postedAt(d:String)=runCatching{OffsetDateTime.parse(d).atZoneSameInstant(ZoneId.of("Asia/Kolkata")).format(DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm",india))}.getOrDefault("-")
    val total=rows.sumOf{if(receipt)it.getLong("amount_paise") else it.getLong("provider_net_paise")*(if(payouts)-1L else 1L)}
    val pdf=PdfDocument()
    try{
        pages.forEachIndexed{i,part->
            val page=pdf.startPage(PdfDocument.PageInfo.Builder(595,842,i+1).create())
            val c=page.canvas
            fun band(y:Int,h:Int,color:Int){paint.color=color;c.drawRect(32f,y.toFloat(),563f,(y+h).toFloat(),paint)}
            fun text(value:String,x:Int,y:Int,size:Int=11,color:Int=ink,bold:Boolean=false,right:Boolean=false,width:Int=520){
                paint.color=color
                paint.typeface=if(bold)Typeface.DEFAULT_BOLD else Typeface.DEFAULT
                paint.textSize=size.toFloat()
                paint.textAlign=if(right)Paint.Align.RIGHT else Paint.Align.LEFT
                paint.textScaleX=1f
                paint.textScaleX=minOf(1f,width/paint.measureText(value).coerceAtLeast(1f))
                c.drawText(value,x.toFloat(),y.toFloat(),paint)
            }
            band(30,4,green)
            text("Zomeal.",32,70,25,green,true)
            text(if(demo)"DEMO ONLY - No money sent" else if(receipt)"Payout receipt" else name.dropLast(8),563,69,17,ink,true,true,350)
            text(rows.first().field("kitchen").let{if(it=="-")"Zomeal Partner" else it},32,96,12,muted,true,width=320)
            if(!receipt)text(YearMonth.parse(name.takeLast(7)).format(DateTimeFormatter.ofPattern("MMMM yyyy",india)),563,96,12,muted,right=true)
            band(116,60,mint)
            text(if(demo)"Simulated amount" else if(payouts)"Net paid" else "Net ledger movement",45,152,14,green,true)
            text(money(total),549,154,22,green,true,true,290)
            if(payouts){
                part.forEachIndexed{j,r->
                    val y=195+j*176
                    val coverage=r.optJSONObject("coverage")
                    val amount=if(receipt)total else -r.getLong("provider_net_paise")
                    band(y,30,green)
                    text(postedAt(r.field(if(receipt)"paid_at" else "created_at"))+" IST   /   "+r.field(if(receipt)"preferred_method" else "method"),44,y+20,11,Color.WHITE,true,width=300)
                    text(money(amount),550,y+20,13,Color.WHITE,true,true,185)
                    fun line(n:Int,label:String,v:String){
                        text(label,44,y+52+n*23,11,muted)
                        text(v,550,y+52+n*23,11,ink,true,true,357)
                    }
                    line(0,"Delivery period",coverage?.let{day(it.field("start"))+" to "+day(it.field("end"))} ?: "Allocation unavailable")
                    line(1,"Meals delivered",coverage?.let{
                        val l=it.getInt("lunch");val d=it.getInt("dinner")
                        "Lunch: $l     Dinner: $d     Total: ${l+d}"
                    } ?: "-")
                    line(2,"Payment reference",r.field(if(receipt)"payment_reference" else "reference"))
                    line(3,if(receipt)"Request ID" else "Ledger ID",r.field("id"))
                    if(receipt)line(4,"Requested (IST)",postedAt(r.field("requested_at")))
                    else line(4,"Payout request ID",r.field("request_id"))
                    if(!demo && coverage!=null && coverage.has("fees_paise")){
                        val lunch=coverage.getLong("lunch_paise")
                        val dinner=coverage.getLong("dinner_paise")
                        val fee=coverage.getLong("fees_paise")
                        val offset=coverage.getLong("cash_paise")
                        val other=coverage.getLong("other_paise")
                        if(lunch+dinner-fee+offset+other==amount){
                            band(373,32,green)
                            text("Earnings & deductions",44,395,12,Color.WHITE,true)
                            text("INR",550,395,11,Color.WHITE,true,true)
                            fun item(n:Int,label:String,value:Long,highlight:Boolean=false){
                                val top=405+n*40
                                if(highlight)band(top,40,mint)
                                text(label,44,top+25,12,ink,highlight,width=320)
                                text(money(value),550,top+25,13,green,true,true,170)
                            }
                            item(0,"Lunch  /  "+coverage.getInt("lunch")+" meals",lunch)
                            item(1,"Dinner  /  "+coverage.getInt("dinner")+" meals",dinner)
                            item(2,"Total revenue  /  "+(coverage.getInt("lunch")+coverage.getInt("dinner"))+" meals",lunch+dinner,true)
                            item(3,if(coverage.optBoolean("standard_fee"))"Zomeal fee (14% including GST)" else "Zomeal fee (including GST)",-fee)
                            val dates=coverage.field("cash_dates")
                            item(4,"Customer cash adjustment"+if(dates=="-")"" else "  /  "+dates,offset)
                            if(other!=0L)item(5,"Other adjustments",other)
                            item(if(other==0L)5 else 6,"Final payout",amount,true)
                        }
                    }
                }
            }else{
                val meals=rows.filter{it.field("entry_type")=="MEAL_EARNING"}
                val lunch=meals.count{it.field("meal_slot")=="LUNCH"}
                val dinner=meals.count{it.field("meal_slot")=="DINNER"}
                text("Posted meals    Lunch: $lunch     Dinner: $dinner",34,201,11,green,true)
                text("Fees: "+money(rows.sumOf{it.optLong("commission_paise")}),560,201,11,green,true,true,230)
                band(215,28,green)
                text("Posted (IST)",43,234,10,Color.WHITE,true)
                text("Entry",176,234,10,Color.WHITE,true)
                text("Fee",433,234,10,Color.WHITE,true,true)
                text("Net",550,234,10,Color.WHITE,true,true)
                part.forEachIndexed{j,r->
                    val y=263+j*28
                    if(j%2==0)band(y-19,28,mint)
                    text(postedAt(r.field("created_at")),43,y,10)
                    text(if(r.field("entry_type")=="MEAL_EARNING")r.field("meal_slot") else r.field("entry_type").replace('_',' '),176,y,10,width=155)
                    text(money(r.optLong("commission_paise")),433,y,10,muted,right=true,width=90)
                    text(money(r.getLong("provider_net_paise")),550,y,11,green,true,true,108)
                }
            }
            band(746,34,Color.rgb(255,246,221))
            text("Zomeal fee: 14% including GST   /   Standard rate on eligible meal sales",44,768,11,ink,true)
            text(if(demo)"Simulation only" else "Zomeal Partner   /   Not a tax invoice or bank confirmation",32,803,10,muted)
            text("Page ${i+1} of ${pages.size}",563,803,10,muted,right=true)
            pdf.finishPage(page)
        }
        pdf.writeTo(out)
    }finally{pdf.close()}
}
