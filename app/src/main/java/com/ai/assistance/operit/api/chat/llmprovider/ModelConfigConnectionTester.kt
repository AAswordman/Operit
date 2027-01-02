package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.data.model.ToolParameterSchema
import com.ai.assistance.operit.data.model.ToolPrompt
import com.ai.assistance.operit.data.model.getModelByIndex
import com.ai.assistance.operit.data.model.getValidModelIndex
import com.ai.assistance.operit.data.preferences.ModelConfigManager
import com.ai.assistance.operit.core.chat.hooks.PromptTurn
import com.ai.assistance.operit.core.chat.hooks.PromptTurnKind
import com.ai.assistance.operit.core.chat.hooks.toPromptTurns
import com.ai.assistance.operit.util.AssetCopyUtils
import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.util.ChatMarkupRegex
import com.ai.assistance.operit.util.ImagePoolManager
import com.ai.assistance.operit.util.MediaPoolManager
import kotlinx.coroutines.CancellationException

enum class ModelConnectionTestType {
    CHAT,
    TOOL_CALL,
    IMAGE,
    AUDIO,
    VIDEO
}

enum class ModelConnectionTestOutcome {
    PASSED,
    UNVERIFIED,
    FAILED
}

data class ModelConnectionTestItem(
    val type: ModelConnectionTestType,
    val outcome: ModelConnectionTestOutcome,
    val error: String? = null
) {
    val success: Boolean
        get() = outcome == ModelConnectionTestOutcome.PASSED
}

data class ModelConnectionTestReport(
    val configId: String,
    val configName: String,
    val providerType: String,
    val requestedModelIndex: Int,
    val actualModelIndex: Int,
    val testedModelName: String,
    val items: List<ModelConnectionTestItem>
) {
    val success: Boolean
        get() = items.none { it.outcome == ModelConnectionTestOutcome.FAILED }

    val verified: Boolean
        get() = items.isNotEmpty() && items.all { it.outcome == ModelConnectionTestOutcome.PASSED }
}

object ModelConfigConnectionTester {
    /**
     * 组装可诊断的错误文案：异常 message 可能为空（如无 message 的 IOException），
     * 此时补上异常类型，避免只显示 "Unknown error"（#915）。
     */
    private fun describeError(e: Exception): String {
        val message = e.message?.takeIf { it.isNotBlank() }
        return if (message != null) {
            "${e::class.simpleName}: $message"
        } else {
            "${e::class.simpleName}: (no message)"
        }
    }

    /**
     * One complete tool-call round trip for the Tool Call probe: the user asks, the assistant calls
     * the tool, the tool answers.
     *
     * The turn kinds matter. The answer has to be a [PromptTurnKind.TOOL_RESULT] turn so that the
     * provider pairs it with the call instead of reporting the call as never answered, and the
     * probe has to open with a user turn because gateways that translate the OpenAI payload into
     * another protocol (Poe onto Anthropic, for instance) reject a conversation that starts with an
     * assistant message and leave its `tool_result` without a matching `tool_use`.
     */
    internal fun buildToolCallProbeHistory(toolName: String): List<PromptTurn> {
        val toolTagName = ChatMarkupRegex.generateRandomToolTagName()
        val toolResultTagName = ChatMarkupRegex.generateRandomToolResultTagName()
        return listOf(
            "system" to "You are a helpful assistant.",
            "user" to "Call the $toolName tool with the text \"ping\".",
            "assistant" to
                "<$toolTagName name=\"$toolName\"><param name=\"text\">ping</param></$toolTagName>",
            "tool_result" to
                "<$toolResultTagName name=\"$toolName\" status=\"success\"><content>pong</content></$toolResultTagName>"
        ).toPromptTurns()
    }

    internal suspend fun probeToolCall(
        provider: ApiProviderType,
        send: suspend (List<PromptTurn>) -> String
    ): ModelConnectionTestOutcome {
        if (provider != ApiProviderType.GOOGLE && provider != ApiProviderType.GEMINI_GENERIC) {
            send(buildToolCallProbeHistory("echo"))
            return ModelConnectionTestOutcome.PASSED
        }

        // Gemini requires the original part's thought signature to replay a function call.
        // Start a fresh turn and inspect the emitted call without executing the tool.
        val response = send(listOf(PromptTurn(PromptTurnKind.USER, "Call the echo tool with the text \"ping\".")))
        val calledEcho = ChatMarkupRegex.toolCallPattern.findAll(response).any { call ->
            call.groupValues[2] == "echo" &&
                ChatMarkupRegex.toolParamPattern.findAll(call.groupValues[3]).any { param ->
                    param.groupValues[1] == "text" && param.groupValues[2] == "ping"
                }
        }
        return if (calledEcho) ModelConnectionTestOutcome.PASSED else ModelConnectionTestOutcome.UNVERIFIED
    }

