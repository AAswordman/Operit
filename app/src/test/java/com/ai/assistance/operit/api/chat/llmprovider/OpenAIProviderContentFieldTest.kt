package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.api.chat.enhance.ToolExecutionManager
import com.ai.assistance.operit.core.chat.hooks.PromptTurn
import com.ai.assistance.operit.core.chat.hooks.PromptTurnKind
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.util.ChatMarkupRegex
import com.ai.assistance.operit.util.ChatUtils
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.mockito.Mockito
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever

class OpenAIProviderContentFieldTest {

    @Test
    fun `chat completions content field removes responses protocol markup`() {
        val provider = openAiProvider()
        val context = mock<Context>()
        val content =
            "<meta provider=\"openai:responses_reasoning\">reasoning</meta>" +
                "<meta provider=\"openai:responses_output_item\">web-search</meta>" +
                "<search provider=\"deepseek\"><query>q</query></search>" +
                "answer"

        assertEquals("answer", provider.buildContentField(context, content, role = "assistant"))
    }

    @Test
    fun `responses content field preserves protocol markup for adapter conversion`() {
        val provider = responsesProvider()
        val context = mock<Context>()
        val content =
            "<meta provider=\"openai:responses_output_item\">web-search</meta>" +
                "<search provider=\"deepseek\"><query>q</query></search>" +
                "answer"

        assertEquals(content, provider.buildContentField(context, content, role = "assistant"))
    }

    private var previousSystemLogEnabled = true

    @Before
    fun disableSystemLog() {
        previousSystemLogEnabled = AppLogger.enableSystemLog
        AppLogger.enableSystemLog = false
    }

    @After
    fun restoreSystemLog() {
        AppLogger.enableSystemLog = previousSystemLogEnabled
    }

    @Test
    fun `split literal tags in reasoning cannot expose text or invoke a quoted tool`() = runBlocking {
        val payload = """
            data: {"choices":[{"delta":{"reasoning_content":"log <"}}]}
            data: {"choices":[{"delta":{"reasoning_content":"/thi"}}]}
            data: {"choices":[{"delta":{"reasoning_content":"nk>\n<tool_A name=\"quoted\"></tool_A>\nprivate <thi"}}]}
            data: {"choices":[{"delta":{"reasoning":"nk> &lt; </thinking>","content":"answer\n"}}]}
            data: {"choices":[{"delta":{"reasoning_content":"late","content":"<tool_B name=\"real\"></tool_B>"}}]}
            data: [DONE]
        """.trimIndent()
        val result = receive(openAiProvider(responseClient(payload)), stream = true)
        val body = "answer\n<tool_B name=\"real\"></tool_B>"
        val thought = "log </think>\n<tool_A name=\"quoted\"></tool_A>\nprivate <think> &lt; </thinking>"

        assertEquals(body, ChatUtils.removeThinkingContent(result))
        assertEquals(body to thought, ChatUtils.extractThinkingContent(result))
        assertEquals(1, ChatMarkupRegex.toolCallPattern.findAll(result).count())
        assertEquals("real", ToolExecutionManager.extractToolInvocations(result).single().tool.name)
    }

    @Test
    fun `responses reasoning stays separate when the body starts before item done`() = runBlocking {
        val payload = """
            data: {"type":"response.reasoning_text.delta","delta":"quote </"}
            data: {"type":"response.reasoning_text.delta","delta":"think> private <think>"}
            data: {"type":"response.output_text.delta","delta":"first"}
            data: {"type":"response.output_text.delta","delta":" and last"}
            data: {"type":"response.completed","response":{}}
        """.trimIndent()
        val result = receive(responsesProvider(responseClient(payload)), stream = true)

        assertEquals("first and last" to "quote </think> private <think>", ChatUtils.extractThinkingContent(result))
    }

    @Test
    fun `non-streaming DeepSeek responses emit the answer once and keep commentary in metadata`() = runBlocking {
        val payload = """
            {"output":[
              {"type":"reasoning","id":"rs_1","content":[
                {"type":"reasoning_text","text":"literal </think> private <think>"}]},
              {"type":"message","phase":"commentary","content":[
                {"type":"output_text","text":"private\n<tool_A name=\"quoted\"></tool_A>"}]},
              {"type":"message","phase":"final_answer","content":[
                {"type":"output_text","text":"first"},{"type":"output_text","text":" and last"}]}
            ]}
        """.trimIndent()
        val provider = DeepseekProvider.create(
            config = ModelConfigData(
                id = "test", name = "test", modelName = "deepseek-flash",
                apiEndpoint = "https://example.test/v1/responses",
            ),
            client = responseClient(payload),
            customHeaders = emptyMap(),
            apiKeyProvider = SingleApiKeyProvider("test-key"),
            supportsVision = false,
            supportsAudio = false,
            supportsVideo = false,
            enableToolCall = false,
        )
        val result = receive(provider, stream = false)

        assertEquals(1, ChatMarkupRegex.extractOpenAiResponsesReasoningPayloads(result).size)
        assertEquals(1, ChatMarkupRegex.extractOpenAiResponsesOutputItemPayloads(result).size)
        assertEquals(0, ToolExecutionManager.extractToolInvocations(result).size)
        assertEquals(
            "first and last" to "literal </think> private <think>",
            ChatUtils.extractThinkingContent(ChatUtils.stripOpenAiResponsesProtocolMeta(result)),
        )
    }

    private fun responseClient(payload: String): OkHttpClient =
        OkHttpClient.Builder().addInterceptor { chain ->
            Response.Builder()
                .request(chain.request())
                .protocol(Protocol.HTTP_1_1)
                .code(200)
                .message("OK")
                .body(payload.toResponseBody())
                .build()
        }.build()

    private suspend fun receive(provider: AIService, stream: Boolean): String {
        val context = mock<Context>()
        whenever(context.applicationContext).thenReturn(context)
        whenever(context.getString(any<Int>())).thenReturn("status")
        whenever(context.getString(any<Int>(), any())).thenReturn("status")
        val output = StringBuilder()
        Mockito.mockStatic(AppLogger::class.java).use {
            provider.sendMessage(
                context = context,
                chatHistory = listOf(PromptTurn(PromptTurnKind.USER, "Hi")),
                stream = stream,
                enableRetry = false,
            ).collect { output.append(it) }
        }
        return output.toString()
    }

    private fun openAiProvider(client: OkHttpClient = OkHttpClient()): OpenAIProvider =
        OpenAIProvider(
            apiEndpoint = "https://example.test/v1/chat/completions",
            apiKeyProvider = SingleApiKeyProvider("test-key"),
            modelName = "test-model",
            client = client,
        )

    private fun responsesProvider(client: OkHttpClient = OkHttpClient()): OpenAIProvider =
        object : OpenAIProvider(
            apiEndpoint = "https://example.test/v1/responses",
            apiKeyProvider = SingleApiKeyProvider("test-key"),
            modelName = "test-model",
            client = client,
        ) {
            override val useResponsesApi: Boolean = true
        }
}
