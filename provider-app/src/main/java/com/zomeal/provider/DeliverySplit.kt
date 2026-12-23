package com.zomeal.provider

internal data class RouteStop(val id:String, val pin:String, val area:String, val street:String, val rider:String) {
    fun matches(code:String, query:String) = pin.startsWith(code.trim()) &&
        (area + " " + street).contains(query.trim(), ignoreCase=true)
}

internal fun filterRouteStops(stops:List<RouteStop>,pin:String,query:String):List<RouteStop> {
    val exact=stops.any { it.area.equals(query.trim(),true) }
    return stops.filter { if(exact) it.pin.startsWith(pin.trim()) && it.area.equals(query.trim(),true) else it.matches(pin,query) }
}

// Preserve saved routes only for riders still on duty.
internal fun splitRoutes(stops:List<RouteStop>, available:List<String>, manual:Map<String,String>):Map<String,String> {
    val duty = available.toSet()
    val selected = manual.filterValues { it in duty }
    val result = stops.associate { it.id to (selected[it.id] ?: it.rider.takeIf(duty::contains).orEmpty()) }.toMutableMap()
    val remaining = stops.filter { result[it.id].isNullOrBlank() }
        .sortedWith(compareBy({it.pin},{it.area.lowercase()},{it.street.lowercase()},{it.id}))
    val pool = available.filterNot { it in selected.values }.ifEmpty { available }
    if (pool.isEmpty()) return result
    val loads = result.values.groupingBy { it }.eachCount().toMutableMap()
    val counts = pool.associateWith { 0 }.toMutableMap()
    repeat(remaining.size) {
        val next = pool.minBy { loads[it] ?: 0 }
        loads[next] = (loads[next] ?: 0) + 1
        counts[next] = counts.getValue(next) + 1
    }
    var index = 0
    for ((rider,n) in counts) repeat(n) { result[remaining[index++].id] = rider }
    return result
}

// Limit the encoded payload without cutting a customer record in half.
internal fun <T> routePages(rows:List<T>,limit:Int,size:(String)->Int,format:(List<T>)->String):List<String>{
    val pages=mutableListOf<String>()
    var start=0
    for(end in 1..rows.size){
        if(size(format(rows.subList(start,end)))>limit){
            if(end-1==start) return emptyList()
            pages+=format(rows.subList(start,end-1))
            start=end-1
            if(size(format(rows.subList(start,end)))>limit) return emptyList()
        }
    }
    if(start<rows.size) pages+=format(rows.subList(start,rows.size))
    return pages
}
