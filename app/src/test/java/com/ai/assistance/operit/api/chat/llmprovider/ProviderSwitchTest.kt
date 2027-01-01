package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.ai.assistance.operit.data.model.ApiKeyInfo
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.data.model.clearPreviousProviderCredentials
import com.ai.assistance.operit.data.model.hasProviderCredentials
import com.ai.assistance.operit.data.preferences.ModelConfigManager
import com.ai.assistance.operit.ui.features.settings.ModelConfigSaveCoordinator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.mockito.kotlin.mock

class ProviderSwitchTest {
    @get:Rule val folder = TemporaryFolder()
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val manager by lazy {
        val store = PreferenceDataStoreFactory.create(scope = scope) {
            folder.root.resolve("models.preferences_pb")
        }
        ModelConfigManager(mock<Context>(), store)
    }

    @After
    fun close() = scope.cancel()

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

    @Test
    fun `flushing an old editor cannot restore the previous pool and headers`() = runBlocking {
        manager.saveModelConfig(original)
        val saves = ModelConfigSaveCoordinator()
        saves.register("api-key-pool:${original.id}") {
            manager.updateApiKeyPoolSettings(original.id, original.apiProviderTypeId, true, original.apiKeyPool)
        }
        saves.register("headers:${original.id}") {
            manager.updateCustomHeaders(original.id, original.apiProviderTypeId, original.customHeaders)
        }

        val switched = original.clearPreviousProviderCredentials("XINDU").copy(
            apiProviderType = ApiProviderType.XINDU,
            apiProviderTypeId = "XINDU",
            apiKey = "new"
        )
        manager.saveModelConfig(switched)
        saves.flushAll()
        manager.updateConfigKeyIndex(original.id, original.apiProviderTypeId, 3)
        manager.updateSingleApiKey(original.id, original.apiProviderTypeId, "old")
        assertEquals(switched, manager.getModelConfig(original.id))
    }

    @Test
    fun `switching through either provider overload keeps only the supplied key`() = runBlocking {
        manager.saveModelConfig(original)
        val next = manager.updateModelConfig(original.id, "new", "endpoint", "model", ApiProviderType.ZHIPU)
        assertEquals("new", next.apiKey)
        assertFalse(next.useMultipleApiKeys)
        assertTrue(next.apiKeyPool.isEmpty())
        assertEquals("{}", next.customHeaders)
        assertEquals(0, next.currentKeyIndex)

        val plugin = original.copy(apiProviderType = ApiProviderType.OTHER, apiProviderTypeId = "plugin-a")
        manager.saveModelConfig(plugin)
        val changed = manager.updateModelConfig(
            original.id, "second", "endpoint", "model", ApiProviderType.OTHER, "plugin-b", 0, 2
        )
        assertEquals("second", changed.apiKey)
        assertTrue(changed.apiKeyPool.isEmpty())
        assertEquals("{}", changed.customHeaders)
    }

    @Test
    fun `a running pool cannot borrow the next provider's single key`() = runBlocking {
        manager.saveModelConfig(original)
        val keys = MultiApiKeyProvider(original.id, original.apiProviderTypeId, manager)
        val next = original.clearPreviousProviderCredentials("XINDU").copy(
            apiProviderType = ApiProviderType.XINDU, apiProviderTypeId = "XINDU", apiKey = "new"
        )
        manager.saveModelConfig(next)
        assertTrue(runCatching { keys.getApiKey() }.exceptionOrNull() is IllegalStateException)
        assertTrue(runCatching { keys.getCandidateKeyCount() }.exceptionOrNull() is IllegalStateException)
    }

    @Test
    fun `same-provider saves still update the pool and headers`() = runBlocking {
        manager.saveModelConfig(original)
        val id = original.apiProviderTypeId
        val edited = listOf(ApiKeyInfo("replacement", "replacement"))
        manager.updateApiKeyPoolSettings(original.id, id, true, edited)
        manager.updateCustomHeaders(original.id, id, "{}")
        val configured = manager.updateModelConfig(original.id, "fresh", "endpoint", "model", ApiProviderType.OPENROUTER)
        assertEquals(edited, configured.apiKeyPool)
        assertTrue(configured.useMultipleApiKeys)
        assertEquals("{}", configured.customHeaders)
        assertEquals("fresh", configured.apiKey)
    }
}
