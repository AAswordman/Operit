package com.ai.assistance.operit.data.mcp.plugins

import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.core.tools.mcp.McpRuntimeCallResult
import com.ai.assistance.operit.core.tools.mcp.McpRuntimeDescriptor
import com.ai.assistance.operit.core.tools.mcp.McpRuntimeSession
import com.ai.assistance.operit.core.tools.mcp.McpRuntimeTool
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.sse.SSE
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.headers
import io.ktor.http.HttpHeaders
import io.modelcontextprotocol.kotlin.sdk.client.Client
import io.modelcontextprotocol.kotlin.sdk.client.SseClientTransport
import io.modelcontextprotocol.kotlin.sdk.client.StreamableHttpClientTransport
import io.modelcontextprotocol.kotlin.sdk.types.CallToolResult
import io.modelcontextprotocol.kotlin.sdk.types.Implementation
import io.modelcontextprotocol.kotlin.sdk.types.ListToolsRequest
import io.modelcontextprotocol.kotlin.sdk.types.McpException
import io.modelcontextprotocol.kotlin.sdk.types.McpJson
import io.modelcontextprotocol.kotlin.sdk.types.RPCError
import io.modelcontextprotocol.kotlin.sdk.types.PaginatedRequestParams
import io.modelcontextprotocol.kotlin.sdk.types.Tool
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.RequestBody
import okio.BufferedSink
import org.json.JSONObject

