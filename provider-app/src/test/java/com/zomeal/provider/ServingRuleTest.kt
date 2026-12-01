package com.zomeal.provider

import org.junit.Assert.*
import org.junit.Test
import java.math.BigDecimal

class ServingRuleTest {
 private fun rule(q:String="1",people:Int=7,price:String="35",unit:String="kg",basis:String="kg")=ServingRule("Rice",q,unit,people,price,basis)
 @Test fun ricePerPerson(){assertEquals(0,BigDecimal("5").compareTo(servingRuleCost(rule())!!))}
 @Test fun riceFor120(){assertEquals(0,BigDecimal("600").compareTo(servingRuleCost(rule())!!*BigDecimal(120)))}
 @Test fun fullBatchPrice(){assertEquals(0,BigDecimal("5").compareTo(servingRuleCost(rule(q="2",people=14,price="70",basis="batch"))!!))}
 @Test fun unknownIsNotZero(){assertNull(servingRuleCost(rule(price="")))}
 @Test fun explicitZero(){assertEquals(0,servingRuleCost(rule(price="0"))!!.signum())}
 @Test(expected=IllegalArgumentException::class) fun zeroPeople(){servingRuleCost(rule(people=0))}
 @Test(expected=IllegalArgumentException::class) fun negativeQuantity(){servingRuleCost(rule(q="-1"))}
 @Test(expected=IllegalArgumentException::class) fun densityNotGuessed(){servingRuleCost(rule(unit="kg",basis="litre"))}
 @Test fun eggCost(){assertEquals(0,BigDecimal("10").compareTo(servingRuleCost(rule(q="16",people=8,price="5",unit="piece",basis="piece"))!!))}
}
