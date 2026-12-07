package com.zomeal.app

import org.junit.Assert.*
import org.junit.Test

class OrderHistoryModelTest {
    @Test fun dailyHistoryStartsWithTodayNotDistantFuture() {
        val rows=listOf(order("future","2027-01-05","SCHEDULED"),order("past","2026-12-04"),order("today","2026-12-05"))
        assertEquals(listOf("today","past"),OrderHistoryModel.daily(rows,"All","2026-12-05").map{it.id})
        assertEquals(listOf("future"),OrderHistoryModel.daily(rows,"Upcoming","2026-12-05").map{it.id})
        assertEquals(listOf("future"),OrderHistoryModel.daily(rows,"All","2026-12-05","2027-01-05").map{it.id})
    }
    @Test fun monthlyWeekRowsCoverEveryDateExactlyOnce() {
        val ranges=OrderHistoryModel.monthRanges("2026-11")
        assertEquals(5,ranges.size)
        assertEquals("2026-11-01" to "2026-11-07",ranges.first())
        assertEquals("2026-11-29" to "2026-11-30",ranges.last())
        assertEquals(30,ranges.sumOf{java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse(it.first),java.time.LocalDate.parse(it.second)).toInt()+1})
        assertEquals("2028-02-29",OrderHistoryModel.monthRanges("2028-02").last().second)
    }
    private fun order(id:String,date:String,status:String="DELIVERED",slot:String="LUNCH",guest:Int=0)=HistoryOrder(id,date,slot,status,"Meal",guest)
    @Test fun weekStartsMondayAcrossYearBoundary() {
        assertEquals("2026-12-28",OrderHistoryModel.week("2027-01-03"))
        assertEquals("2027-01-04",OrderHistoryModel.week("2027-01-04"))
    }
    @Test fun monthlyIncludesOnlySelectedMonth() {
        val rows=listOf(order("a","2026-11-30"),order("b","2026-12-01"),order("c","2027-01-01"))
        assertEquals(listOf("b"),OrderHistoryModel.period(rows,"Monthly","2026-12").map{it.id})
    }
    @Test fun weeklyIncludesSevenDaysOnly() {
        val rows=(0L..8L).map{order("$it",java.time.LocalDate.parse("2026-11-30").plusDays(it).toString())}
        assertEquals(7,OrderHistoryModel.period(rows,"Weekly","2026-11-30").size)
    }
    @Test fun guestPortionsAndDuplicateDatesDoNotInflateMealDays() {
        val rows=listOf(order("a","2026-12-01"),order("b","2026-12-01",guest=1),order("c","2026-12-01"),order("d","2026-12-02","PAUSED"))
        assertEquals(1,OrderHistoryModel.deliveredDays(rows,"LUNCH"))
        assertEquals(2,OrderHistoryModel.scheduledDays(rows,"LUNCH"))
        assertEquals(0,OrderHistoryModel.scheduledDays(rows,"DINNER"))
    }
    @Test fun upcomingExcludesPastAndTerminalStatuses() {
        assertTrue(OrderHistoryModel.upcoming(order("a","2026-12-05","READY"),"2026-12-05"))
        for(status in listOf("DELIVERED","PAUSED","CANCELLED","SKIPPED","UNKNOWN"))
            assertFalse(OrderHistoryModel.upcoming(order("a","2026-12-05",status),"2026-12-05"))
        assertFalse(OrderHistoryModel.upcoming(order("a","2026-12-04","SCHEDULED"),"2026-12-05"))
    }
    @Test fun dailyPreservesOlderSubscriptionsAndAllStatuses() {
        val rows=listOf(order("a","2025-12-01"),order("b","2026-12-01","PAUSED"))
        assertEquals(rows,OrderHistoryModel.period(rows,"Daily",""))
    }
}
