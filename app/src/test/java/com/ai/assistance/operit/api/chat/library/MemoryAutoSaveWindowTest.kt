package com.ai.assistance.operit.api.chat.library

import com.ai.assistance.operit.data.model.MemoryAutoSaveCandidate
import com.ai.assistance.operit.data.model.MessageEntity
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MemoryAutoSaveWindowTest {
    private fun candidate(turn: Long) =
        MemoryAutoSaveCandidate(id = turn, chatId = "chat", triggerMessageTimestamp = turn * 10 + 9)

    private fun message(time: Long, sender: String) =
        MessageEntity(
            messageId = time,
            chatId = "chat",
            sender = sender,
            content = "$sender $time",
            timestamp = time,
            orderIndex = time.toInt()
        )

    private fun turn(number: Long) =
        listOf(message(number * 10, "user"), message(number * 10 + 1, "ai"))

    private suspend fun plan(turns: List<Long>, rows: List<MessageEntity>) =
        MemoryAutoSaveWindow.automatic(turns.map(::candidate)) { trigger ->
            rows.asReversed().filter { it.timestamp <= trigger }.take(MemoryAutoSaveWindow.MAX_MESSAGES_PER_BATCH)
        }

    @Test
    fun twentyBackloggedTurnsReachOneWindowWithoutDuplicatingContext() = runTest {
        val turns = (1L..20L).toList()
        val rows = turns.flatMap(::turn)
        val window = plan(turns, rows + turn(21)).single()
        assertEquals(turns, window.candidateIds)
        assertEquals(rows, window.messages)
    }

    @Test
    fun sparseTriggersReadEarlierHistoryAndExcludeMissingReplies() = runTest {
        val rows = (1L..30L).flatMap(::turn) + message(310, "user")
        val window = plan(listOf(1L, 30L, 31L), rows).single()
        assertEquals(listOf(1L, 30L), window.candidateIds)
        assertEquals(turn(1) + rows.dropLast(1).takeLast(10), window.messages)
    }

    @Test
    fun segmentedRepliesStayWithTheirPromptsAcrossBoundedWindows() = runTest {
        val turns = (1L..17L).toList()
        val rows = turns.flatMap { turn(it) + message(it * 10 + 2, "ai") }
        val windows = plan(turns, rows)
        assertEquals(2, windows.size)
        assertEquals(turns, windows.flatMap { it.candidateIds })
        assertEquals(rows, windows.flatMap { it.messages })
        for (window in windows) {
            assertTrue(window.messages.size <= MemoryAutoSaveWindow.MAX_MESSAGES_PER_BATCH)
            assertEquals("user", window.messages.first().sender)
        }
    }

    @Test
    fun selectionIncludesOnlyResolvedUserRowsEvenBeyondTenMessages() = runTest {
        val times = (1L..20L).toList()
        val candidates = times.map {
            MemoryAutoSaveCandidate(
                id = it,
                triggerMessageTimestamp = it,
                sourceType = MemoryAutoSaveCandidate.SOURCE_TYPE_SELECTED_USER_MESSAGE
            )
        }
        val window = MemoryAutoSaveWindow.selected(candidates) { timestamp ->
            when (timestamp) {
                3L -> null
                5L -> message(timestamp, "ai")
                else -> message(timestamp, "user")
            }
        }
        val resolved = times - setOf(3L, 5L)
        assertEquals(resolved, window.candidateIds)
        assertEquals(resolved, window.messages.map { it.timestamp })
    }
}
