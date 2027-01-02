package com.ai.assistance.operit.api.chat.llmprovider

import java.io.File
import java.io.IOException
import okhttp3.RequestBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class AudioTranscriptionProtocolTest {
    @get:Rule val temp = TemporaryFolder()

    @Test
    fun detectsOnlyExplicitTranscriptionPaths() {
        assertTrue(AudioTranscriptionProtocol.isTranscriptionEndpoint(
            "https://api.siliconflow.cn/v1/audio/transcriptions"
        ))
        assertTrue(AudioTranscriptionProtocol.isTranscriptionEndpoint(
            "https://proxy.example/v1/Audio/Transcriptions/?api-version=1#fragment"
        ))
        assertFalse(AudioTranscriptionProtocol.isTranscriptionEndpoint(
            "https://api.siliconflow.cn/v1/chat/completions?next=/audio/transcriptions"
        ))
        assertFalse(AudioTranscriptionProtocol.isTranscriptionEndpoint("https://api.siliconflow.cn/v1"))
        assertFalse(AudioTranscriptionProtocol.isTranscriptionEndpoint(
            "https://proxy.example/v1/audio/transcriptions/jobs"
        ))
    }

    @Test
    fun fileTranscriptionUsesOnlyFileAndSelectedModel() {
        val file = createTempAudioFile("sample.mp3")
        val body = AudioTranscriptionProtocol.buildRequestBody(file, "FunAudioLLM/SenseVoiceSmall")
        assertTrue(body.contentType()?.toString()?.startsWith("multipart/form-data") == true)
        val raw = bodyAsText(body)
        assertEquals(listOf("file", "model"), multipartFieldNames(raw))
        assertTrue(raw.contains("filename=\"sample.mp3\""))
        assertTrue(raw.contains("Content-Type: audio/mpeg"))
        assertTrue(raw.contains("FunAudioLLM/SenseVoiceSmall"))
    }

    @Test
    fun officialSiliconFlowSttOmitsOptionalFields() {
        val file = createTempAudioFile("sample.wav")
        for (host in listOf("api.siliconflow.cn", "api.siliconflow.com")) {
            val body = AudioTranscriptionProtocol.buildSttRequestBody(
                "https://$host/v1/audio/transcriptions", file, "TeleAI/TeleSpeechASR", "zh"
            )
            val raw = bodyAsText(body)
            assertEquals(listOf("file", "model"), multipartFieldNames(raw))
            assertTrue(raw.contains("Content-Type: audio/wav"))
        }
    }

    @Test
    fun otherSttProfilesKeepLanguageAndJsonOptions() {
        val file = createTempAudioFile("sample.wav")
        val endpoint = "https://api.siliconflow.cn.proxy.example/v1/audio/transcriptions"
        val body = AudioTranscriptionProtocol.buildSttRequestBody(endpoint, file, "whisper-1", "ru")
        val raw = bodyAsText(body)
        assertEquals(listOf("file", "model", "language", "response_format"), multipartFieldNames(raw))
        assertTrue(raw.contains("\r\n\r\nru\r\n"))
        assertTrue(raw.contains("\r\n\r\njson\r\n"))
        val auto = AudioTranscriptionProtocol.buildSttRequestBody(endpoint, file, "whisper-1", null)
        assertEquals(listOf("file", "model", "response_format"), multipartFieldNames(bodyAsText(auto)))
    }

    @Test
    fun readsOnlyNonBlankTranscriptionText() {
        assertEquals(
            "Привет, мир!",
            AudioTranscriptionProtocol.parseResponseBody("""{"text":"Привет, мир!"}""")
        )
        for (body in listOf("{}", """{"text":null}""", """{"text":" "}""")) {
            assertThrows(IOException::class.java) { AudioTranscriptionProtocol.parseResponseBody(body) }
        }
    }

    @Test
    fun extractErrorMessage_readsSiliconFlowShape() {
        assertEquals(
            "Token is invalid.",
            AudioTranscriptionProtocol.extractErrorMessage(
                """{"code":30014,"data":null,"message":"Token is invalid."}"""
            )
        )
    }

    @Test
    fun extractErrorMessage_readsOpenAiShape() {
        assertEquals(
            "Invalid file format",
            AudioTranscriptionProtocol.extractErrorMessage(
                """{"error":{"message":"Invalid file format","type":"invalid_request_error"}}"""
            )
        )
    }

    @Test
    fun extractErrorMessage_returnsNullForEmptyBody() {
        assertNull(AudioTranscriptionProtocol.extractErrorMessage("  "))
    }

    private fun createTempAudioFile(name: String): File {
        val file = temp.newFile(name)
        file.writeBytes(byteArrayOf(0x49, 0x44, 0x33))
        return file
    }

    private fun bodyAsText(body: RequestBody): String {
        val buffer = Buffer()
        body.writeTo(buffer)
        return buffer.readUtf8()
    }

    private fun multipartFieldNames(rawBody: String): List<String> =
        Regex("""Content-Disposition: form-data; name="([^"]+)"""")
            .findAll(rawBody)
            .map { it.groupValues[1] }
            .toList()
}
