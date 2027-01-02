package com.ai.assistance.operit.core.tools.system.shell

import com.ai.assistance.operit.core.tools.system.AndroidShellExecutor
import com.ai.assistance.operit.util.AppLogger
import kotlin.coroutines.AbstractCoroutineContextElement
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** One execute_shell call. Internal shell clients and interactive processes keep their own lifetimes. */
internal class ShellToolCommand : AbstractCoroutineContextElement(Key) {
    companion object Key : CoroutineContext.Key<ShellToolCommand> {
        private const val TIMEOUT_MS = 30_000L
        private val workers = CoroutineScope(Dispatchers.IO + SupervisorJob())
    }

    private val cancellation = Job()

    suspend fun execute(command: String): AndroidShellExecutor.CommandResult =
        withTimeoutOrNull(TIMEOUT_MS) {
            // Binder and pipe I/O can ignore interruption. The deadline must not join the worker.
            val worker = workers.async(this@ShellToolCommand) {
                AndroidShellExecutor.executeShellCommand(command)
            }
            try {
                worker.await()
            } finally {
                if (!isActive) {
                    worker.cancel()
                    cancellation.cancel()
                }
            }
        } ?: AndroidShellExecutor.CommandResult(false, "", "Command timed out after ${TIMEOUT_MS}ms", -1)

    suspend fun collectProcess(process: Process, allowNoMatch: Boolean): ShellExecutor.CommandResult {
        onCancel { process.destroyForcibly() }
        return coroutineScope {
            // Read both streams before waiting so a full pipe cannot stall the process.
            val stderr = async { process.errorStream.bufferedReader().use { it.readText() } }
            val stdout = process.inputStream.bufferedReader().use { it.readText() }
            val errorText = stderr.await()
            val exitCode = process.waitFor()
            ShellExecutor.CommandResult(
                exitCode == 0 || (allowNoMatch && exitCode == 1), stdout, errorText, exitCode
            )
        }
    }

    fun onCancel(stop: () -> Unit) {
        // Registration also fires for a process returned after its caller timed out.
        cancellation.invokeOnCompletion {
            workers.launch {
                runCatching(stop).onFailure { AppLogger.w("ShellToolCommand", "Failed to stop command", it) }
            }
        }
        cancellation.ensureActive()
    }
}
