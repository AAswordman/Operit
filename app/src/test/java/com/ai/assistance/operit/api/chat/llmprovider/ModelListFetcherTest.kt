package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.util.AppLogger
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONException
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever

class ModelListFetcherTest {
    private val previousSystemLog = AppLogger.enableSystemLog
    private val previousFileLog = AppLogger.enableFileLogging
    private val context = mock<Context>()
    private val server = MockWebServer()

    @Before
    fun setUp() {
        AppLogger.enableSystemLog = false
        AppLogger.enableFileLogging = false
        whenever(context.getString(any<Int>())).thenReturn("Catalog unavailable")
        server.start()
    }

    @After
    fun tearDown() {
        server.shutdown()
        AppLogger.enableSystemLog = previousSystemLog
        AppLogger.enableFileLogging = previousFileLog
    }

    private fun fetch(body: String, provider: ApiProviderType = ApiProviderType.OPENAI_GENERIC) = runBlocking {
        server.enqueue(MockResponse().setBody(body))
        val path = if (provider == ApiProviderType.GEMINI_GENERIC) "/team/v1beta" else "/team/v1/chat/completions"
        ModelListFetcher.getModelsList(context, "fixture", server.url(path).toString(), provider)
    }

    @Test
    fun `error envelope takes precedence over stale models even on HTTP 200`() {
        val result = fetch("""{"error":{"message":"private detail"},"data":[{"id":"stale"}]}""")
        assertTrue(result.exceptionOrNull() is JSONException)
        assertEquals("Catalog unavailable", result.exceptionOrNull()?.message)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun `an empty catalog and an explicit null error are successful`() {
        assertTrue(fetch("""{"error":null,"data":[]}""").getOrThrow().isEmpty())
    }

    @Test
    fun `keeps the deployment path and sorts an authenticated response`() {
        val rows = fetch("""{"data":[{"id":"b"},{"id":"a"}]}""").getOrThrow()
        assertEquals(listOf("a", "b"), rows.map { it.id })
        val request = server.takeRequest()
        assertEquals("/team/v1/models", request.path)
        assertEquals("Bearer fixture", request.getHeader("Authorization"))
    }

    @Test
    fun `Anthropic does not publish rows from an error response`() {
        val body = """{"error":{"message":"private detail"},"data":[{"id":"stale"}]}"""
        assertEquals("Catalog unavailable", fetch(body, ApiProviderType.ANTHROPIC_GENERIC).exceptionOrNull()?.message)
    }

    @Test
    fun `Gemini does not publish rows from an error response`() {
        val body = """{"error":{"message":"private detail"},"models":[{"name":"models/stale"}]}"""
        assertEquals("Catalog unavailable", fetch(body, ApiProviderType.GEMINI_GENERIC).exceptionOrNull()?.message)
    }

    @Test
    fun `Gemini discovery stays on the configured gateway and accepts a null error`() {
        val body = """{"error":null,"models":[{"name":"models/example","displayName":"Example"}]}"""
        val rows = fetch(body, ApiProviderType.GEMINI_GENERIC).getOrThrow()
        assertEquals(listOf("example"), rows.map { it.id })
        val url = server.takeRequest().requestUrl!!
        assertEquals("/team/v1beta/models", url.encodedPath)
        assertEquals("fixture", url.queryParameter("key"))
    }
}
