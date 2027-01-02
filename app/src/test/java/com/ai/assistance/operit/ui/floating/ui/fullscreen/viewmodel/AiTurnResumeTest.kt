package com.ai.assistance.operit.ui.floating.ui.fullscreen.viewmodel

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AiTurnResumeTest {
    @Test
    fun fastOrRejectedTurnDoesNotNeedAnObservedBusyState() = runTest {
        val idle = MutableStateFlow(false)
        val finished = Job().apply { complete() }
        awaitAiTurnFinished(finished, idle) {}
        awaitAiTurnFinished(null, idle) {}
    }

    @Test
    fun waitsForDispatchLastQueuedSentenceAndPlayback() = runTest {
        val turn = Job()
        val speaking = MutableStateFlow(false)
        val queued = CompletableDeferred<Unit>()
        var resumed = false
        val waiter = launch(start = CoroutineStart.UNDISPATCHED) {
            awaitAiTurnFinished(turn, speaking) {
                assertTrue(turn.isCompleted)
                queued.await()
            }
            resumed = true
        }
        assertFalse(resumed)
        turn.complete()
        yield()
        assertFalse(resumed)
        speaking.value = true
        queued.complete(Unit)
        yield()
        assertFalse(resumed)
        speaking.value = false
        waiter.join()
        assertTrue(resumed)
    }

    @Test
    fun leavingVoiceModeCancelsResumeDuringSpeech() = runTest {
        val speaking = MutableStateFlow(true)
        var resumed = false
        val waiter = launch(start = CoroutineStart.UNDISPATCHED) {
            awaitAiTurnFinished(null, speaking) {}
            resumed = true
        }
        waiter.cancelAndJoin()
        speaking.value = false
        assertFalse(resumed)
    }
}
