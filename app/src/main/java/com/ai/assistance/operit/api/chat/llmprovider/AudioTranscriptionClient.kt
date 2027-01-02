package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.util.AssetCopyUtils
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Request
import okhttp3.Response

/** Uses the selected model and credentials without sending chat history or prompts. */
internal class AudioTranscriptionClient(
    private val config: ModelConfigData,
    private val apiKeyProvider: ApiKeyProvider,
    private val customHeaders: Map<String, String>,
) {
    suspend fun probe(context: Context): String = withContext(Dispatchers.IO) {
        // Key-pool probes can run concurrently and must not delete each other's audio.
        val file = File.createTempFile("transcription_", ".mp3", context.cacheDir)
        try {
            AssetCopyUtils.copyAssetToFile(
                context, MediaCapabilityProbe.AUDIO_ASSET_PATH, file, overwrite = true
            )
            transcribe(file)
        } finally {
            file.delete()
        }
    }

    suspend fun transcribe(file: File): String {
        // Multipart requests bypass RateLimitedAIService but share the same per-config limits.
        if (config.requestLimitPerMinute > 0) {
            RateLimiterRegistry.getOrCreate(config.id, config.requestLimitPerMinute).acquire()
        }
        val semaphore = config.maxConcurrentRequests.takeIf { it > 0 }?.let {
            RequestConcurrencyRegistry.getOrCreate(config.id, it)
        }
        semaphore?.acquire()
        try {
            val apiKey = apiKeyProvider.getApiKey().trim()
            val request = Request.Builder()
                .url(config.apiEndpoint)
                .post(AudioTranscriptionProtocol.buildRequestBody(file, config.modelName))
                .apply {
                    if (apiKey.isNotBlank()) header("Authorization", "Bearer $apiKey")
                    customHeaders.forEach { (key, value) -> header(key, value) }
                }
                .build()
            return execute(request)
        } finally {
            semaphore?.release()
        }
    }

    private suspend fun execute(request: Request): String = suspendCancellableCoroutine { continuation ->
        val call = SharedHttpClient.instance.newCall(request)
        continuation.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                continuation.resumeWith(Result.failure(e))
            }

            override fun onResponse(call: Call, response: Response) {
                continuation.resumeWith(runCatching {
                    response.use {
                        val body = it.body?.string().orEmpty()
                        if (!it.isSuccessful) {
                            val message = AudioTranscriptionProtocol.extractErrorMessage(body)
                            val detail = if (message == null) "" else ": $message"
                            throw IOException("HTTP ${it.code}$detail")
                        }
                        AudioTranscriptionProtocol.parseResponseBody(body)
                    }
                })
            }
        })
    }
}
