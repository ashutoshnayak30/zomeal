package com.zomeal.provider

import org.junit.Assert.*
import org.junit.Test

class DeliverySplitTest {
    private val meals=List(100) { RouteStop("$it","751030",if(it<40) "Jagamara" else "Khandagiri","Near ITER","") }
    private val manual=meals.filter { it.matches("751030","jaga") }.associate { it.id to "A" }
    @Test fun samePincodeDifferentLandmarks() {
        val rows=listOf(meals[0].copy(area="ITER"),meals[1].copy(area="Jagamara"))
        assertEquals(listOf(rows[0]),filterRouteStops(rows,"751030","iter"))
        assertEquals(listOf(rows[1]),filterRouteStops(rows,"751030","Jagamara"))
        assertEquals(rows,filterRouteStops(rows,"751030",""))
    }
    @Test fun twoRiders() {
        val p=splitRoutes(meals,listOf("A","B"),manual)
        assertEquals(40,p.values.count { it=="A" })
        assertEquals(60,p.values.count { it=="B" })
    }
    @Test fun threeRiders() {
        val p=splitRoutes(meals,listOf("A","B","C"),manual)
        assertEquals(30,p.values.count { it=="B" })
        assertEquals(30,p.values.count { it=="C" })
    }
    @Test fun existingAndFilters() {
        assertTrue(meals.first().matches("751030","iter"))
        assertFalse(meals.first().matches("751001","iter"))
        val m=listOf(meals.first().copy(rider="A"))
        assertEquals("A",splitRoutes(m,listOf("B"),emptyMap())["0"])
        assertEquals("B",splitRoutes(m,listOf("B"),mapOf("0" to "B"))["0"])
    }
}
