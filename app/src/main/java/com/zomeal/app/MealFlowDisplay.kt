package com.zomeal.app

internal data class NextMealDisplay(val date: String, val slot: String, val name: String, val status: String)

internal object MealFlowDisplay {
    fun beforeCutoff(slot: String, targetDate: String, today: String, hour: Int): Boolean =
        targetDate > today || (targetDate == today && hour < if (slot.equals("LUNCH", true)) 8 else 18)

    fun next(meals: List<NextMealDisplay>, today: String): NextMealDisplay? =
        meals.filter { it.date >= today && it.slot in setOf("LUNCH", "DINNER") &&
            it.status in setOf("SCHEDULED", "CONFIRMED", "PENDING", "PREPARING", "PACKING", "READY", "OUT_FOR_DELIVERY") }
            .sortedWith(compareBy<NextMealDisplay> { it.date }.thenBy { if (it.slot == "LUNCH") 0 else 1 })
            .firstOrNull()

    fun pauseError(updated: Int?): String? = when {
        updated == null || updated < 0 -> "The server did not confirm the result. Check Orders before retrying."
        updated == 0 -> "No meals were paused. They may already be paused, charged, outside the cut-off, or not scheduled. Check Orders."
        else -> null
    }
}
