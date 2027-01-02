package com.ai.assistance.operit.api.chat.library

import android.content.Context
import com.ai.assistance.operit.api.chat.EnhancedAIService
import com.ai.assistance.operit.api.chat.llmprovider.AIService
import com.ai.assistance.operit.core.tools.AIToolHandler
import com.ai.assistance.operit.data.dao.ChatContentDao
import com.ai.assistance.operit.data.db.AppDatabase
import com.ai.assistance.operit.data.model.FunctionType
import com.ai.assistance.operit.data.model.MemoryAutoSaveCandidate
import com.ai.assistance.operit.data.model.MemoryAutoSaveOutcome
import com.ai.assistance.operit.data.preferences.MemorySearchSettingsPreferences
import com.ai.assistance.operit.data.preferences.preferencesManager
import com.ai.assistance.operit.data.repository.MemoryAutoSaveCandidateRepository
import com.ai.assistance.operit.util.AppLogger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Runs the auto-save tick loop. The loop keeps running after a failed tick so a transient database
 * or service error cannot stop automatic memory saving for the rest of the process lifetime.
 * [CancellationException] is rethrown so structured cancellation still ends the loop.
 */
internal class MemoryAutoSavePollingLoop(
    private val tickIntervalMs: Long,
    private val onStart: suspend () -> Unit = {},
    private val onTick: suspend () -> Unit,
    private val onError: (Throwable) -> Unit
) {
    suspend fun run() {
        try {
            onStart()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onError(e)
        }
        while (currentCoroutineContext().isActive) {
            try {
                delay(tickIntervalMs)
                onTick()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                onError(e)
            }
        }
    }
}

internal class MemoryAutoSaveRunSummary {
    private var savedGroups = 0
    private var noMemoryGroups = 0
    private var failedGroups = 0

    fun recordSaved() {
        savedGroups += 1
    }

    fun recordNoMemory() {
        noMemoryGroups += 1
    }

    fun recordFailed() {
        failedGroups += 1
    }

    fun outcome(): MemoryAutoSaveOutcome =
        when {
            failedGroups > 0 -> MemoryAutoSaveOutcome.FAILED
            savedGroups > 0 -> MemoryAutoSaveOutcome.SAVED
            noMemoryGroups > 0 -> MemoryAutoSaveOutcome.NO_MEMORY_EXTRACTED
            else -> MemoryAutoSaveOutcome.IDLE
        }
}

