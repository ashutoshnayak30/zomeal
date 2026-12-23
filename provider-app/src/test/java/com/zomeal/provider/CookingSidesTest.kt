package com.zomeal.provider

import org.junit.Assert.*
import org.junit.Test

class CookingSidesTest {
    @Test fun missingSidesKeepOnlyExplicitBase() {
        val result=cookingSides(listOf(CookingBatch(3,null,"Roti"),CookingBatch(2,emptyList())),5,"Roti: 4")
        assertTrue(result.incomplete)
        assertEquals(12L,result.items.single().pieces)
    }
    @Test fun selectedRiceDoesNotCountBread() {
        val result=cookingSides(listOf(CookingBatch(1,listOf("Rice, Roti, Dal"),"Rice")),1,"Roti: 4")
        assertEquals(listOf("Rice","Dal"),result.items.map{it.name})
    }
    @Test fun emptySeparatorsDoNotInvalidateCounts() {
        val sides=cookingSides(listOf(CookingBatch(1,listOf("Roti, Dal, ", ""))),1,"Roti: 4")
        assertFalse(sides.incomplete)
        assertEquals(4L,sides.items.first().pieces)
    }
    @Test fun explicitBaseAndLegacyChoiceAreNotDoubleCounted() {
        val sides=cookingSides(listOf(CookingBatch(1,listOf("Rice/Roti","Roti"))),1,"Roti: 4")
        assertFalse(sides.incomplete)
        assertEquals(4L,sides.items.single().pieces)
    }
    @Test fun commonSides() {
        val dishes = listOf("Rice, Alu baigan bharta, Dal", "dal")
        val result = cookingSides(listOf(CookingBatch(70,dishes), CookingBatch(30,dishes)),100,"")
        assertEquals(listOf(100,100,100), result.items.map { it.people })
        assertFalse(result.incomplete)
    }
    @Test fun legacyRotiNames() {
        val rows=listOf(CookingBatch(60,listOf("Roti(4 pcs) · Portions: Roti: 4")),CookingBatch(40,listOf("Roti · Portions: Roti: 4")))
        assertEquals(400L,cookingSides(rows,100,"").items.single().pieces)
    }
    @Test fun rotis() {
        val dinner = listOf("Roti, Dal · Portions: Roti: 4 pieces; Dal: 1 bowl")
        val result = cookingSides(listOf(CookingBatch(60,dinner),CookingBatch(40,dinner)),100,"")
        assertEquals(400L,result.items.first().pieces)
        assertNull(result.items.last().pieces)
    }
    @Test fun selectedBaseOnly() {
        val sides = listOf("Rice / Roti, Dal")
        val result = cookingSides(listOf(CookingBatch(60,sides,"Rice"),CookingBatch(40,sides,"Roti")),100,"Roti: 4")
        assertEquals(160L,result.items.last().pieces)
        assertEquals(60,result.items.first().people)
        assertTrue(cookingSides(listOf(CookingBatch(1,sides)),1,"").incomplete)
        assertTrue(cookingSides(emptyList(),1,"").incomplete)
    }
}
