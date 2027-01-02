package com.ai.assistance.operit.data.preferences

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.mutablePreferencesOf
import androidx.datastore.preferences.core.stringPreferencesKey
import com.ai.assistance.operit.api.chat.llmprovider.ThinkingConfigurationApplier
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.data.model.ModelConfigSummary
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.mockito.Mockito
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class ModelConfigSummariesFlowTest {

    @Test
    fun `active config summaries subscription receives created and updated models`() = runBlocking {
        val preferences = MutableStateFlow<Preferences>(mutablePreferencesOf())
        val dataStore = TestPreferencesDataStore(preferences)
        val json = Json { ignoreUnknownKeys = true; isLenient = true }
        val firstConfigId = "first-config"
        val thinkingConfigurations = """[{"id":"think-1","label":"Low"}]"""
        val firstConfig =
            ModelConfigData(
                id = firstConfigId,
                name = "first",
                modelName = "model-a",
                apiProviderType = ApiProviderType.OPENAI_GENERIC,
                thinkingConfigurations = thinkingConfigurations,
                thinkingOptionId = "think-1",
            )
        dataStore.updateData { current ->
            current.toMutablePreferences().apply {
                set(stringPreferencesKey("config_$firstConfigId"), json.encodeToString(firstConfig))
                set(ModelConfigManager.CONFIG_LIST_KEY, json.encodeToString(listOf(firstConfigId)))
            }
        }

        val context = Mockito.mock(Context::class.java)
        val manager = ModelConfigManager(context, dataStore)
        val emissions = Channel<List<ModelConfigSummary>>(Channel.UNLIMITED)
        val collector = launch {
            manager.configSummariesFlow.take(3).collect { emissions.send(it) }
        }

        val initialSummaries = emissions.receive()
        assertEquals(listOf(firstConfigId), initialSummaries.map { it.id })
        assertEquals("model-a", initialSummaries.single().modelName)
        assertEquals(thinkingConfigurations, initialSummaries.single().thinkingConfigurations)
        assertEquals("think-1", initialSummaries.single().thinkingOptionId)

        val secondConfigId = manager.createConfig("second")
        val afterCreateSummaries = emissions.receive()
        assertEquals(listOf(firstConfigId, secondConfigId), afterCreateSummaries.map { it.id })

        manager.updateConfigBase(firstConfigId, "renamed")
        val afterUpdateSummaries = emissions.receive()
        assertEquals("renamed", afterUpdateSummaries.first().name)
        assertEquals("second", afterUpdateSummaries.last().name)
        assertEquals(thinkingConfigurations, afterUpdateSummaries.first().thinkingConfigurations)
        assertEquals("think-1", afterUpdateSummaries.first().thinkingOptionId)
        collector.join()
    }

    private val userLevelsRules =
        """
        [
          {
            "id": "user-reasoning-effort",
            "control": "levels",
            "parameterLabel": "reasoning_effort",
            "required": true,
            "options": [
              {"id": "low", "label": "low", "path": "reasoning_effort", "value": "low"},
              {"id": "high", "label": "high", "path": "reasoning_effort", "value": "high"},
              {"id": "max", "label": "max", "path": "reasoning_effort", "value": "max"}
            ]
          }
        ]
        """.trimIndent()

    private fun testManager() = ModelConfigManager(
        Mockito.mock(Context::class.java),
        TestPreferencesDataStore(MutableStateFlow(mutablePreferencesOf()))
    )

    // A required rule applies its option even though the connection test sends with thinking off.
    private fun connectionTestRequest(rules: String, optionId: String): JSONObject {
        val requestJson = JSONObject()
        ThinkingConfigurationApplier.apply(
            requestJson = requestJson,
            providerTypeId = ApiProviderType.MINIMAX.name,
            modelName = "MiniMax-M3.1-Flash",
            apiEndpoint = "https://api.minimaxi.com/v1/chat/completions",
            thinkingConfigurations = rules,
            enableThinking = false,
            optionId = optionId,
        )
        return requestJson
    }

    @Test
    fun `saving required levels aligns the stored option before connection tests`() = runBlocking {
        val manager = testManager()
        val config = ModelConfigData(
            id = "minimax", name = "MiniMax",
            apiProviderType = ApiProviderType.MINIMAX, modelName = "MiniMax-M3.1-Flash"
        )
        manager.saveModelConfig(config)
        assertThrows(IllegalArgumentException::class.java) { connectionTestRequest(userLevelsRules, "") }

        manager.updateThinkingConfigurations(config.id, userLevelsRules)
        val saved = requireNotNull(manager.getModelConfig(config.id))
        assertEquals("low", saved.thinkingOptionId)
        val request = connectionTestRequest(saved.thinkingConfigurations, saved.thinkingOptionId)
        assertEquals("low", request.getString("reasoning_effort"))

        manager.updateThinkingOptionId(config.id, "high")
        assertEquals("high", manager.updateThinkingConfigurations(config.id, userLevelsRules).thinkingOptionId)
        assertEquals("high", manager.updateThinkingConfigurations(config.id, "[]").thinkingOptionId)
    }

    @Test
    fun `model and endpoint edits align with the first matching rule for the tested model`() = runBlocking {
        val manager = testManager()
        val rules = """[
            {"match":{"endpointSuffix":["/responses"]},"control":"levels","options":[{"id":"fast"}]},
            {"match":{"modelSuffix":["-pro"]},"control":"levels","options":[{"id":"full"}]}
        ]"""
        manager.saveModelConfig(
            ModelConfigData(id = "custom", name = "Custom", thinkingConfigurations = rules, thinkingOptionId = "old")
        )
        val changed = manager.updateModelConfig("custom", "", "/chat", "model-pro,other", ApiProviderType.DEEPSEEK)
        assertEquals("full", changed.thinkingOptionId)
        val responses = manager.updateModelConfig("custom", "", "/responses", changed.modelName)
        assertEquals("fast", responses.thinkingOptionId)
        val switched = manager.updateModelConfig("custom", "", "/chat", "o3", ApiProviderType.OPENAI)
        assertEquals("low", switched.thinkingOptionId)
    }

    private class TestPreferencesDataStore(
        private val preferences: MutableStateFlow<Preferences>
    ) : DataStore<Preferences> {
        override val data = preferences.asStateFlow()

        override suspend fun updateData(
            transform: suspend (Preferences) -> Preferences
        ): Preferences {
            val updated = transform(preferences.value)
            preferences.value = updated
            return updated
        }
    }
}
