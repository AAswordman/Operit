package com.ai.assistance.operit.api.chat.llmprovider

import android.content.Context
import com.ai.assistance.operit.core.auth.OAuthLoginRequired
import org.mockito.kotlin.mock
import com.ai.assistance.operit.data.model.ModelConfigData
import com.ai.assistance.operit.plugins.toolpkg.ToolPkgAiProviderRegistration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ToolPkgJsAiProviderServiceOAuthTest {
    private fun createService(
        basePayloadError: Throwable
    ): Pair<ToolPkgJsAiProviderService, MutableList<String>> {
        val invoked = mutableListOf<String>()
        val service = ToolPkgJsAiProviderService(
            config = ModelConfigData(id = "cfg-1", name = "OAuth Test"),
            provider = ToolPkgAiProviderRegistration(
                containerPackageName = "com.example.oauth",
                providerId = "oauth-test",
                displayName = "OAuth Test",
                description = "Test provider",
                listModelsFunctionName = "listModels",
                sendMessageFunctionName = "sendMessage",
                testConnectionFunctionName = "testConnection",
                calculateInputTokensFunctionName = "calculateInputTokens",
            )
        )
        service.basePayloadBuilderOverride = { throw basePayloadError }
        service.mainHookRunnerOverride = ToolPkgMainHookRunner { _, _, event, _, _, _, _, _, _ ->
            invoked.add(event)
            Result.success(null)
        }
        return service to invoked
    }

    @Test
    fun sendMessageReportsOAuthLoginRequiredAndRethrowsWithoutInvokingHook() = runBlocking {
        val (service, invoked) = createService(OAuthLoginRequired())
        val reportedErrors = mutableListOf<String>()
        var thrown: Throwable? = null

        val stream = service.sendMessage(
            context = dummyContext(),
            chatHistory = emptyList(),
            modelParameters = emptyList(),
            enableThinking = false,
            stream = true,
            availableTools = null,
            preserveThinkInHistory = false,
            onTokensUpdated = { _, _, _ -> },
            onUsageReported = null,
            onNonFatalError = { reportedErrors.add(it) },
            enableRetry = false,
            recordTokenUsage = false,
            onUsageFinalized = null,
        )

        try {
            stream.collect { }
        } catch (error: Throwable) {
            thrown = error
        }

        assertTrue("Expected OAuthLoginRequired to be rethrown", thrown is OAuthLoginRequired)
        assertEquals(listOf("Sign in to this provider in model settings"), reportedErrors)
        assertTrue("Hook runner must not be invoked when unauthenticated", invoked.isEmpty())
    }

    @Test
    fun sendMessageRethrowsCancellationWithoutReportingError() = runBlocking {
        val (service, invoked) = createService(CancellationException("cancelled"))
        val reportedErrors = mutableListOf<String>()
        var thrown: Throwable? = null

        val stream = service.sendMessage(
            context = dummyContext(),
            chatHistory = emptyList(),
            modelParameters = emptyList(),
            enableThinking = false,
            stream = true,
            availableTools = null,
            preserveThinkInHistory = false,
            onTokensUpdated = { _, _, _ -> },
            onUsageReported = null,
            onNonFatalError = { reportedErrors.add(it) },
            enableRetry = false,
            recordTokenUsage = false,
            onUsageFinalized = null,
        )

        try {
            stream.collect { }
        } catch (error: Throwable) {
            thrown = error
        }

        assertTrue("Expected CancellationException to be rethrown", thrown is CancellationException)
        assertTrue("Cancellation must not report a non-fatal error", reportedErrors.isEmpty())
        assertTrue("Hook runner must not be invoked on cancellation", invoked.isEmpty())
    }

    @Test
    fun testConnectionReturnsFailureForOAuthLoginRequired() = runBlocking {
        val (service, invoked) = createService(OAuthLoginRequired())
        val result = service.testConnection(dummyContext())
        assertFalse(result.isSuccess)
        assertTrue(result.exceptionOrNull() is OAuthLoginRequired)
        assertTrue(invoked.isEmpty())
    }

    private fun dummyContext(): Context = mock()
}
