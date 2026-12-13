package com.ai.assistance.operit.util

/**
 * Returns a map whose string keys have a deterministic, case-insensitive order.
 *
 * The exact key is used as a tie-breaker so names that differ only by case remain distinct.
 * This is intended for data that becomes part of prompts, where unstable map iteration changes
 * the prompt prefix and invalidates provider-side prompt caches.
 */
internal fun <V> Map<String, V>.toStableNameOrderedMap(): Map<String, V> =
    entries
        .sortedWith(
            compareBy<Map.Entry<String, V>> { it.key.lowercase() }
                .thenBy { it.key }
        )
        .associate { entry -> entry.key to entry.value }
