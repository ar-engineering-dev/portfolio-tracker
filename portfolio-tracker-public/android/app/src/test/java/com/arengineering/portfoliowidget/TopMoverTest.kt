package com.arengineering.portfoliowidget

import org.junit.Assert.assertEquals
import org.junit.Test

class TopMoverTest {
    @Test fun picksHighestSessionPct() {
        val json = """{"quotes":{"AAA":{"price":110,"previousClose":100},
            "BBB":{"price":90,"previousClose":100}}}"""
        val (symbol, pct) = topMoverFromQuotes(json)!!
        assertEquals("AAA", symbol)
        assertEquals(10.0, pct, 1e-9)
    }
}
