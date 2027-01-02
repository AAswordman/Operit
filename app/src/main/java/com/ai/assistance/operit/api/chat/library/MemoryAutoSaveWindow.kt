package com.ai.assistance.operit.api.chat.library

import com.ai.assistance.operit.data.model.MemoryAutoSaveCandidate
import com.ai.assistance.operit.data.model.MessageEntity

/** Candidates are ordered oldest first. Only IDs with source messages in this window can be acknowledged. */
internal data class MemoryAutoSaveWindow(
    val candidateIds: List<Long>,
    val messages: List<MessageEntity>
) {
    companion object {
        const val MAX_MESSAGES_PER_BATCH = 48

        suspend fun selected(
            candidates: List<MemoryAutoSaveCandidate>,
            readAt: suspend (Long) -> MessageEntity?
        ): MemoryAutoSaveWindow {
            val ids = mutableListOf<Long>()
            val messages = mutableListOf<MessageEntity>()
            for (candidate in candidates) {
                val message = readAt(candidate.triggerMessageTimestamp) ?: continue
                if (message.sender != "user" || message.content.isBlank()) continue
                ids += candidate.id
                messages += message
            }
            return MemoryAutoSaveWindow(ids, messages)
        }

        suspend fun automatic(
            candidates: List<MemoryAutoSaveCandidate>,
            readThroughDesc: suspend (Long) -> List<MessageEntity>
        ): List<MemoryAutoSaveWindow> {
            val windows = mutableListOf<MemoryAutoSaveWindow>()
            val ids = mutableListOf<Long>()
            val messages = mutableMapOf<Long, MessageEntity>()
            var context = emptyList<MessageEntity>()

            fun emitWindow() {
                if (ids.isEmpty()) return
                // Source turns take precedence over extra context when the window is full.
                for (message in context) {
                    if (messages.size == MAX_MESSAGES_PER_BATCH) break
                    messages[message.messageId] = message
                }
                windows += MemoryAutoSaveWindow(ids.reversed(), messages.values.sortedBy { it.timestamp })
                ids.clear()
                messages.clear()
            }

            var history = emptyList<MessageEntity>()
            for (index in candidates.indices.reversed()) {
                val candidate = candidates[index]
                // Completion time is an inclusive upper bound, not the timestamp of the AI row.
                // Reuse a bounded read only while it still covers the prompting user message.
                val trigger = candidate.triggerMessageTimestamp
                if (history.none { it.timestamp <= trigger && it.sender == "user" }) {
                    history = readThroughDesc(trigger).filter {
                        it.sender == "user" || it.sender == "ai" || it.sender == "assistant"
                    }
                }
                val recent = history.dropWhile { it.timestamp > trigger }
                val user = recent.firstOrNull { it.sender == "user" } ?: continue
                if (user.content.isBlank()) continue

                // A single reply can be stored as multiple AI messages. Include every segment
                // after the previous completion and keep its prompting user in the same window.
                val previous = candidates.getOrNull(index - 1)
                val replies = recent.takeWhile {
                    it.sender != "user" && (previous == null || it.timestamp > previous.triggerMessageTimestamp)
                }
                if (replies.isEmpty() || replies.first().content.isBlank()) continue
                val turn = replies + user
                val additional = turn.count { it.messageId !in messages }
                if (messages.size + additional > MAX_MESSAGES_PER_BATCH) emitWindow()
                if (ids.isEmpty()) {
                    context = recent.take(MemoryLibrary.DEFAULT_ANALYSIS_HISTORY_MESSAGE_COUNT)
                }
                for (message in turn) messages[message.messageId] = message
                ids += candidate.id
            }
            emitWindow()
            return windows.reversed()
        }
    }
}
