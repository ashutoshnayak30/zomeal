package com.zomeal.app

import java.time.LocalDate
import java.time.DayOfWeek
import java.time.temporal.TemporalAdjusters

internal data class HistoryOrder(val id:String,val date:String,val slot:String,val status:String,val name:String,val guest:Int=0)

internal object OrderHistoryModel {
    fun daily(rows:List<HistoryOrder>,filter:String,today:String,date:String?=null):List<HistoryOrder> = rows.filter {
        (date==null || it.date==date) && when(filter) {
            "Upcoming" -> upcoming(it,today)
            "Delivered" -> it.status=="DELIVERED"
            "Paused" -> it.status=="PAUSED"
            else -> date!=null || it.date<=today
        }
    }.sortedWith(if(filter=="Upcoming") compareBy<HistoryOrder>{it.date}.thenBy{it.slot!="LUNCH"}.thenBy{it.guest}
        else compareByDescending<HistoryOrder>{it.date}.thenBy{it.slot!="LUNCH"}.thenBy{it.guest})
    fun monthRanges(month:String):List<Pair<String,String>> {
        val first=java.time.YearMonth.parse(month).atDay(1)
        return (1..first.lengthOfMonth() step 7).map { day -> first.withDayOfMonth(day).toString() to first.withDayOfMonth(minOf(day+6,first.lengthOfMonth())).toString() }
    }
    fun week(date:String):String = LocalDate.parse(date).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString()
    fun upcoming(order:HistoryOrder,today:String):Boolean = order.date>=today && order.status in setOf("SCHEDULED","CONFIRMED","PENDING","PREPARING","PACKING","READY","OUT_FOR_DELIVERY")
    fun period(rows:List<HistoryOrder>,mode:String,key:String):List<HistoryOrder> = when(mode) {
        "Weekly" -> rows.filter { week(it.date)==key }
        "Monthly" -> rows.filter { it.date.startsWith(key) }
        else -> rows
    }
    // Count delivered days, not guest portions, for the weekly x-of-7 display.
    fun deliveredDays(rows:List<HistoryOrder>,slot:String):Int = rows.filter { it.guest==0 && it.slot==slot && it.status=="DELIVERED" }.map{it.date}.distinct().size
    fun scheduledDays(rows:List<HistoryOrder>,slot:String):Int = rows.filter { it.guest==0 && it.slot==slot }.map{it.date}.distinct().size
}
