package com.zomeal.provider

internal data class RouteStop(val id:String, val pin:String, val area:String, val street:String, val rider:String) {
    fun matches(code:String, query:String) = pin.startsWith(code.trim()) &&
        (area + " " + street).contains(query.trim(), ignoreCase=true)
}

internal fun filterRouteStops(stops:List<RouteStop>,pin:String,query:String):List<RouteStop> {
    val exact=stops.any { it.area.equals(query.trim(),true) }
    return stops.filter { if(exact) it.pin.startsWith(pin.trim()) && it.area.equals(query.trim(),true) else it.matches(pin,query) }
}

// Explicit selections override existing routes. Only unassigned meals enter the automatic split.
internal fun splitRoutes(stops:List<RouteStop>, available:List<String>, manual:Map<String,String>):Map<String,String> {
    val result = stops.associate { it.id to (manual[it.id] ?: it.rider) }.toMutableMap()
    val remaining = stops.filter { result[it.id].isNullOrBlank() }
        .sortedWith(compareBy({it.pin},{it.area.lowercase()},{it.street.lowercase()},{it.id}))
    val pool = available.filterNot { it in manual.values }.ifEmpty { available }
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
