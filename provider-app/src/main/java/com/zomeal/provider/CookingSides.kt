package com.zomeal.provider

internal data class CookingBatch(val meals: Int, val dishes: List<String>?, val base: String? = null)
internal data class CookingSide(val name: String, val people: Int, val pieces: Long?)
internal data class SidePlan(val items: List<CookingSide>, val incomplete: Boolean, val issue:String="Side details unavailable. Refresh orders.")

private val pieceSize = Regex("""(\d+)\s*(?:pcs?\.?|pieces?|rotis?|chapattis?|chapatis?|parathas?|puris?|pooris?)?""", RegexOption.IGNORE_CASE)
private val breads = setOf("roti","chapati","chapatti","paratha","puri","poori")

internal fun cookingSides(batches: List<CookingBatch>, active: Int, menuNotes: String): SidePlan {
    if (batches.any { it.meals <= 0 } || batches.sumOf { it.meals } != active)
        return SidePlan(emptyList(), true)
    val totals = linkedMapOf<String, CookingSide>()
    var incomplete = false
    var undecided=0
    fun notes(text: String) = text.split(';','\n').filter { ':' in it }
        .groupBy({ it.substringBefore(':').trim().lowercase() }, { it.substringAfter(':').trim() })
    val defaults = notes(menuNotes)
    for ((meals, dishes, base) in batches) {
        val knownBase=base?.trim()?.takeIf { it.lowercase() in breads || it.equals("rice",true) }
        val confirmed=dishes.orEmpty().filter { includedItems(it).isNotBlank() }
        if(confirmed.isEmpty()) incomplete=true
        val entries=confirmed+listOfNotNull(knownBase)
        val local = notes(entries.joinToString("\n") { it.substringAfter(" · Portions: ", "") })
        val seen = mutableSetOf<String>()
        var missingBase=false
        for (raw in entries.flatMap { includedItems(it).split(',') }) {
            if(raw.isBlank()) continue
            val suffix = Regex("""\s*\((\d+\s*(?:pcs?\.?|pieces?)?)\)\s*$""",RegexOption.IGNORE_CASE).find(raw)
            val clean = raw.substringBeforeLast(suffix?.value ?: "\u0000").trim()
            val options = clean.split('/').map { it.trim() }
            val name = if (options.size > 1 && options.all { it.lowercase() in breads || it.equals("rice", true) })
                options.firstOrNull { it.equals(base?.trim(), true) } else clean
            if (name.isNullOrBlank()) { missingBase=true; continue }
            val key = name.lowercase()
            if(knownBase!=null && (key in breads || key=="rice") && !key.equals(knownBase,true)) continue
            if (!seen.add(key)) continue
            val size = local[key]?.distinct()?.singleOrNull() ?: suffix?.groupValues?.get(1) ?: defaults[key]?.distinct()?.singleOrNull()
            val multiplier = size?.let { pieceSize.matchEntire(it)?.groupValues?.get(1)?.toIntOrNull() }
                ?.takeIf { it > 0 && (key in breads || size.any(Char::isLetter)) }
            val old = totals[key]
            val pieces = if (multiplier == null || (old != null && old.pieces == null)) null
                else (old?.pieces ?: 0L) + meals.toLong() * multiplier
            totals[key] = CookingSide(old?.name ?: name, (old?.people ?: 0) + meals, pieces)
        }
        if(missingBase && seen.none { it in breads || it=="rice" }) undecided+=meals
    }
    return SidePlan(totals.values.toList(), incomplete || undecided>0,
        if(incomplete) "Missing side details. Only confirmed portions are shown."
        else "Base not selected for $undecided. Confirm rice or bread before cooking.")
}
