package com.ai.assistance.operit.api.chat.llmprovider

import com.ai.assistance.operit.data.model.ModelConfigDefaults

internal object LlmRetryPolicy {
    const val DEFAULT_MAX_RETRIES = ModelConfigDefaults.DEFAULT_LLM_MAX_RETRIES
    private const val RETRY_BASE_DELAY_MS = 1_000L
    private const val RETRY_MAX_DELAY_MS = 16_000L

    // The initial request is separate. Imported settings use the same limits as the slider.
    fun retryLimit(configured: Int): Int = configured.coerceIn(ModelConfigDefaults.LLM_RETRY_RANGE)

    fun nextDelayMs(retryAttempt: Int): Long {
        val normalizedAttempt = retryAttempt.coerceAtLeast(1)
        val exponent = (normalizedAttempt - 1).coerceAtMost(4)
        return (RETRY_BASE_DELAY_MS * (1L shl exponent)).coerceAtMost(RETRY_MAX_DELAY_MS)
    }
}
