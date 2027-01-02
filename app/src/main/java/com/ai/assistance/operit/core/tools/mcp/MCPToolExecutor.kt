package com.ai.assistance.operit.core.tools.mcp

import android.content.Context
import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.core.tools.StringResultData
import com.ai.assistance.operit.core.tools.ToolExecutionLimits
import com.ai.assistance.operit.core.tools.ToolExecutor
import com.ai.assistance.operit.data.mcp.MCPLocalServer
import com.ai.assistance.operit.data.mcp.plugins.RemoteMcpRuntimeSession
import com.ai.assistance.operit.data.mcp.remoteDescriptor
import com.ai.assistance.operit.data.model.AITool
import com.ai.assistance.operit.data.model.ToolResult
import com.ai.assistance.operit.data.model.ToolValidationResult
import com.ai.assistance.operit.util.ImagePoolManager
import com.ai.assistance.operit.util.OperitPaths
import com.ai.assistance.operit.util.toStableNameOrderedMap
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

/**
 * MCP工具执行器
 *
 * 处理MCP工具的调用，类似于已有的PackageToolExecutor
 */
class MCPToolExecutor(private val context: Context, private val mcpManager: MCPManager) :
        ToolExecutor {
    companion object {
        private const val TAG = "MCPToolExecutor"
        private const val REPLACEMENT_CHARACTER = '\uFFFD'
    }

    private data class ArgumentIntegrityViolation(
            val parameterName: String,
            val replacementCharacterCount: Int,
            val characterOffset: Int,
            val utf8ByteOffset: Int
    )

    /** 保存过长的 MCP 结果，并返回适合内联展示的内容 */
    private fun persistLongResultIfNeeded(
            result: String,
            serverName: String,
            toolName: String
    ): String {
        val maxResultLength = ToolExecutionLimits.MAX_TEXT_RESULT_LENGTH

        if (result.length <= maxResultLength) {
            return result
        }

        val outputFile = writeMcpResultToFile(result, serverName, toolName)
        val truncated = result.substring(0, maxResultLength).trimEnd()
        val remainingLength = result.length - maxResultLength
        return "$truncated\n\n[Result too long. Full MCP result saved to file: ${outputFile.absolutePath}]\n[Original result length: ${result.length} chars, inline preview omitted $remainingLength chars]\nUse read_file_part or grep_code to inspect the saved file."
    }

    private fun writeMcpResultToFile(result: String, serverName: String, toolName: String): File {
        val outputDir = OperitPaths.cleanOnExitInternalDir(context)
        val safeServerName = sanitizeFileNamePart(serverName)
        val safeToolName = sanitizeFileNamePart(toolName)
        val file =
                File(
                        outputDir,
                        "mcp_${safeServerName}_${safeToolName}_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}.txt"
                )
        file.writeText(result, Charsets.UTF_8)
        return file
    }

    private fun sanitizeFileNamePart(value: String): String =
            value.replace(Regex("[^A-Za-z0-9._-]+"), "_").trim('_').take(80)

    /**
     * 从 MCP 结果中提取内容
     * 
     * 解析标准 content 数组和 structuredContent，智能识别并提取不同类型的内容：
     * - text: 直接提取文本，如果是 JSON 字符串则尝试格式化
     * - image: 显示图像信息
     * - resource: 提取资源内容或显示资源信息
     * 
     * @param resultData MCP 返回的 result 对象
     * @return 提取后的文本内容
     */
    private fun extractContentFromResult(resultData: JSONObject?): String {
        if (resultData == null) {
            return "{}"
        }

        val contentText = extractStandardContent(resultData.optJSONArray("content"))
        if (contentText.isNotEmpty()) {
            return contentText
        }

        val structuredText = extractStructuredContent(resultData.opt("structuredContent"))
        if (structuredText.isNotEmpty()) {
            return structuredText
        }

        return resultData.toString()
    }

    private fun extractStandardContent(contentArray: org.json.JSONArray?): String {
        if (contentArray == null || contentArray.length() == 0) {
            return ""
        }

        val extractedText = StringBuilder()
        for (i in 0 until contentArray.length()) {
            val contentItem = contentArray.optJSONObject(i) ?: continue
            val contentType = contentItem.optString("type", "text")

            when (contentType) {
                "text" -> {
                    val text = contentItem.optString("text", "")
                    extractedText.append(if (isJsonString(text)) formatJson(text) else text)
                }
                "image" -> {
                    val mimeType = contentItem.optString("mimeType", "image/png")
                    val data = contentItem.optString("data", "")
                    if (data.isNotEmpty()) {
                        val imageId = ImagePoolManager.addImageFromBase64(data, mimeType)
                        if (imageId != "error") {
                            extractedText.append("<link type=\"image\" id=\"$imageId\"></link>")
                        } else {
                            extractedText.append("[Image: $mimeType, Size: ${data.length} bytes]")
                        }
                    } else {
                        extractedText.append("[Image: $mimeType, Size: 0 bytes]")
                    }
                }
                "resource" -> {
                    val resource = contentItem.optJSONObject("resource")
                    if (resource != null) {
                        val uri = resource.optString("uri", "")
                        val text = resource.optString("text")
                        val mimeType = resource.optString("mimeType", "")
                        val blob = resource.optString("blob", "")
                        val data = if (blob.isNotEmpty()) blob else resource.optString("data", "")
                        val isImage = mimeType.startsWith("image/") && data.isNotEmpty()
                        if (isImage) {
                            val finalMimeType = if (mimeType.isNotEmpty()) mimeType else "image/png"
                            val imageId = ImagePoolManager.addImageFromBase64(data, finalMimeType)
                            if (imageId != "error") {
                                extractedText.append("<link type=\"image\" id=\"$imageId\"></link>")
                            } else if (text.isNotEmpty()) {
                                extractedText.append(text)
                            } else {
                                extractedText.append("[Resource: $uri]")
                            }
                        } else if (text.isNotEmpty()) {
                            extractedText.append(text)
                        } else {
                            extractedText.append("[Resource: $uri]")
                        }
                    }
                }
                else -> {
                    extractedText.append("[Unknown content type '$contentType': ${contentItem}]")
                }
            }

            if (i < contentArray.length() - 1) {
                extractedText.append("\n")
            }
        }
        return extractedText.toString()
    }

    /**
     * Remote MCP servers may put their payload in structuredContent. Some services place
     * a JSON document in its result field, so parse that document before selecting text.
     */
    private fun extractStructuredContent(value: Any?): String {
        return when (value) {
            null, JSONObject.NULL -> ""
            is JSONObject -> {
                val nestedResult = value.opt("result")
                val nestedResultText =
                    if (nestedResult == null || nestedResult == JSONObject.NULL) "" else extractStructuredContent(nestedResult)
                val contentText = value.optString("content", "")
                when {
                    nestedResultText.isNotEmpty() -> nestedResultText
                    contentText.isNotEmpty() -> contentText
                    else -> value.toString()
                }
            }
            is org.json.JSONArray -> value.toString()
            is String -> {
                val parsedValue = parseStructuredJson(value)
                if (parsedValue == null) value else extractStructuredContent(parsedValue)
            }
            else -> value.toString()
        }
    }

    private fun parseStructuredJson(value: String): Any? {
        val trimmed = value.trim()
        return try {
            when {
                trimmed.startsWith("{") && trimmed.endsWith("}") -> JSONObject(trimmed)
                trimmed.startsWith("[") && trimmed.endsWith("]") -> org.json.JSONArray(trimmed)
                else -> null
            }
        } catch (e: Exception) {
            null
        }
    }

    /**
     * 判断字符串是否为 JSON 格式
     * 
     * @param text 待判断的字符串
     * @return 如果是 JSON 返回 true
     */
    private fun isJsonString(text: String): Boolean {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return false
        
        // 检查是否以 JSON 对象或数组的标志开头和结尾
        val isJsonObject = trimmed.startsWith("{") && trimmed.endsWith("}")
        val isJsonArray = trimmed.startsWith("[") && trimmed.endsWith("]")
        
        if (!isJsonObject && !isJsonArray) return false
        
        // 尝试解析以确认
        return try {
            if (isJsonObject) {
                JSONObject(trimmed)
            } else {
                org.json.JSONArray(trimmed)
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    /**
     * 格式化 JSON 字符串为单行紧凑格式
     * 
     * @param jsonString JSON 字符串
     * @return 紧凑格式的 JSON 字符串
     */
    private fun formatJson(jsonString: String): String {
        val trimmed = jsonString.trim()
        
        return try {
            if (trimmed.startsWith("{")) {
                // JSON 对象
                val jsonObject = JSONObject(trimmed)
                jsonObject.toString()
            } else if (trimmed.startsWith("[")) {
                // JSON 数组
                val jsonArray = org.json.JSONArray(trimmed)
                jsonArray.toString()
            } else {
                jsonString
            }
        } catch (e: Exception) {
            AppLogger.w(TAG, "JSON 格式化失败: ${e.message}")
            jsonString
        }
    }

    override fun invoke(tool: AITool): ToolResult {
        // 从工具名称中提取服务器名称和工具名称
        // 格式：服务器名称:工具名称
        val toolNameParts = tool.name.split(":")
        if (toolNameParts.size < 2) {
            return ToolResult(
                    toolName = tool.name,
                    success = false,
                    result = StringResultData(""),
                    error = "Invalid MCP tool name format, should be 'server_name:tool_name'"
            )
        }

        val serverName = toolNameParts[0]
        val actualToolName = toolNameParts.subList(1, toolNameParts.size).joinToString(":")

        if (!mcpManager.isServerRegistered(serverName)) {
            return ToolResult(tool.name, false, StringResultData(""), "MCP server '$serverName' is not registered.")
        }
        val mcpClient = mcpManager.getOrCreateSession(serverName)
        if (mcpClient == null) {
            val detailedReason = mcpManager.getLastConnectionFailureReason(serverName)
            return ToolResult(
                    toolName = tool.name,
                    success = false,
                    result = StringResultData(""),
                    error =
                            detailedReason?.let {
                                "Cannot connect to MCP server '$serverName': $it"
                            }
                                    ?: "Cannot connect to MCP server: $serverName"
            )
        }

        // 在调用工具前，检查服务是否处于激活状态
        val isActive = kotlinx.coroutines.runBlocking { mcpClient.isActive() }
        if (!isActive) {
            return ToolResult(
                    toolName = tool.name,
                    success = false,
                    result = StringResultData(""),
                    error =
                            "MCP service '$serverName' is not activated. Please use the 'use_package' tool with the package name '$serverName' to activate it first."
            )
        }

        AppLogger.d(TAG, "准备调用MCP工具: $serverName:$actualToolName")

        // 将AITool参数转换为Map
        val parameters = tool.parameters.associate { it.name to it.value }

        val result =
                try {
                    val response = kotlinx.coroutines.runBlocking {
                        val toolInfo = getToolInfo(mcpClient, actualToolName)
                        val convertedParameters = convertParameterTypes(parameters, toolInfo)
                        mcpClient.callTool(actualToolName, convertedParameters)
                    }

                    if (response.success) {
                        val extractedContent = extractContentFromResult(response.result)
                        val displayResult =
                                persistLongResultIfNeeded(
                                        result = extractedContent,
                                        serverName = serverName,
                                        toolName = actualToolName
                                )
                        AppLogger.d(TAG, "MCP工具调用成功: $serverName:$actualToolName")
                        ToolResult(
                                toolName = tool.name,
                                success = true,
                                result = StringResultData(displayResult),
                                error = null
                        )
                    } else {
                        val errorMessage = response.errorMessage ?: "Tool call failed"
                        AppLogger.w(TAG, "MCP工具调用失败: $serverName:$actualToolName - $errorMessage")
                        ToolResult(
                                toolName = tool.name,
                                success = false,
                                result = StringResultData(""),
                                error = errorMessage
                        )
                    }
                } catch (e: Exception) {
                    val errorMessage = "Exception occurred while calling tool: ${e.message}"
                    AppLogger.e(TAG, "调用MCP工具时发生异常: $errorMessage", e)
                    ToolResult(
                            toolName = tool.name,
                            success = false,
                            result = StringResultData(""),
                            error = errorMessage
                    )
                }

        return result
    }

    private suspend fun getToolInfo(client: McpRuntimeSession, toolName: String): McpRuntimeTool? {
        if (client is RemoteMcpRuntimeSession) {
            // Discovery must succeed before dispatch. In particular, a failed handshake or
            // authorization check must not be swallowed and followed by a tools/call.
            return checkNotNull(client.listTools().find { it.name == toolName }) {
                "Remote MCP server did not advertise tool '$toolName'"
            }
        }
        return try {
            client.listTools().find { it.name == toolName }
        } catch (e: Exception) {
            AppLogger.w(TAG, "获取工具信息失败: ${e.message}")
            null
        }
    }

    /**
     * Convert MCP arguments using declared schema types while preserving untyped scalar strings.
     *
     * JSON arrays and objects are decoded without guessing the types of quoted string values.
     */
    private fun convertParameterTypes(
        parameters: Map<String, Any>,
        toolInfo: McpRuntimeTool?
    ): Map<String, Any> {
        val properties = toolInfo?.inputSchemaObject()?.optJSONObject("properties")
        return parameters.mapValues { (name, value) ->
            MCPToolParameter.convertArgument(value, properties?.optJSONObject(name))
        }
    }

    override fun validateParameters(tool: AITool): ToolValidationResult {
        // 验证工具名称格式
        val toolNameParts = tool.name.split(":")
        if (toolNameParts.size < 2) {
            return ToolValidationResult(
                    valid = false,
                    errorMessage = "Invalid MCP tool name format, should be 'server_name:tool_name'"
            )
        }

        findArgumentIntegrityViolation(tool)?.let { violation ->
            // U+FFFD means the original argument bytes have already been lost. Sending a write
            // request would silently persist corrupted user content on the remote MCP server.
            AppLogger.e(
                    TAG,
                    "Blocked MCP tool call with corrupted argument: tool=${tool.name}, " +
                            "parameter=${violation.parameterName}, " +
                            "replacementCount=${violation.replacementCharacterCount}, " +
                            "characterOffset=${violation.characterOffset}, " +
                            "utf8ByteOffset=${violation.utf8ByteOffset}"
            )
            return ToolValidationResult(
                    valid = false,
                    errorMessage =
                            "MCP tool argument '${violation.parameterName}' contains " +
                                    "${violation.replacementCharacterCount} invalid UTF-8 " +
                                    "replacement character(s) (U+FFFD); the call was blocked " +
                                    "before it reached the MCP server. First UTF-8 byte offset: " +
                                    violation.utf8ByteOffset
            )
        }

        return ToolValidationResult(valid = true)
    }

    private fun findArgumentIntegrityViolation(tool: AITool): ArgumentIntegrityViolation? {
        val parameter = tool.parameters.firstOrNull { it.value.contains(REPLACEMENT_CHARACTER) }
                ?: return null
        val characterOffset = parameter.value.indexOf(REPLACEMENT_CHARACTER)
        val utf8ByteOffset = parameter.value
                .substring(0, characterOffset)
                .toByteArray(Charsets.UTF_8)
                .size
        return ArgumentIntegrityViolation(
                parameterName = parameter.name,
                replacementCharacterCount = parameter.value.count { it == REPLACEMENT_CHARACTER },
                characterOffset = characterOffset,
                utf8ByteOffset = utf8ByteOffset
        )
    }
}

/** Manages transport-neutral MCP runtime sessions and their presentation metadata. */
class MCPManager(private val context: Context) {
    companion object {
        private const val TAG = "MCPManager"

        @Volatile private var INSTANCE: MCPManager? = null

        fun getInstance(context: Context): MCPManager {
            return INSTANCE
                    ?: synchronized(this) {
                        INSTANCE ?: MCPManager(context.applicationContext).also { INSTANCE = it }
                    }
        }
    }

    private val sessionCache = ConcurrentHashMap<String, McpRuntimeSession>()
    private val runtimeDescriptorCache = ConcurrentHashMap<String, McpRuntimeDescriptor>()

    // 缓存服务器配置
    private val serverConfigCache = ConcurrentHashMap<String, MCPServerConfig>()
    private val connectionFailureReasons = ConcurrentHashMap<String, String>()

    /**
     * 检查服务器是否已注册
     *
     * @param serverName 服务器名称
     * @return 如果服务器已注册则返回true
     */
    fun isServerRegistered(serverName: String): Boolean {
        return serverConfigCache.containsKey(serverName)
    }

    /**
     * 获取所有已注册的服务器配置
     *
     * @return 服务器名称到服务器配置的映射
     */
    fun getRegisteredServers(): Map<String, MCPServerConfig> {
        return serverConfigCache.toStableNameOrderedMap()
    }

    fun getLastConnectionFailureReason(serverName: String): String? {
        return connectionFailureReasons[serverName]
    }

    fun registerRuntime(pluginId: String, descriptor: McpRuntimeDescriptor) {
        val previous = runtimeDescriptorCache.put(pluginId, descriptor)
        connectionFailureReasons.remove(pluginId)
        if (previous != null && previous != descriptor) {
            sessionCache.remove(pluginId)?.let { oldSession ->
                kotlinx.coroutines.runBlocking { oldSession.close() }
            }
        }
    }

    internal fun isRemoteRegistered(pluginId: String): Boolean =
            isServerRegistered(pluginId) && runtimeDescriptorCache[pluginId] is McpRuntimeDescriptor.Remote

    fun getOrCreateSession(pluginId: String): McpRuntimeSession? {
        val descriptor = runtimeDescriptorCache[pluginId]
                ?: run {
                    connectionFailureReasons[pluginId] = "MCP runtime is not registered for plugin $pluginId"
                    return null
                }
        val session = when (descriptor) {
            is McpRuntimeDescriptor.Remote -> {
                val metadata = MCPLocalServer.getInstance(context).getPluginMetadata(pluginId)
                if (metadata?.remoteDescriptor(pluginId) != descriptor) {
                    connectionFailureReasons[pluginId] = "Remote MCP configuration is no longer active"
                    return null
                }
                // Share a single handshake per plugin. A failed reconnect must not fall through
                // to a second, independent initialization in this same request.
                sessionCache.getOrPut(pluginId) { RemoteMcpRuntimeSession(pluginId, descriptor) }
            }
            is McpRuntimeDescriptor.Local -> {
                val cached = sessionCache[pluginId]
                if (cached != null) {
                    if (cached.isConnected()) return cached
                    try {
                        if (kotlinx.coroutines.runBlocking { cached.connect() }) {
                            connectionFailureReasons.remove(pluginId)
                            return cached
                        }
                    } catch (e: Exception) {
                        AppLogger.e(TAG, "重连 MCP runtime 失败: $pluginId", e)
                    }
                    sessionCache.remove(pluginId, cached)
                    kotlinx.coroutines.runBlocking { cached.close() }
                }
                com.ai.assistance.operit.data.mcp.plugins.BridgeMcpRuntimeSession(context, descriptor.serviceName)
            }
        }
        if (session.isConnected()) return session

        return try {
            AppLogger.d(TAG, "连接 MCP runtime: $pluginId")
            if (!kotlinx.coroutines.runBlocking { session.connect() }) {
                // Keep the transport's diagnostic (spawn error, handshake failure, remote HTTP
                // error). Verification reports this text directly to the plugin loading screen.
                connectionFailureReasons[pluginId] =
                        session.getLastFailureDetail() ?: "MCP runtime connection failed"
                sessionCache.remove(pluginId, session)
                kotlinx.coroutines.runBlocking { session.close() }
                null
            } else if (runtimeDescriptorCache[pluginId] != descriptor) {
                sessionCache.remove(pluginId, session)
                kotlinx.coroutines.runBlocking { session.close() }
                null
            } else {
                if (descriptor is McpRuntimeDescriptor.Local) sessionCache[pluginId] = session
                connectionFailureReasons.remove(pluginId)
                session
            }
        } catch (e: Exception) {
            connectionFailureReasons[pluginId] =
                    session.getLastFailureDetail()
                            ?: "Exception while creating MCP runtime: ${e.message ?: e.javaClass.simpleName}"
            AppLogger.e(TAG, "创建 MCP runtime 失败: $pluginId", e)
            sessionCache.remove(pluginId, session)
            kotlinx.coroutines.runBlocking { session.close() }
            null
        }
    }

    /**
     * 注册MCP服务器配置
     *
     * @param serverName 服务器名称
     * @param serverConfig 服务器配置
     */
    fun registerServer(
            pluginId: String,
            serverConfig: MCPServerConfig,
            descriptor: McpRuntimeDescriptor
    ) {
        serverConfigCache[pluginId] = serverConfig
        registerRuntime(pluginId, descriptor)
    }

    /**
     * 注销MCP服务器配置
     *
     * @param serverName 服务器名称
     */
    fun unregisterServer(serverName: String) {
        serverConfigCache.remove(serverName)
        runtimeDescriptorCache.remove(serverName)
        connectionFailureReasons.remove(serverName)
        sessionCache.remove(serverName)?.let { session ->
            kotlinx.coroutines.runBlocking { session.close() }
        }
    }

    /** 关闭所有MCP客户端连接 */
    fun shutdown() {
        sessionCache.values.forEach { session ->
            kotlinx.coroutines.runBlocking { session.close() }
        }
        sessionCache.clear()
        runtimeDescriptorCache.clear()
        serverConfigCache.clear()
    }
}
