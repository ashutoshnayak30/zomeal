package com.zomeal.app

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Presentation only: never changes subscription eligibility, billing or server status. */
internal object PlanDisplay {
    private fun day(value: String?): Long? {
        if (value == null || !value.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) return null
        return runCatching {
            SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                isLenient = false
                timeZone = TimeZone.getTimeZone("UTC")
            }.parse(value)?.time?.div(86_400_000L)
        }.getOrNull()
    }

    fun today(now: Date = Date()): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    }.format(now)

    fun remaining(start: String?, end: String?, today: String = today()): Int {
        val last = day(end) ?: return 0
        val current = day(today) ?: return 0
        val first = day(start)
        if (first != null && first > last) return 0
        return (last - maxOf(current, first ?: current) + 1).coerceAtLeast(0).toInt()
    }

    fun status(raw: String?, start: String?, end: String?, today: String = today()): String {
        val value = raw?.uppercase(Locale.US).orEmpty()
        if (value.isBlank()) return "Status unavailable"
        if (value in setOf("ACTIVE", "PAUSED", "CANCEL_PENDING")) {
            val first = day(start)
            val last = day(end)
            val current = day(today)
            if (first == null || last == null || current == null || first > last) return "Check plan dates"
            if (last < current) return "Plan ended"
            if (first > current) return "Starts soon"
        }
        return value.replace('_', ' ').lowercase(Locale.US).replaceFirstChar { it.uppercase() }
    }
}
