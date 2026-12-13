package com.ai.assistance.operit.util

import org.junit.Assert.assertEquals
import org.junit.Test

class StableNameOrderingTest {

    @Test
    fun `orders names case insensitively with an exact name tie breaker`() {
        val source = linkedMapOf(
            "zeta" to 1,
            "alpha" to 2,
            "Alpha" to 3,
            "Beta" to 4
        )

        assertEquals(
            listOf("Alpha", "alpha", "Beta", "zeta"),
            source.toStableNameOrderedMap().keys.toList()
        )
    }

    @Test
    fun `produces the same order for different insertion sequences`() {
        val first = linkedMapOf("zeta" to 1, "Beta" to 2, "alpha" to 3)
        val second = linkedMapOf("alpha" to 3, "zeta" to 1, "Beta" to 2)

        assertEquals(
            first.toStableNameOrderedMap().keys.toList(),
            second.toStableNameOrderedMap().keys.toList()
        )
    }
}
