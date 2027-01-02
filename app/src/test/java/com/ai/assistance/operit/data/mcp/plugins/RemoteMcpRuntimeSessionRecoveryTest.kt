package com.ai.assistance.operit.data.mcp.plugins

import com.ai.assistance.operit.core.tools.mcp.McpRuntimeDescriptor
import com.ai.assistance.operit.util.AppLogger
import io.modelcontextprotocol.kotlin.sdk.types.McpJson
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Exercise the actual SDK exception wrapping and the outgoing session and auth headers. */
class RemoteMcpRuntimeSessionRecoveryTest {
    private val server = MockWebServer()
    private val initializations = AtomicInteger()
    private val requests = CopyOnWriteArrayList<Pair<String, RecordedRequest>>()
    private val listStatuses = ConcurrentLinkedQueue<Int>()
    private val callStatuses = ConcurrentLinkedQueue<Int>()
    private var issueSession = true
    private lateinit var session: RemoteMcpRuntimeSession
    private val systemLog = AppLogger.enableSystemLog
    private val fileLog = AppLogger.enableFileLogging

    @Before fun setUp() {
        AppLogger.enableSystemLog = false
        AppLogger.enableFileLogging = false
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (request.method != "POST") return MockResponse().setResponseCode(405)
                val message = McpJson.parseToJsonElement(request.body.readUtf8()).jsonObject
                val method = message["method"]!!.jsonPrimitive.content
                requests.add(method to request)
                val id = message["id"]
                val response = MockResponse().setHeader("Content-Type", "application/json")
                val result = when (method) {
                    "initialize" -> {
                        val generation = initializations.incrementAndGet()
                        if (issueSession) response.setHeader("Mcp-Session-Id", "session-$generation")
                        val version = message["params"]!!.jsonObject["protocolVersion"]
                        """{"protocolVersion":$version,"capabilities":{"tools":{}},"serverInfo":{"name":"test","version":"1"}}"""
                    }
                    "notifications/initialized" -> return MockResponse().setResponseCode(202)
                    "tools/list", "tools/call" -> {
                        val statuses = if (method == "tools/list") listStatuses else callStatuses
                        val status = statuses.poll() ?: 200
                        if (status != 200) {
                            return response.setResponseCode(status).setHeader("Retry-After", "0")
                                .setBody("""{"jsonrpc":"2.0","id":$id,"error":{"code":-32600,"message":"Session not found"}}""")
                        }
                        if (method == "tools/list") {
                            """{"tools":[{"name":"write","inputSchema":{"type":"object"}}]}"""
                        } else {
                            """{"content":[{"type":"text","text":"ok"}]}"""
                        }
                    }
                    else -> return MockResponse().setResponseCode(400)
                }
                return response.setBody("""{"jsonrpc":"2.0","id":$id,"result":$result}""")
            }
        }
        server.start()
        session = RemoteMcpRuntimeSession("remote-test", McpRuntimeDescriptor.Remote(
            endpoint = server.url("/mcp").toString(), connectionType = "httpStream",
            bearerToken = "test", headers = mapOf("X-Client" to "Operit")
        ))
    }

    @After fun tearDown() {
        try {
            runBlocking { session.close() }
            server.shutdown()
        } finally {
            AppLogger.enableSystemLog = systemLog
            AppLogger.enableFileLogging = fileLog
        }
    }

    @Test(timeout = 10_000)
    fun `expired discovery negotiates a new session before a single write`() = runBlocking {
        listStatuses.add(404)
        assertTrue(session.connect())
        assertEquals(listOf("write"), session.listTools().map { it.name })
        assertTrue(session.callTool("write", emptyMap()).success)
        assertEquals(listOf("initialize", "notifications/initialized", "tools/list",
            "initialize", "notifications/initialized", "tools/list", "tools/call"), requests.map { it.first })
        assertEquals(listOf(null, "session-1", "session-1", null, "session-2", "session-2", "session-2"),
            requests.map { it.second.getHeader("Mcp-Session-Id") })
        requests.forEach { (_, request) ->
            assertEquals("Bearer test", request.getHeader("Authorization"))
            assertEquals("Operit", request.getHeader("X-Client"))
        }
    }

    @Test(timeout = 10_000)
    fun `discovery stops after one fresh handshake`() = runBlocking {
        listStatuses.addAll(listOf(400, 404))
        assertTrue(session.connect())
        assertTrue(runCatching { session.listTools() }.isFailure)
        assertEquals(2, initializations.get())
        assertEquals(2, requests.count { it.first == "tools/list" })
        assertFalse(session.isConnected())
    }

    @Test(timeout = 10_000)
    fun `a stateless 404 cannot trigger recovery`() = runBlocking {
        issueSession = false
        listStatuses.add(404)
        assertTrue(session.connect())
        assertTrue(runCatching { session.listTools() }.isFailure)
        assertEquals(1, initializations.get())
    }

    @Test(timeout = 10_000)
    fun `authorization failures do not trigger recovery even with session error text`() = runBlocking {
        listStatuses.add(401)
        assertTrue(session.connect())
        assertTrue(runCatching { session.listTools() }.isFailure)
        assertEquals(1, initializations.get())
    }

    @Test(timeout = 10_000)
    fun `failed writes are not replayed even on a session error or retry-after zero`() = runBlocking {
        callStatuses.addAll(listOf(404, 503))
        repeat(2) { index ->
            assertTrue(session.connect())
            assertTrue(runCatching { session.callTool("write", emptyMap()) }.isFailure)
            assertFalse(session.isConnected())
            assertEquals(index + 1, initializations.get())
            assertEquals(index + 1, requests.count { it.first == "tools/call" })
        }
        assertTrue(session.connect())
        assertEquals(listOf("write"), session.listTools().map { it.name })
        assertEquals(2, requests.count { it.first == "tools/call" })
    }
}
