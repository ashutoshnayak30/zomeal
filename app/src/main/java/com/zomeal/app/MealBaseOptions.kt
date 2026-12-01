package com.zomeal.app

/** A slash between recognised bases means choose one, never include both. */
internal fun offeredBaseAlternatives(label: String): List<String> {
    val names = label.substringBefore(" · Portions:").split('/').map(String::trim)
    val known = setOf("rice", "roti", "paratha", "chapati", "chapatti", "puri", "poori")
    return if (names.size > 1 && names.all { it.lowercase() in known }) names.distinctBy { it.lowercase() } else emptyList()
}
