package com.ai.assistance.operit.data.mcp.plugins

import io.ktor.client.HttpClientConfig
import io.ktor.client.plugins.api.createClientPlugin
import io.ktor.client.statement.HttpResponseContainer
import io.ktor.client.statement.HttpResponsePipeline
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.modelcontextprotocol.kotlin.sdk.types.McpJson
import io.modelcontextprotocol.kotlin.sdk.types.RequestId
import java.util.concurrent.atomic.AtomicLong
import kotlinx.io.Buffer
import kotlinx.io.Source
import kotlinx.io.readByteArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.longOrNull

/** Raised only for a session-bearing tools/list POST, never for tools/call or an SSE stream. */
internal class McpListSessionExpired : Exception("The MCP session expired during tools/list")

internal fun HttpClientConfig<*>.installMcpHttpResponseGuard(
    pendingRequestIds: () -> Set<RequestId>,
    logWarning: (String) -> Unit
) {
    install(createClientPlugin("McpHttpResponseGuard") {
        val ignoredResponses = AtomicLong()

        // bodyAsText uses Source, which Ktor parses before its transformResponseBody hooks.
        client.responsePipeline.intercept(HttpResponsePipeline.Transform) {
            val response = context.response
            val request = response.call.request
            if (subject.expectedType.type != Source::class || request.method != HttpMethod.Post ||
                response.status == HttpStatusCode.Accepted
            ) return@intercept

            val outgoing = request.content as? TextContent ?: return@intercept
            val message = McpJson.parseToJsonElement(outgoing.text) as? JsonObject ?: return@intercept
            val method = message["method"] as? JsonPrimitive ?: return@intercept
            val sessionList = method == JsonPrimitive("tools/list") && "id" in message &&
                !request.headers["Mcp-Session-Id"].isNullOrBlank()
            if (sessionList && response.status == HttpStatusCode.NotFound) throw McpListSessionExpired()

            if (sessionList) {
                if (response.status != HttpStatusCode.OK && response.status != HttpStatusCode.BadRequest) return@intercept
            } else if ("id" in message || !method.isString || !response.status.isSuccess()) {
                return@intercept
            }
            if (response.contentType()?.withoutParameters() != ContentType.Application.Json) return@intercept

            val body = subject.response as? Source ?: return@intercept
            if (body.exhausted()) return@intercept
            val envelope = McpJson.parseToJsonElement(body.peek().use { it.readByteArray().decodeToString() }) as? JsonObject
                ?: return@intercept
            if (envelope["jsonrpc"] != JsonPrimitive("2.0") || "method" in envelope ||
                ("result" in envelope) == ("error" in envelope)
            ) {
                return@intercept
            }

            if (sessionList) {
                // Some servers reject an invalid session with JSON-RPC Invalid Request.
                // Do not infer session loss from a tool result or a substring in an exception.
                if (response.status == HttpStatusCode.OK && envelope["id"] != message["id"]) return@intercept
                val error = envelope["error"] as? JsonObject ?: return@intercept
                if (error["code"] == JsonPrimitive(-32600) &&
                    (error["message"] as? JsonPrimitive)?.content.equals("Session not found", ignoreCase = true)
                ) throw McpListSessionExpired()
                return@intercept
            }

            val rawId = envelope["id"] as? JsonPrimitive ?: return@intercept
            val id = when {
                rawId is JsonNull && "error" in envelope -> null
                rawId is JsonNull -> return@intercept
                rawId.isString -> RequestId(rawId.content)
                else -> RequestId(rawId.longOrNull ?: return@intercept)
            }
            val pendingIds = pendingRequestIds()
            if (id in pendingIds) return@intercept

            // The SDK decodes result types before correlating IDs, so orphan payloads can abort initialization.
            val kind = if ("error" in envelope) "error" else "result"
            val safeId = when (id) {
                is RequestId.StringId -> JsonPrimitive(id.value.take(128)).toString()
                is RequestId.NumberId -> id.value.toString()
                null -> "null"
            }
            logWarning(
                "Ignoring unmatched JSON-RPC response: id=$safeId, kind=$kind, " +
                    "notification=${JsonPrimitive(method.content.take(128))}, " +
                    "httpStatus=${response.status.value}, pendingRequests=${pendingIds.size}, " +
                    "ignoredResponses=${ignoredResponses.incrementAndGet()}; " +
                    "no pending request matches this response (server protocol violation)"
            )
            body.close()
            proceedWith(HttpResponseContainer(subject.expectedType, Buffer()))
        }
    })
}
