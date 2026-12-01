package com.zomeal.app

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Date

class PlanDisplayTest {
    @Test fun expiredActivePlan() {
        assertEquals("Plan ended", PlanDisplay.status("ACTIVE", "2026-10-01", "2026-10-30", "2026-11-28"))
        assertEquals(0, PlanDisplay.remaining("2026-10-01", "2026-10-30", "2026-11-28"))
    }
    @Test fun finalDayIsIncluded() {
        assertEquals(1, PlanDisplay.remaining("2026-11-01", "2026-11-28", "2026-11-28"))
        assertEquals("Active", PlanDisplay.status("ACTIVE", "2026-11-01", "2026-11-28", "2026-11-28"))
    }
    @Test fun futurePlanDoesNotCountWaitingDays() {
        assertEquals(7, PlanDisplay.remaining("2026-12-01", "2026-12-07", "2026-11-28"))
        assertEquals("Starts soon", PlanDisplay.status("ACTIVE", "2026-12-01", "2026-12-07", "2026-11-28"))
    }
    @Test fun cancellationIsNotOverwritten() {
        assertEquals("Cancelled", PlanDisplay.status("CANCELLED", "2026-10-01", "2026-10-30", "2026-11-28"))
    }
    @Test fun invalidDatesAreNotSilentlyNormalised() {
        assertEquals(0, PlanDisplay.remaining("2026-02-01", "2026-02-30", "2026-02-01"))
        assertEquals("Check plan dates", PlanDisplay.status("ACTIVE", "2026-02-01", "2026-02-30", "2026-02-01"))
    }
    @Test fun reversedDates() {
        assertEquals(0, PlanDisplay.remaining("2026-12-07", "2026-12-01", "2026-11-28"))
    }
    @Test fun missingStatus() { assertEquals("Status unavailable", PlanDisplay.status(null, null, null)) }
    @Test fun indiaCalendarDay() { assertEquals("1970-01-02", PlanDisplay.today(Date(19 * 60 * 60 * 1000L))) }
}
