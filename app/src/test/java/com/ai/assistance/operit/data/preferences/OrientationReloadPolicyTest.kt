package com.ai.assistance.operit.data.preferences

import org.junit.Assert.assertEquals
import org.junit.Test

class OrientationReloadPolicyTest {
    @Test
    fun defaultsToNeverWhenNotConfiguredOrInvalid() {
        assertEquals(OrientationReloadPolicy.NEVER, OrientationReloadPolicy.fromValue(null))
        assertEquals(OrientationReloadPolicy.NEVER, OrientationReloadPolicy.fromValue("unknown"))
    }

    @Test
    fun restoresEachSavedMode() {
        OrientationReloadPolicy.entries.forEach { policy ->
            assertEquals(policy, OrientationReloadPolicy.fromValue(policy.name))
        }
    }
}
