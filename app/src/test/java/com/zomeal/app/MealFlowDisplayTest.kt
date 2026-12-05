package com.zomeal.app

import org.junit.Assert.*
import org.junit.Test

class MealFlowDisplayTest {
    @Test fun dinnerCancellationRemainsOpenThroughFivePmHour() {
        for(hour in listOf(15,16,17)) assertTrue(MealFlowDisplay.beforeCutoff("Dinner", "2026-12-01", "2026-12-01", hour))
        assertFalse(MealFlowDisplay.beforeCutoff("Dinner", "2026-12-01", "2026-12-01", 18))
        assertFalse(MealFlowDisplay.beforeCutoff("Dinner", "2026-12-01", "2026-12-01", 19))
    }
    @Test fun lunchAndDateBoundariesStayProtected() {
        assertTrue(MealFlowDisplay.beforeCutoff("Lunch", "2026-12-01", "2026-12-01", 7))
        assertFalse(MealFlowDisplay.beforeCutoff("Lunch", "2026-12-01", "2026-12-01", 8))
        assertTrue(MealFlowDisplay.beforeCutoff("Dinner", "2027-01-01", "2026-12-31", 23))
        assertFalse(MealFlowDisplay.beforeCutoff("Dinner", "2026-11-30", "2026-12-01", 7))
    }
    @Test fun selectsLunchBeforeDinnerRegardlessOfInputOrder() {
        val dinner = NextMealDisplay("2026-11-28", "DINNER", "Dinner", "SCHEDULED")
        val lunch = dinner.copy(slot = "LUNCH", name = "Lunch")
        assertEquals(lunch, MealFlowDisplay.next(listOf(dinner, lunch), "2026-11-28"))
    }
    @Test fun excludesPastDeliveredAndPausedMeals() {
        val meal = NextMealDisplay("2026-11-28", "LUNCH", "Meal", "SCHEDULED")
        val tomorrow = meal.copy(date = "2026-11-29")
        assertEquals(tomorrow, MealFlowDisplay.next(listOf(meal.copy(date="2026-11-27"), meal.copy(status="DELIVERED"), meal.copy(status="PAUSED"), tomorrow), "2026-11-28"))
    }
    @Test fun noScheduleIsNotInvented() { assertNull(MealFlowDisplay.next(emptyList(), "2026-11-28")) }
    @Test fun zeroAndMissingResultsAreNotSuccess() {
        assertNotNull(MealFlowDisplay.pauseError(0))
        assertNotNull(MealFlowDisplay.pauseError(null))
        assertNull(MealFlowDisplay.pauseError(2))
    }
}