/** Remote MCP runtime backed directly by the Kotlin SDK and Ktor. */
class RemoteMcpRuntimeSession(
    private val pluginId: String,
    private val descriptor: McpRuntimeDescriptor.Remote
) : McpRuntimeSession {
    companion object {
        private const val TAG = "RemoteMcpRuntimeSession"
        private const val CONNECT_TIMEOUT_MILLIS = 15_000L
        private const val REMOTE_RESULT_TIMEOUT_MILLIS = 60_000L
    }

    private class Connection(val client: Client, val http: HttpClient)

    private val connectionMutex = Mutex()
    @Volatile private var current: Connection? = null
    @Volatile private var lastFailureDetail: String? = null
    private var closed = false

    private fun createHttpClient(client: Client) = HttpClient(OkHttp) {
        engine {
            config {
                retryOnConnectionFailure(false)
                // OkHttp can also resubmit a buffered POST on 503 with Retry-After: 0.
                addInterceptor { chain ->
                    val request = chain.request()
                    val body = request.body
                    if (request.method != "POST" || body == null) return@addInterceptor chain.proceed(request)
                    val once = object : RequestBody() {
                        override fun isOneShot() = true
                        override fun contentType() = body.contentType()
                        override fun contentLength() = body.contentLength()
                        override fun writeTo(sink: BufferedSink) = body.writeTo(sink)
                    }
                    chain.proceed(request.newBuilder().post(once).build())
                }
            }
        }
        install(HttpTimeout) {
            connectTimeoutMillis = CONNECT_TIMEOUT_MILLIS
            requestTimeoutMillis = REMOTE_RESULT_TIMEOUT_MILLIS
            // Streamable HTTP delivers a 202 tool result through the existing SSE connection.
            // Without an explicit idle window, OkHttp's short default can close that stream first.
            socketTimeoutMillis = REMOTE_RESULT_TIMEOUT_MILLIS
        }
        install(SSE)
        if (descriptor.connectionType == "httpStream") {
            installMcpHttpResponseGuard(
                pendingRequestIds = { client.responseHandlers.keys },
                logWarning = { message -> AppLogger.w(TAG, "Remote MCP plugin $pluginId (httpStream): $message") }
            )
        }
    }

    override suspend fun connect(): Boolean = withContext(Dispatchers.IO) {
        connectionMutex.withLock {
            if (closed) return@withLock false
            if (current != null) return@withLock true
            try {
                openConnection()
                true
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                AppLogger.e(TAG, "Failed to connect remote MCP plugin $pluginId", e)
                false
            }
        }
    }

    // Called under connectionMutex. Each SDK client owns its response guard, including
    // during initialize when it has not yet been published to concurrent callers.
    private suspend fun openConnection(): Connection {
        val client = Client(clientInfo = Implementation(name = "Operit", version = "mcp-runtime"))
        val httpClient = createHttpClient(client)
        val connection = Connection(client, httpClient)
        try {
            val transport = when (descriptor.connectionType) {
                "httpStream" -> StreamableHttpClientTransport(
                    client = httpClient,
                    url = descriptor.endpoint,
                    requestBuilder = { descriptor.applyHeaders(this) }
                )
                "sse" -> SseClientTransport(
                    client = httpClient,
                    urlString = descriptor.endpoint,
                    requestBuilder = { descriptor.applyHeaders(this) }
                )
                else -> error("Unsupported MCP connection type: ${descriptor.connectionType}")
            }

            client.connect(transport)
            lastFailureDetail = null
            current = connection
            return connection
        } catch (e: Exception) {
            closeConnection(connection)
            if (e !is CancellationException) {
                lastFailureDetail = e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
            }
            throw e
        }
    }

    override fun isConnected(): Boolean = current != null

    override fun getLastFailureDetail(): String? = lastFailureDetail

    override suspend fun isActive(): Boolean = isConnected()

    override suspend fun listTools(): List<McpRuntimeTool> {
        val active = connectionMutex.withLock { requireConnection() }
        val fresh = try {
            return listTools(active.client)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // The SDK wraps a transport failure in McpException(INTERNAL_ERROR).
            val expired = e is McpListSessionExpired ||
                (e is McpException && e.code == RPCError.ErrorCode.INTERNAL_ERROR && e.cause is McpListSessionExpired)
            if (!expired) {
                invalidate(active)
                throw e
            }
            recoverForDiscovery(active)
        }

        // Pagination cursors belong to the old session. Restart discovery once from page one.
        return try {
            listTools(fresh.client)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            invalidate(fresh)
            throw IllegalStateException("MCP tools/list failed after session recovery: ${e.message}", e)
        }
    }

    private suspend fun recoverForDiscovery(failed: Connection): Connection = connectionMutex.withLock {
        val active = requireConnection()
        if (active !== failed) return@withLock active
        current = null
        closeConnection(failed)
        try {
            openConnection()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            throw IllegalStateException("MCP session expired and re-initialization failed: $lastFailureDetail", e)
        }
    }

    private suspend fun listTools(client: Client): List<McpRuntimeTool> {
        val tools = mutableListOf<Tool>()
        var result = client.listTools()
        tools += result.tools

        while (result.nextCursor != null) {
            result = client.listTools(
                ListToolsRequest(PaginatedRequestParams(cursor = result.nextCursor))
            )
            tools += result.tools
        }

        return tools.map(Tool::toRuntimeTool)
    }

    override suspend fun callTool(
        name: String,
        arguments: Map<String, Any?>
    ): McpRuntimeCallResult {
        val active = connectionMutex.withLock { requireConnection() }
        val argumentTypes = arguments.entries.joinToString { (key, value) -> "$key:${value.mcpJsonType()}" }
        AppLogger.d(TAG, "Calling MCP tool $pluginId:$name with argument types: {$argumentTypes}")

        // A lost response cannot tell us whether a write was committed. Only a subsequent
        // request may reconnect. Never put tools/call in the discovery retry path.
        val response = try {
            active.client.callTool(name = name, arguments = arguments)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            invalidate(active)
            throw IllegalStateException(
                "MCP tool '$name' may have executed. No retry was sent. Verify the outcome before repeating it. ${e.message}",
                e
            )
        }
        val responseJson = JSONObject(McpJson.encodeToString(CallToolResult.serializer(), response))
        return McpRuntimeCallResult(
            success = response.isError != true,
            result = responseJson,
            errorMessage = responseJson.optString("content").takeIf { response.isError == true }
        )
    }

    private suspend fun invalidate(failed: Connection) = connectionMutex.withLock {
        // A late error from a concurrent request must not tear down a replacement.
        if (current === failed) {
            current = null
            closeConnection(failed)
        }
    }

    override suspend fun close(): Unit = withContext(Dispatchers.IO) {
        connectionMutex.withLock {
            closed = true
            val active = current
            current = null
            if (active != null) closeConnection(active)
        }
    }

    private suspend fun closeConnection(connection: Connection): Unit = withContext(NonCancellable) {
        try {
            connection.client.close()
        } catch (e: Exception) {
            AppLogger.w(TAG, "Failed to close remote MCP plugin $pluginId", e)
        } finally {
            connection.http.close()
        }
    }

    private fun requireConnection(): Connection = checkNotNull(current) {
        "Remote MCP plugin $pluginId is not connected"
    }
}


private fun Any?.mcpJsonType(): String = when (this) {
    null -> "null"
    is String -> "string"
    is Number -> "number"
    is Boolean -> "boolean"
    is Map<*, *> -> "object"
    is Iterable<*> -> "array"
    else -> this::class.java.simpleName
}

private fun McpRuntimeDescriptor.Remote.applyHeaders(builder: HttpRequestBuilder) {
    builder.headers {
        bearerToken?.let { append(HttpHeaders.Authorization, "Bearer $it") }
        headers.forEach { (name, value) ->
            // The streamable transport owns this header, including its absence on initialize.
            if (connectionType == "httpStream" && name.equals("Mcp-Session-Id", ignoreCase = true)) return@forEach
            remove(name)
            append(name, value)
        }
    }
}

private fun Tool.toRuntimeTool(): McpRuntimeTool {
    val schema = JSONObject().apply {
        put("type", inputSchema.type)
        inputSchema.properties?.let { put("properties", JSONObject(it.toString())) }
        inputSchema.required?.let { put("required", it) }
        inputSchema.defs?.let { put("\$defs", JSONObject(it.toString())) }
    }
    return McpRuntimeTool(
        name = name,
        description = description.orEmpty(),
        inputSchema = schema.toString()
    )
}
