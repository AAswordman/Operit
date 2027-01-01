package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.core.chat.hooks.PromptTurn
import com.ai.assistance.operit.core.chat.hooks.PromptTurnKind
import com.ai.assistance.operit.data.collects.ApiProviderConfigs
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.data.preferences.ModelConfigManager
import com.ai.assistance.operit.util.AppLogger
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever

class XinduProviderTest {
    private val context = mock<Context>()
    private val configManager = mock<ModelConfigManager>()
    private val server = MockWebServer()
    private val previousSystemLog = AppLogger.enableSystemLog
    private val previousFileLog = AppLogger.enableFileLogging

    @Before
    fun setUp() {
        AppLogger.enableSystemLog = false
        AppLogger.enableFileLogging = false
        whenever(context.applicationContext).thenReturn(context)
        whenever(context.getString(any<Int>())).thenReturn("fixture")
        whenever(context.getString(any<Int>(), any())).thenReturn("fixture")
        server.start()
    }

    @After
    fun tearDown() {
        server.shutdown()
        AppLogger.enableSystemLog = previousSystemLog
        AppLogger.enableFileLogging = previousFileLog
    }

    private fun service(model: String, key: String = "fixture") = AIServiceFactory.buildBuiltInService(
        ModelConfigData(
            id = "test",
            name = "test",
            apiEndpoint = server.url("/team/v1").toString(),
            apiKey = key,
            apiProviderType = ApiProviderType.XINDU,
            modelName = model
        ),
        configManager,
        context
    )

    @Test
    fun `preset has its own entry and credentials`() {
        val preset = ApiProviderConfigs.get(ApiProviderType.XINDU)
        assertEquals("https://xindu.xyz/v1", preset.defaultApiEndpoint)
        assertEquals("https://xindu.xyz", preset.apiKeyUrl)
        assertEquals("gpt-6.3-astra", preset.defaultModelName)
        assertTrue(ApiProviderConfigs.requiresApiKey(preset.providerType, preset.defaultApiEndpoint))
        assertSame(OkHttpClient().hostnameVerifier, SharedHttpClient.platform.hostnameVerifier)
        assertEquals(ApiProviderType.DEEPSEEK, ModelConfigData("id", "name").apiProviderType)
    }

    @Test
    fun `catalog requires a nonblank key and keeps the deployment prefix`() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"data":[{"id":"example"}]}"""))
        assertTrue(service("gpt-6.3-astra", " ").getModelsList(context).isFailure)
        assertEquals(0, server.requestCount)
        val models = service("gpt-6.3-astra").getModelsList(context).getOrThrow()
        assertEquals(listOf("example"), models.map { it.id })
        val request = server.takeRequest()
        assertEquals("/team/v1/models", request.path)
        assertEquals("Bearer fixture", request.getHeader("Authorization"))
    }

    @Test
    fun `the selected model determines the actual URL payload and parser`() = runBlocking {
        for (model in listOf("gpt-6.3-astra", "claude-opus-5-6", "gemini-4-argon")) {
            val responses = model == "gpt-6.3-astra"
            val reply = if (responses) {
                """{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"OK"}]}]}"""
            } else {
                """{"choices":[{"index":0,"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}]}"""
            }
            server.enqueue(MockResponse().setHeader("Content-Type", "application/json").setBody(reply))
            val output = StringBuilder()
            val client = service(model)
            client.sendMessage(
                context = context,
                chatHistory = listOf(PromptTurn(PromptTurnKind.USER, "Hi")),
                stream = false,
                enableRetry = false,
                recordTokenUsage = false
            ).collect { output.append(it) }
            assertEquals("OK", output.toString().trim())
            val request = server.takeRequest()
            assertEquals("Bearer fixture", request.getHeader("Authorization"))
            assertEquals(if (responses) "/team/v1/responses" else "/team/v1/chat/completions", request.path)
            val body = JSONObject(request.body.readUtf8())
            assertEquals(model, body.getString("model"))
            assertEquals(responses, body.has("input"))
            assertEquals(!responses, body.has("messages"))
            client.release()
        }
    }

    @Test
    fun `gpt on an ordinary chat source keeps its chosen protocol`() {
        val protocol = EndpointCompleter.protocolForModel(ApiProviderType.OPENAI_GENERIC, "gpt-6.3-astra")
        assertEquals(ApiProviderType.OPENAI_GENERIC, protocol)
        assertFalse(EndpointCompleter.completeEndpoint("https://example.test/v1", protocol).endsWith("responses"))
    }
}