class MemoryAutoSaveScheduler(
    private val context: Context,
    private val scope: CoroutineScope
) {
    companion object {
        private const val TAG = "MemoryAutoSaveScheduler"
        private const val LOOP_TICK_MS = 60 * 1000L
        const val DEFAULT_POLL_INTERVAL_MS =
            MemorySearchSettingsPreferences.DEFAULT_AUTO_SAVE_INTERVAL_MINUTES * 60 * 1000L
        private const val MAX_MESSAGES_PER_BATCH = 48
        private const val MAX_CANDIDATES_PER_RUN_PER_CHAT = 20
        private const val MIN_TOTAL_CANDIDATES_TO_EXTRACT = 5

        @Volatile
        private var instance: MemoryAutoSaveScheduler? = null

        fun getInstance(): MemoryAutoSaveScheduler? = instance
    }

    private val isRunning = AtomicBoolean(false)
    @Volatile
    private var loopJob: Job? = null
    private val nextRunAtMsByProfileId = ConcurrentHashMap<String, Long>()

    @Synchronized
    fun start() {
        if (loopJob?.isActive == true) return
        instance = this
        loopJob =
            scope.launch(Dispatchers.IO) {
                AppLogger.d(TAG, "长期记忆自动保存轮询器已启动")
                MemoryAutoSavePollingLoop(
                        tickIntervalMs = LOOP_TICK_MS,
                        onStart = { scan(recoverOnly = true) },
                        onTick = { runOnce() },
                        onError = { error ->
                            AppLogger.e(TAG, "长期记忆自动保存轮询异常，等待下一轮", error)
                        }
                    )
                    .run()
            }
    }

    fun getMinutesUntilNextRun(
        profileId: String,
        nowMs: Long = System.currentTimeMillis()
    ): Long {
        val target = getOrInitNextRunAtMs(profileId, nowMs)
        val remainingMs = (target - nowMs).coerceAtLeast(0L)
        return ((remainingMs + 60_000L - 1L) / 60_000L).coerceAtLeast(0L)
    }

    suspend fun runOnce() = scan(recoverOnly = false)

    // Startup and scheduled recovery share the same guard. A PROCESSING row must never be
    // reclaimed while another scan is still waiting for its model response.
    private suspend fun scan(recoverOnly: Boolean) {
        if (!isRunning.compareAndSet(false, true)) return
        try {
            val profileIds = preferencesManager.memorySpaceListFlow.first()
            for (profileId in profileIds) {
                currentCoroutineContext().ensureActive()
                try {
                    val repository = MemoryAutoSaveCandidateRepository(context, profileId)
                    val recovered = repository.recoverInterruptedCandidates()
                    val expired = repository.expireExhaustedCandidates()
                    if (recovered > 0 || expired > 0) {
                        AppLogger.w(TAG, "长期记忆候选恢复: profileId=$profileId, recovered=$recovered, expired=$expired")
                    }
                    if (!recoverOnly) processProfileCandidates(profileId, repository)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    AppLogger.e(TAG, "长期记忆自动保存处理记忆空间失败: profileId=$profileId", e)
                    try {
                        MemorySearchSettingsPreferences(context, profileId)
                            .saveLastAutoSaveOutcome(MemoryAutoSaveOutcome.FAILED)
                    } catch (error: CancellationException) {
                        throw error
                    } catch (error: Exception) {
                        AppLogger.e(TAG, "无法记录记忆空间自动保存状态: profileId=$profileId", error)
                    }
                }
            }
        } finally {
            isRunning.set(false)
        }
    }

    private suspend fun processProfileCandidates(
        profileId: String,
        repository: MemoryAutoSaveCandidateRepository
    ) {
        val nowMs = System.currentTimeMillis()
        val intervalMs = intervalMsForProfile(profileId)
        val nextRunAtMs = getOrInitNextRunAtMs(profileId, nowMs)
        if (nowMs < nextRunAtMs) {
            return
        }

        val allCandidates = repository.getPendingAndFailedCandidates()
        // A retry may be the only candidate left after other chats succeeded.
        val eligible = if (allCandidates.size < MIN_TOTAL_CANDIDATES_TO_EXTRACT) {
            allCandidates.filter { it.attemptCount > 0 }
        } else {
            allCandidates
        }
        val groupedCandidates = eligible.groupBy { it.chatId }.filterKeys { it.isNotBlank() }
        if (groupedCandidates.isNotEmpty()) {
            val summary = MemoryAutoSaveRunSummary()
            val toolHandler = AIToolHandler.getInstance(context)
            val chatContentDao = AppDatabase.getDatabase(context).chatContentDao()
            EnhancedAIService.acquireAIServiceForFunction(context, FunctionType.MEMORY).use { lease ->
                for ((chatId, candidates) in groupedCandidates) {
                    val batch = candidates.sortedWith(
                        compareBy<MemoryAutoSaveCandidate> { it.triggerMessageTimestamp }
                            .thenBy { it.createdAt.time }
                    ).take(MAX_CANDIDATES_PER_RUN_PER_CHAT)
                    val (selected, automatic) = batch.partition {
                        MemoryAutoSaveCandidate.isSelectedUserMessageSource(it.sourceType)
                    }
                    for (group in listOf(selected, automatic)) {
                        if (group.isEmpty()) continue
                        currentCoroutineContext().ensureActive()
                        processChatCandidateGroup(
                            profileId = profileId,
                            chatId = chatId,
                            candidates = group,
                            repository = repository,
                            chatContentDao = chatContentDao,
                            toolHandler = toolHandler,
                            memoryService = lease.service,
                            summary = summary
                        )
                    }
                }
            }
            MemorySearchSettingsPreferences(context, profileId).saveLastAutoSaveOutcome(summary.outcome())
        }
        scheduleNextRun(profileId, System.currentTimeMillis() + intervalMs)
    }

    private fun intervalMsForProfile(profileId: String): Long {
        val minutes = MemorySearchSettingsPreferences(context, profileId).loadAutoSaveIntervalMinutes()
        return minutes * 60_000L
    }

    private fun getOrInitNextRunAtMs(
        profileId: String,
        nowMs: Long = System.currentTimeMillis()
    ): Long {
        nextRunAtMsByProfileId[profileId]?.takeIf { it > 0L }?.let { return it }
        val preferences = MemorySearchSettingsPreferences(context, profileId)
        val persisted = preferences.loadNextAutoSaveRunAtMs().takeIf { it > 0L }
        val target = persisted ?: (nowMs + intervalMsForProfile(profileId))
        scheduleNextRun(profileId, target)
        return target
    }

    private fun scheduleNextRun(profileId: String, nextRunAtMs: Long) {
        val normalized = nextRunAtMs.coerceAtLeast(0L)
        nextRunAtMsByProfileId[profileId] = normalized
        MemorySearchSettingsPreferences(context, profileId).saveNextAutoSaveRunAtMs(normalized)
    }

    private suspend fun processChatCandidateGroup(
        profileId: String,
        chatId: String,
        candidates: List<MemoryAutoSaveCandidate>,
        repository: MemoryAutoSaveCandidateRepository,
        chatContentDao: ChatContentDao,
        toolHandler: AIToolHandler,
        memoryService: AIService,
        summary: MemoryAutoSaveRunSummary
    ) {
        val isSelectedUserBatch =
            candidates.all {
                MemoryAutoSaveCandidate.isSelectedUserMessageSource(it.sourceType)
            }
        val candidateIds = candidates.map { it.id }
        repository.markProcessing(candidateIds)

        try {
            val messages =
                if (isSelectedUserBatch) {
                    val selectedMessages =
                        withContext(Dispatchers.IO) {
                            candidates
                                .mapNotNull { candidate ->
                                    chatContentDao.getMessageByTimestamp(
                                        chatId = chatId,
                                        timestamp = candidate.triggerMessageTimestamp
                                    )?.toChatMessage()
                                }
                        }
                    selectedMessages
                        .filter { it.sender == "user" && it.content.isNotBlank() }
                        .sortedBy { it.timestamp }
                } else {
                    val latestTriggerTimestamp = candidates.maxOf { it.triggerMessageTimestamp }
                    withContext(Dispatchers.IO) {
                        chatContentDao.getMessagesForChatBeforeTimestampDesc(
                            chatId = chatId,
                            maxTimestamp = latestTriggerTimestamp,
                            limit = MAX_MESSAGES_PER_BATCH
                        )
                    }.asReversed().map { it.toChatMessage() }
                }

            // A missing source is not a successful empty model response. Keep it retryable.
            check(!isSelectedUserBatch || messages.size == candidates.size) {
                "Missing selected memory source message"
            }
            val conversationHistory = messages.mapNotNull { message ->
                when (message.sender) {
                    "user" -> "user" to message.content
                    "ai", "assistant" -> "assistant" to message.content
                    else -> null
                }
            }
            check(conversationHistory.any { it.first == "user" && it.second.isNotBlank() }) {
                "Missing user context for memory extraction"
            }

            val memoryContent =
                if (isSelectedUserBatch) {
                    conversationHistory
                        .filter { it.first == "user" }
                        .joinToString("\n\n") { it.second }
                        .trim()
                } else {
                    conversationHistory.lastOrNull { (role, content) ->
                        role == "assistant" && content.isNotBlank()
                    }?.second.orEmpty()
                }

            check(memoryContent.isNotBlank()) { "Missing memory source content" }

            val saveResult =
                MemoryLibrary.saveMemoryNow(
                    context = context,
                    toolHandler = toolHandler,
                    conversationHistory = conversationHistory,
                    content = memoryContent,
                    aiService = memoryService,
                    profileIdOverride = profileId
                )
            repository.deleteCandidates(candidateIds)
            when (saveResult) {
                MemoryLibrary.MemorySaveResult.SAVED -> {
                    summary.recordSaved()
                    AppLogger.d(
                        TAG,
                        "长期记忆候选已写入记忆库: profileId=$profileId, chatId=$chatId, candidates=${candidateIds.size}"
                    )
                }
                MemoryLibrary.MemorySaveResult.NO_MEMORY_EXTRACTED -> {
                    summary.recordNoMemory()
                    AppLogger.d(
                        TAG,
                        "长期记忆候选无需保存: profileId=$profileId, chatId=$chatId, candidates=${candidateIds.size}，模型未提取到需要保存的记忆"
                    )
                }
            }
        } catch (e: CancellationException) {
            try {
                repository.markPending(candidateIds)
            } catch (restoreError: Exception) {
                // Leave PROCESSING rows for recovery, preserving the original cancellation.
                e.addSuppressed(restoreError)
            }
            throw e
        } catch (e: Exception) {
            summary.recordFailed()
            AppLogger.e(TAG, "长期记忆候选处理失败: profileId=$profileId, chatId=$chatId", e)
            val deadLetterCount =
                repository.markFailed(candidateIds, e.message ?: e.javaClass.simpleName)
            if (deadLetterCount > 0) {
                AppLogger.w(
                    TAG,
                    "长期记忆候选达到重试上限，停止自动重试: profileId=$profileId, chatId=$chatId, deadLetter=$deadLetterCount"
                )
            }
        }
    }
}
