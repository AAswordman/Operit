package com.ai.assistance.operit.api.chat.llmprovider

import java.io.File
import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import org.json.JSONObject

/** Only explicit transcription URLs accept a multipart recording in place of a chat request. */
internal object AudioTranscriptionProtocol {
    fun isTranscriptionEndpoint(endpoint: String): Boolean {
        val path = endpoint.toHttpUrlOrNull()?.encodedPath ?: return false
        return path.trimEnd('/').endsWith("/audio/transcriptions", ignoreCase = true)
    }

    fun isSiliconFlowEndpoint(endpoint: String): Boolean =
        when (endpoint.toHttpUrlOrNull()?.host) {
            "api.siliconflow.cn", "api.siliconflow.com" -> true
            else -> false
        }

    private fun mediaTypeFor(file: File): MediaType {
        return when (file.extension.lowercase()) {
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "m4a" -> "audio/mp4"
            "aac" -> "audio/aac"
            "flac" -> "audio/flac"
            "ogg", "opus" -> "audio/ogg"
            "webm" -> "audio/webm"
            else -> "application/octet-stream"
        }.toMediaType()
    }

    fun buildSttRequestBody(
        endpoint: String,
        file: File,
        model: String,
        language: String?,
    ): RequestBody {
        // SiliconFlow only declares file and model. Keep both options for other STT profiles.
        if (isSiliconFlowEndpoint(endpoint) && isTranscriptionEndpoint(endpoint)) {
            return buildRequestBody(file, model)
        }
        return buildRequestBody(file, model, language, responseFormat = "json")
    }

    fun buildRequestBody(
        file: File,
        model: String,
        language: String? = null,
        responseFormat: String? = null,
    ): RequestBody {
        val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
        builder.addFormDataPart("file", file.name, file.asRequestBody(mediaTypeFor(file)))
        builder.addFormDataPart("model", model)
        if (!language.isNullOrBlank()) {
            builder.addFormDataPart("language", language)
        }
        if (!responseFormat.isNullOrBlank()) {
            builder.addFormDataPart("response_format", responseFormat)
        }
        return builder.build()
    }

    fun parseResponseBody(body: String): String {
        val text = JSONObject(body).opt("text")
        if (text !is String || text.isBlank()) {
            throw IOException("Missing transcription text")
        }
        return text.trim()
    }

    fun extractErrorMessage(body: String): String? {
        if (!body.trimStart().startsWith("{")) return null
        val json = try {
            JSONObject(body)
        } catch (_: org.json.JSONException) {
            return null
        }
        val error = json.optJSONObject("error")
        val message = if (error == null) json.opt("message") else error.opt("message")
        return (message as? String)?.takeIf { it.isNotBlank() }
    }
}
