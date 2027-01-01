package com.ai.assistance.operit.api.chat.llmprovider

import com.ai.assistance.operit.data.model.ApiKeyInfo
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.data.model.clearPreviousProviderCredentials
import com.ai.assistance.operit.data.model.hasProviderCredentials
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class ProviderSwitchTest {
    private val original = ModelConfigData(
        id = "fixture",
        name = "Test",
        apiProviderType = ApiProviderType.OPENROUTER,
        apiKey = "old",
        useMultipleApiKeys = true,
        apiKeyPool = listOf(ApiKeyInfo("one", "a"), ApiKeyInfo("two", "b")),
        currentKeyIndex = 1,
        customHeaders = """{"X-Api-Key":"custom"}"""
    )

    @Test
    fun `saving the same provider preserves all credentials`() {
        assertSame(original, original.clearPreviousProviderCredentials("OPENROUTER"))
    }

    @Test
    fun `a provider change removes all previous credential sources`() {
        assertTrue(original.hasProviderCredentials(""))
        val next = original.clearPreviousProviderCredentials("XINDU")
        assertFalse(next.hasProviderCredentials(next.apiKey))
        assertFalse(next.useMultipleApiKeys)
        assertEquals(0, next.currentKeyIndex)
        assertTrue(next.hasProviderCredentials("typed-but-unsaved"))
        assertTrue(next.copy(customHeaders = original.customHeaders).hasProviderCredentials(""))
        assertTrue(next.copy(apiKeyPool = original.apiKeyPool).hasProviderCredentials(""))
    }
}