    suspend fun run(
        context: Context,
        modelConfigManager: ModelConfigManager,
        config: ModelConfigData,
        requestedModelIndex: Int = 0,
        onActiveServiceChanged: (AIService?) -> Unit = {}
    ): ModelConnectionTestReport {
        val actualModelIndex = getValidModelIndex(config.modelName, requestedModelIndex)
        val testedModelName = getModelByIndex(config.modelName, actualModelIndex)
        val configForTest = config.copy(modelName = testedModelName)
        val items = mutableListOf<ModelConnectionTestItem>()

        fun report() = ModelConnectionTestReport(
            configId = configForTest.id,
            configName = configForTest.name,
            providerType = configForTest.apiProviderTypeId,
            requestedModelIndex = requestedModelIndex,
            actualModelIndex = actualModelIndex,
            testedModelName = testedModelName,
            items = items
        )

        suspend fun runCase(
            type: ModelConnectionTestType,
            block: suspend () -> ModelConnectionTestOutcome
        ) {
            val item =
                try {
                    ModelConnectionTestItem(type = type, outcome = block())
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // 每个测试项失败都要记录堆栈，否则排查时看不到真实原因（#915）。
                    AppLogger.e("ModelConfigConnectionTester", "连接测试项失败: ${type.name}", e)
                    ModelConnectionTestItem(
                        type = type,
                        outcome = ModelConnectionTestOutcome.FAILED,
                        error = describeError(e)
                    )
                }
            items.add(item)
        }

        if (AudioTranscriptionProtocol.isTranscriptionEndpoint(configForTest.apiEndpoint)) {
            runCase(ModelConnectionTestType.AUDIO) {
                val client = AIServiceFactory.createTranscriptionClient(configForTest, modelConfigManager)
                if (MediaCapabilityProbe.matchesAudio(client.probe(context))) {
                    ModelConnectionTestOutcome.PASSED
                } else {
                    ModelConnectionTestOutcome.UNVERIFIED
                }
            }
            return report()
        }

        val service =
            AIServiceFactory.createService(
                config = configForTest,
                modelConfigManager = modelConfigManager,
                context = context
            )
        onActiveServiceChanged(service)

        try {
            val parameters = modelConfigManager.getModelParametersForConfig(configForTest.id)

            // The Codex backend only accepts streaming requests, so Codex probes must stream;
            // every other provider keeps the non-streaming probe.
            val probeStream = configForTest.apiProviderType == ApiProviderType.OPENAI_CODEX

            suspend fun collectResponse(
                history: List<PromptTurn>,
                availableTools: List<ToolPrompt>? = null
            ): String {
                val buffer = StringBuilder()
                service.sendMessage(
                    context,
                    history,
                    parameters,
                    stream = probeStream,
                    availableTools = availableTools,
                    enableRetry = false,
                    recordTokenUsage = false,
                ).collect { chunk -> buffer.append(chunk) }
                return buffer.toString()
            }

            runCase(ModelConnectionTestType.CHAT) {
                collectResponse(listOf(PromptTurn(kind = PromptTurnKind.USER, content = "Hi")))
                ModelConnectionTestOutcome.PASSED
            }

            if (configForTest.enableToolCall) {
                runCase(ModelConnectionTestType.TOOL_CALL) {
                    val availableTools =
                        listOf(
                            ToolPrompt(
                                name = "echo",
                                description = "Echoes the provided text.",
                                parametersStructured =
                                    listOf(
                                        ToolParameterSchema(
                                            name = "text",
                                            type = "string",
                                            description = "Text to echo.",
                                            required = true
                                        )
                                    )
                            )
                        )

                    probeToolCall(configForTest.apiProviderType) { history ->
                        collectResponse(history, availableTools)
                    }
                }
            }

            if (configForTest.enableDirectImageProcessing) {
                runCase(ModelConnectionTestType.IMAGE) {
                    val imageFile =
                        AssetCopyUtils.copyAssetToCache(context, MediaCapabilityProbe.IMAGE_ASSET_PATH)
                    val imageId = ImagePoolManager.addImage(imageFile.absolutePath)
                    if (imageId == "error") {
                        throw IllegalStateException("Failed to create test image")
                    }
                    try {
                        val prompt =
                            buildString {
                                append(MediaLinkBuilder.image(context, imageId))
                                append("\n")
                                append(MediaCapabilityProbe.IMAGE_PROMPT)
                            }
                        val response =
                            collectResponse(
                                listOf(PromptTurn(kind = PromptTurnKind.USER, content = prompt))
                            )
                        if (MediaCapabilityProbe.matchesImage(response)) {
                            ModelConnectionTestOutcome.PASSED
                        } else {
                            ModelConnectionTestOutcome.UNVERIFIED
                        }
                    } finally {
                        ImagePoolManager.removeImage(imageId)
                        runCatching { imageFile.delete() }
                    }
                }
            }

            if (configForTest.enableDirectAudioProcessing) {
                runCase(ModelConnectionTestType.AUDIO) {
                    val audioFile =
                        AssetCopyUtils.copyAssetToCache(context, MediaCapabilityProbe.AUDIO_ASSET_PATH)
                    val audioId = MediaPoolManager.addMedia(audioFile.absolutePath, "audio/mpeg")
                    if (audioId == "error") {
                        throw IllegalStateException("Failed to create test audio")
                    }
                    try {
                        val prompt =
                            buildString {
                                append(MediaLinkBuilder.audio(context, audioId))
                                append("\n")
                                append(MediaCapabilityProbe.AUDIO_PROMPT)
                            }
                        val response =
                            collectResponse(
                                listOf(PromptTurn(kind = PromptTurnKind.USER, content = prompt))
                            )
                        if (MediaCapabilityProbe.matchesAudio(response)) {
                            ModelConnectionTestOutcome.PASSED
                        } else {
                            ModelConnectionTestOutcome.UNVERIFIED
                        }
                    } finally {
                        MediaPoolManager.removeMedia(audioId)
                        runCatching { audioFile.delete() }
                    }
                }
            }

            if (configForTest.enableDirectVideoProcessing) {
                runCase(ModelConnectionTestType.VIDEO) {
                    val videoFile =
                        AssetCopyUtils.copyAssetToCache(context, MediaCapabilityProbe.VIDEO_ASSET_PATH)
                    val videoId = MediaPoolManager.addMedia(videoFile.absolutePath, "video/mp4")
                    if (videoId == "error") {
                        throw IllegalStateException("Failed to create test video")
                    }
                    try {
                        val prompt =
                            buildString {
                                append(MediaLinkBuilder.video(context, videoId))
                                append("\n")
                                append(MediaCapabilityProbe.VIDEO_PROMPT)
                            }
                        val response =
                            collectResponse(
                                listOf(PromptTurn(kind = PromptTurnKind.USER, content = prompt))
                            )
                        if (MediaCapabilityProbe.matchesVideo(response)) {
                            ModelConnectionTestOutcome.PASSED
                        } else {
                            ModelConnectionTestOutcome.UNVERIFIED
                        }
                    } finally {
                        MediaPoolManager.removeMedia(videoId)
                        runCatching { videoFile.delete() }
                    }
                }
            }
        } catch (e: CancellationException) {
            runCatching { service.cancelStreaming() }
            throw e
        } catch (e: Exception) {
            // 外层兜底：runCase 之外的异常（如服务创建、参数读取失败）也要透出真实原因，
            // 否则只返回 "Unknown error"，排查时无法定位（#915）。
            AppLogger.e("ModelConfigConnectionTester", "连接测试失败", e)
            if (items.none { it.type == ModelConnectionTestType.CHAT }) {
                items.add(
                    ModelConnectionTestItem(
                        type = ModelConnectionTestType.CHAT,
                        outcome = ModelConnectionTestOutcome.FAILED,
                        error = describeError(e)
                    )
                )
            }
        } finally {
            onActiveServiceChanged(null)
            service.release()
        }

        return report()
    }
}
