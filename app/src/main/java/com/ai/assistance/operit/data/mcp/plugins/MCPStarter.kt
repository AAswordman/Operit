package com.ai.assistance.operit.data.mcp.plugins

import android.content.Context
import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.R
import com.ai.assistance.operit.core.tools.mcp.MCPManager
import com.ai.assistance.operit.core.tools.mcp.McpRuntimeDescriptor
import com.ai.assistance.operit.data.mcp.MCPLocalServer
import com.ai.assistance.operit.data.mcp.MCPRepository
import com.ai.assistance.operit.data.mcp.McpStdioConfigResolver
import com.ai.assistance.operit.core.tools.system.Terminal
import com.google.gson.Gson
import com.google.gson.JsonParser
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withTimeoutOrNull

/**
 * MCP Plugin Starter
 *
 * Coordinates local bridge-backed stdio plugins and Kotlin SDK remote plugins.
 */
class MCPStarter(private val context: Context) {
    companion object {
        private const val TAG = "MCPStarter"
        private const val PNPM_CHECK_TIMEOUT_MS = 30_000L

        internal fun resolveBatchInitStatus(
            successCount: Int,
            totalCount: Int
        ): PluginInitStatus =
            if (successCount == totalCount) {
                PluginInitStatus.SUCCESS
            } else {
                PluginInitStatus.PARTIAL_SUCCESS
            }

        internal fun shouldAttemptPlugin(pluginType: String?, localBridgeReady: Boolean): Boolean =
            pluginType != "local" || localBridgeReady

        internal fun isMcpServiceAlreadyStopped(errorMessage: String?): Boolean =
            errorMessage?.contains("not registered", ignoreCase = true) == true
    }

    // Coroutine scope for async operations
    private val starterDispatcher = Dispatchers.IO.limitedParallelism(6)
    private val starterScope = CoroutineScope(starterDispatcher + SupervisorJob())
    private val terminal = Terminal.getInstance(context)
    private val pnpmCheckMutex = Mutex()
    private var pnpmInstalled: Boolean? = null

    /** Plugin initialization status enum */
    enum class PluginInitStatus {
        SUCCESS,
        PARTIAL_SUCCESS,
        TERMINAL_SERVICE_UNAVAILABLE,
        NODEJS_MISSING,
        BRIDGE_FAILED,
        OTHER_ERROR
    }

    /** Plugin start progress listener interface */
    interface PluginStartProgressListener {
        fun onPluginStarting(pluginId: String, index: Int, total: Int) {}
        fun onPluginRegistered(pluginId: String, serviceName: String, success: Boolean) {}
        /**
         * @param failureDetail concrete reason when [success] is false; the loading screen shows
         *     it instead of the bare "verification failed" label.
         */
        fun onPluginStarted(
            pluginId: String,
            success: Boolean,
            index: Int,
            total: Int,
            failureDetail: String? = null
        ) {}
        fun onPluginLog(pluginId: String, message: String) {}
        fun onAllPluginsStarted(
            successCount: Int,
            totalCount: Int,
            status: PluginInitStatus = PluginInitStatus.SUCCESS
        ) {
        }

        fun onAllPluginsVerified(verificationResults: List<VerificationResult>) {}
    }

    /** Get or create shared session */
    private suspend fun getOrCreateSharedSession(): String? {
        return MCPSharedSession.getOrCreateSharedSession(context)
    }

    /** Check if pnpm is installed in terminal. Only a successful probe is cached. */
    private suspend fun isPnpmInstalled(): Boolean =
        withTimeoutOrNull(PNPM_CHECK_TIMEOUT_MS) {
            pnpmCheckMutex.withLock {
                if (pnpmInstalled == true) return@withLock true

                try {
                    val sessionId = getOrCreateSharedSession() ?: return@withLock false
                    val result = terminal.executeCommand(
                        sessionId,
                        "command -v pnpm >/dev/null 2>&1 && printf 'OPERIT_PNPM_FOUND'"
                    )
                    val installed = result?.contains("OPERIT_PNPM_FOUND") == true
                    if (installed) {
                        pnpmInstalled = true
                    }
                    installed
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    AppLogger.e(TAG, "Error checking pnpm installation: ${e.message}", e)
                    false
                }
            }
        } ?: false

    /** Check if terminal service is connected and initialized */
    private suspend fun isTerminalServiceConnected(): Boolean {
        if (terminal.isConnected()) return true
        return terminal.initialize()
    }

    /**
     * True when bringing these local plugins up needs pnpm.
     *
     * Only two cases need it: `npx` services, which the spawn helper rewrites to `pnpm dlx`,
     * and app-managed plugins whose files still have to be deployed with `pnpm install`.
     * The bridge itself is a bundled JS file that runs on plain node. Gating every local plugin
     * on pnpm blocked plain `node`/`sh` services that work in the terminal without it.
     */
    private suspend fun requiresPnpmForPlugins(pluginIds: List<String>): Boolean {
        val mcpLocalServer = MCPLocalServer.getInstance(context)
        return pluginIds.any { pluginId ->
            val serverConfig = mcpLocalServer.getMCPServer(pluginId) ?: return@any false
            McpStdioConfigResolver.commandName(serverConfig.command) == "npx" ||
                (
                    McpStdioConfigResolver.requiresAppManagedInstallation(
                        command = serverConfig.command,
                        args = serverConfig.args.orEmpty(),
                        cwd = serverConfig.cwd
                    ) && !mcpLocalServer.isPluginRuntimeReady(pluginId)
                )
        }
    }

    /** Maps a failed bridge initialization to the status the loading UI reports. */
    private suspend fun bridgeFailureStatus(pluginIds: List<String>): PluginInitStatus {
        if (!isTerminalServiceConnected()) {
            return PluginInitStatus.TERMINAL_SERVICE_UNAVAILABLE
        }
        if (requiresPnpmForPlugins(pluginIds) && !isPnpmInstalled()) {
            return PluginInitStatus.NODEJS_MISSING
        }
        return PluginInitStatus.BRIDGE_FAILED
    }

    /** Initialize and start the bridge */
    private suspend fun initBridge(requirePnpm: Boolean): Boolean {
        // 检查 bridge 是否已经在运行
        val bridge = MCPBridge.getInstance(context)
        val listResult = bridge.listMcpServices()
        if (listResult != null && listResult.optBoolean("success", false)) {
            AppLogger.d(TAG, "Bridge is already running.")
            return true
        }

        // Bridge 未运行，需要启动
        AppLogger.d(TAG, "Bridge is not running, starting fresh...")

        // Check if terminal service is available
        if (!isTerminalServiceConnected()) {
            AppLogger.e(TAG, "Terminal service is not connected. Please start it first.")
            return false
        }

        // Check if pnpm is installed, only when the requested plugins actually need it
        if (requirePnpm && !isPnpmInstalled()) {
            AppLogger.e(TAG, "pnpm is not installed in terminal. Please install pnpm first.")
            return false
        }

        // Get shared session for deployment and starting
        val sessionId = getOrCreateSharedSession()
        if (sessionId == null) {
            AppLogger.e(TAG, "Failed to get shared session for bridge initialization")
            return false
        }

        // Deploy bridge to terminal
        if (!MCPBridge.deployBridge(context, sessionId)) {
            AppLogger.e(TAG, "Failed to deploy bridge")
            return false
        }

        // Start bridge
        if (!MCPBridge.startBridge(
                context = context,
                sessionId = null // Use a dedicated session for the bridge server
            )
        ) {
            AppLogger.e(TAG, "Failed to start bridge")
            return false
        }

        return true
    }

    /** Start a plugin using the bridge */
    suspend fun startPlugin(pluginId: String, statusCallback: (StartStatus) -> Unit): Boolean {
        return startPluginInternal(pluginId, statusCallback, initBridgeFirst = true)
    }

    /**
     * Stop one plugin immediately and remove its tools from the AI runtime.
     * Local services are unregistered through the bridge, which terminates their child process.
     * Remote services only need their Kotlin SDK session and registered tools removed.
     */
    suspend fun stopPlugin(pluginId: String): Boolean {
        val mcpLocalServer = MCPLocalServer.getInstance(context)
        val mcpRepository = MCPRepository(context)
        mcpRepository.refreshPluginList()

        val pluginInfo = mcpRepository.getInstalledPluginInfo(pluginId) ?: run {
            AppLogger.w(TAG, "Cannot stop MCP plugin without metadata: $pluginId")
            return false
        }

        var stopConfirmed = true
        var failureDetail: String? = null

        try {
            if (pluginInfo.type == "local") {
                val serviceName = extractServerNameFromConfig(mcpLocalServer.getPluginConfig(pluginId))
                    ?: pluginInfo.name.replace(" ", "_").lowercase()
                        .ifEmpty { pluginId.split("/").last().lowercase() }
                val bridge = MCPBridge.getInstance(context)
                val serviceStatus = bridge.listMcpServices(serviceName)

                if (serviceStatus == null) {
                    stopConfirmed = false
                    failureDetail = "MCP bridge is unavailable; stop could not be confirmed for $pluginId"
                } else if (serviceStatus.optBoolean("success", false)) {
                    val unregisterResult = bridge.unregisterMcpService(serviceName)
                    if (unregisterResult?.optBoolean("success", false) != true) {
                        val errorMessage = unregisterResult
                            ?.optJSONObject("error")
                            ?.optString("message")
                            ?.takeIf { it.isNotBlank() }
                        if (!isMcpServiceAlreadyStopped(errorMessage)) {
                            stopConfirmed = false
                            failureDetail = errorMessage ?: "Failed to stop local MCP service: $serviceName"
                        }
                    }
                } else {
                    val errorMessage = serviceStatus
                        .optJSONObject("error")
                        ?.optString("message")
                        ?.takeIf { it.isNotBlank() }
                    if (!isMcpServiceAlreadyStopped(errorMessage)) {
                        stopConfirmed = false
                        failureDetail = errorMessage ?: "Failed to inspect local MCP service: $serviceName"
                    }
                }
            } else if (pluginInfo.type != "remote") {
                stopConfirmed = false
                failureDetail = "Unsupported MCP plugin type: ${pluginInfo.type}"
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            stopConfirmed = false
            failureDetail = e.message?.takeIf { it.isNotBlank() }
                ?: "Failed to stop MCP plugin: $pluginId"
            AppLogger.e(TAG, "Failed to stop MCP plugin '$pluginId'", e)
        }

        // Always detach the plugin from the AI runtime, even when the local bridge is
        // unreachable. The return value still reports whether process termination was confirmed.
        mcpRepository.unregisterToolsForPlugins(listOf(pluginId))
        mcpLocalServer.updateServerStatus(
            serverId = pluginId,
            errorMessage = if (stopConfirmed) "" else failureDetail,
            lastStopTime = if (stopConfirmed) System.currentTimeMillis() else null
        )

        if (!stopConfirmed) {
            AppLogger.w(TAG, "MCP plugin '$pluginId' runtime detached but stop was not confirmed: $failureDetail")
        }
        return stopConfirmed
    }

    private fun summarizeEnvKeys(env: Map<String, String>?): String {
        val keys = env?.keys
            ?.mapNotNull { it.trim().takeIf { trimmed -> trimmed.isNotEmpty() } }
            ?.sorted()
            .orEmpty()
        return if (keys.isEmpty()) "(none)" else keys.joinToString(", ")
    }

    /** Internal plugin start logic */
    private suspend fun startPluginInternal(
        pluginId: String,
        statusCallback: (StartStatus) -> Unit,
        initBridgeFirst: Boolean
    ): Boolean {
        try {
            val mcpLocalServer = MCPLocalServer.getInstance(context)
            val mcpRepository = MCPRepository(context)
            AppLogger.d(TAG, "Refreshing MCP config before starting plugin: $pluginId")
            mcpRepository.refreshPluginList()

            val pluginInfo = mcpRepository.getInstalledPluginInfo(pluginId)
            if (pluginInfo == null) {
                statusCallback(StartStatus.Error("Plugin info not found: $pluginId"))
                return false
            }

            val serviceType = pluginInfo.type
            val mcpManager = MCPManager.getInstance(context)

            // For local plugins, ensure the runtime workspace exists before spawn
            if (serviceType == "local") {
                val isRuntimeReady = mcpLocalServer.isPluginRuntimeReady(pluginId)
                if (!isRuntimeReady) {
                    // 自动准备运行目录
                    statusCallback(StartStatus.InProgress(context.getString(R.string.plugin_deploying, pluginId)))
                    AppLogger.d(TAG, "插件 $pluginId 运行目录未就绪，开始自动部署")

                    val pluginPath = mcpRepository.getInstalledPluginPath(pluginId)

                    if (pluginPath == null) {
                        statusCallback(StartStatus.Error(context.getString(R.string.plugin_cannot_get_path, pluginId)))
                        return false
                    }

                    // 使用MCPDeployer自动部署
                    val deployer = MCPDeployer(context)

                    // 对于虚拟路径（npx/uvx/uv 插件），直接使用空命令列表
                    val deployCommands = if (pluginPath.startsWith("virtual://")) {
                        emptyList()
                    } else {
                        deployer.getDeployCommands(pluginId, pluginPath)
                    }

                    // 只有非虚拟路径且命令为空时才报错
                    if (deployCommands.isEmpty() && !pluginPath.startsWith("virtual://")) {
                        statusCallback(StartStatus.Error(context.getString(R.string.plugin_cannot_determine_deploy, pluginId)))
                        return false
                    }

                    // 执行部署
                    var deploySuccess = false
                    var deployFailureMessage: String? = null
                    deployer.deployPluginWithCommands(
                        pluginId = pluginId,
                        pluginPath = pluginPath,
                        customCommands = deployCommands,
                        environmentVariables = emptyMap(),
                        statusCallback = { deployStatus ->
                            when (deployStatus) {
                                is MCPDeployer.DeploymentStatus.Success -> {
                                    deploySuccess = true
                                    statusCallback(StartStatus.InProgress(context.getString(R.string.plugin_deploy_success, pluginId)))
                                }

                                is MCPDeployer.DeploymentStatus.Error -> {
                                    deployFailureMessage = deployStatus.message
                                    statusCallback(StartStatus.Error(context.getString(R.string.plugin_deploy_failed, deployStatus.message)))
                                }

                                is MCPDeployer.DeploymentStatus.InProgress -> {
                                    statusCallback(StartStatus.InProgress(deployStatus.message))
                                }

                                else -> {}
                            }
                        }
                    )

                    if (!deploySuccess) {
                        statusCallback(
                            StartStatus.Error(
                                deployFailureMessage
                                    ?: context.getString(R.string.plugin_deploy_error, pluginId)
                            )
                        )
                        return false
                    }

                    statusCallback(StartStatus.InProgress(context.getString(R.string.plugin_deploy_complete, pluginId)))
                }
            }

            // Check if plugin is enabled by the user
            val isEnabled = mcpLocalServer.isServerEnabled(pluginId) // 从配置读取
            if (!isEnabled) {
                statusCallback(StartStatus.Error("Plugin not enabled by user: $pluginId"))
                return false
            }

            statusCallback(StartStatus.InProgress("Starting plugin: $pluginId"))

            val serverName = pluginInfo.name.replace(" ", "_").lowercase()
                .ifEmpty { pluginId.split("/").last().lowercase() }

            if (serviceType == "remote") {
                val descriptor = McpRuntimeDescriptor.Remote(
                    endpoint = requireNotNull(pluginInfo.endpoint) {
                        "Remote service is missing endpoint: $pluginId"
                    },
                    connectionType = requireNotNull(pluginInfo.connectionType) {
                        "Remote service is missing connection type: $pluginId"
                    },
                    bearerToken = pluginInfo.bearerToken,
                    headers = pluginInfo.headers.orEmpty()
                )
                mcpManager.registerRuntime(pluginId, descriptor)

                val session = mcpManager.getOrCreateSession(pluginId)
                if (session == null) {
                    val failureDetail = mcpManager.getLastConnectionFailureReason(pluginId)
                        ?: "Failed to connect to remote MCP service: $pluginId"
                    mcpLocalServer.updateServerStatus(
                        serverId = pluginId,
                        errorMessage = failureDetail,
                        lastStopTime = System.currentTimeMillis()
                    )
                    statusCallback(StartStatus.Error(failureDetail))
                    return false
                }

                mcpRepository.registerToolsForPlugin(pluginId)
                mcpLocalServer.updateServerStatus(
                    serverId = pluginId,
                    errorMessage = "",
                    lastStartTime = System.currentTimeMillis()
                )
                statusCallback(StartStatus.Success("Remote service $pluginId connected successfully"))
                return true
            }

            // --- Existing logic for local plugins ---
            val pluginConfig = mcpLocalServer.getPluginConfig(pluginId)
            val config = parseConfigJson(pluginConfig)
            val extractedServerName =
                extractServerNameFromConfig(pluginConfig) ?: serverName

            // Get server command and args
            val serverConfig = config?.mcpServers?.get(extractedServerName)
            if (serverConfig == null) {
                statusCallback(StartStatus.Error("Invalid plugin config: $pluginId"))
                return false
            }

            AppLogger.d(
                TAG,
                "Local plugin $pluginId loaded env keys: ${summarizeEnvKeys(serverConfig.env)}"
            )

            val bridge = MCPBridge.getInstance(context)
            val serviceStatus = bridge.listMcpServices(extractedServerName)
            if (serviceStatus?.optJSONObject("result")?.optBoolean("active", false) == true) {
                mcpManager.registerRuntime(
                    pluginId,
                    McpRuntimeDescriptor.Local(extractedServerName)
                )
                if (mcpManager.getOrCreateSession(pluginId) == null) {
                    val failureDetail = mcpManager.getLastConnectionFailureReason(pluginId)
                        ?: "Local MCP service is active but its session is unavailable: $pluginId"
                    mcpLocalServer.updateServerStatus(
                        serverId = pluginId,
                        errorMessage = failureDetail,
                        lastStopTime = System.currentTimeMillis()
                    )
                    statusCallback(StartStatus.Error(failureDetail))
                    return false
                }
                mcpRepository.registerToolsForPlugin(pluginId)
                mcpLocalServer.updateServerStatus(
                    serverId = pluginId,
                    errorMessage = "",
                    lastStartTime = System.currentTimeMillis()
                )
                statusCallback(StartStatus.Success("Plugin $pluginId is already running"))
                return true
            }

            // Initialize bridge only if requested (for single plugin start)
            if (initBridgeFirst) {
                val requirePnpm = requiresPnpmForPlugins(listOf(pluginId))
                if (!initBridge(requirePnpm)) {
                    when {
                        !isTerminalServiceConnected() -> {
                            statusCallback(StartStatus.TerminalServiceUnavailable(context.getString(R.string.plugin_terminal_service_unavailable)))
                        }

                        requirePnpm && !isPnpmInstalled() -> {
                            statusCallback(StartStatus.PnpmMissing(context.getString(R.string.plugin_pnpm_missing)))
                        }

                        else -> {
                            statusCallback(StartStatus.Error("Failed to initialize bridge"))
                        }
                    }
                    return false
                }
            }

            statusCallback(StartStatus.InProgress("Starting plugin via bridge..."))

            // Honor an explicit cwd from mcpServers; fall back to the app-managed plugin
            // directory only for configs that Operit installs itself.
            val workingDirectory =
                McpStdioConfigResolver.resolveWorkingDirectory(
                    configuredCwd = serverConfig.cwd,
                    pluginId = pluginId,
                    command = serverConfig.command,
                    args = serverConfig.args ?: emptyList()
                )

            // Register MCP service
            val registerResult =
                bridge.registerMcpService(
                    name = extractedServerName,
                    command = serverConfig.command,
                    args = serverConfig.args ?: emptyList(),
                    description = "MCP Server: $pluginId",
                    env = serverConfig.env ?: emptyMap(),
                    cwd = workingDirectory
                )

            if (registerResult == null || !registerResult.optBoolean("success", false)) {
                statusCallback(StartStatus.Error("Failed to register MCP service"))
                return false
            }

            mcpManager.registerRuntime(pluginId, McpRuntimeDescriptor.Local(extractedServerName))
            if (mcpManager.getOrCreateSession(pluginId) != null) {
                mcpRepository.registerToolsForPlugin(pluginId)
                mcpLocalServer.updateServerStatus(
                    serverId = pluginId,
                    errorMessage = "",
                    lastStartTime = System.currentTimeMillis()
                )
                statusCallback(StartStatus.Success("Service $pluginId started successfully"))
                return true
            }

            val failureDetail = mcpManager.getLastConnectionFailureReason(pluginId)
                ?: "Service $pluginId started but is not active"
            mcpLocalServer.updateServerStatus(
                serverId = pluginId,
                errorMessage = failureDetail,
                lastStopTime = System.currentTimeMillis()
            )
            statusCallback(StartStatus.Error(failureDetail))
            return false
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "Error starting plugin", e)
            statusCallback(StartStatus.Error("Start error: ${e.message}"))
            return false
        }
    }

    /** Start all deployed plugins */
    fun startAllDeployedPlugins(
        progressListener: PluginStartProgressListener = object : PluginStartProgressListener {}
    ) {
        starterScope.launch {
            try {
                val mcpRepository = MCPRepository(context)
                val mcpLocalServer = MCPLocalServer.getInstance(context)
                val bridge = MCPBridge.getInstance(context)
                AppLogger.d(TAG, "Refreshing MCP config before batch startup")
                mcpRepository.refreshPluginList()

                // Get all installed plugins and partition into enabled and disabled
                val allInstalledPlugins = mcpRepository.installedPluginIds.first()
                val (pluginsToStart, disabledPlugins) = allInstalledPlugins.partition { pluginId ->
                    mcpLocalServer.isServerEnabled(pluginId)
                }

                mcpRepository.unregisterToolsForPlugins(disabledPlugins)
                disabledPlugins.forEach { pluginId ->
                    try {
                        val pluginInfo = mcpRepository.getInstalledPluginInfo(pluginId) ?: return@forEach
                        if (pluginInfo.type != "local") return@forEach

                        val pluginConfig = mcpLocalServer.getPluginConfig(pluginId)
                        val serviceName = extractServerNameFromConfig(pluginConfig)
                            ?: pluginInfo.name.replace(" ", "_").lowercase()
                                .ifEmpty { pluginId.split("/").last().lowercase() }
                        bridge.unregisterMcpService(serviceName)
                    } catch (e: Exception) {
                        AppLogger.e(TAG, "Failed to unregister disabled local plugin '$pluginId'", e)
                    }
                }

                if (pluginsToStart.isEmpty()) {
                    progressListener.onAllPluginsStarted(0, 0, PluginInitStatus.SUCCESS)
                    return@launch
                }

                val localPluginIds = pluginsToStart.filter { pluginId ->
                    mcpRepository.getInstalledPluginInfo(pluginId)?.type == "local"
                }
                // The bridge itself runs on node and does not require pnpm. Keep pnpm checks
                // inside each plugin's deployment/start path so one npx plugin cannot block
                // unrelated local node/sh plugins or remote MCP services.
                val localBridgeFailureDetail = if (localPluginIds.isEmpty()) {
                    null
                } else {
                    try {
                        if (initBridge(requirePnpm = false)) {
                            null
                        } else {
                            context.getString(R.string.plugin_bridge_failed)
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        AppLogger.e(TAG, "Failed to initialize the MCP bridge for local plugins", e)
                        e.message?.takeIf { it.isNotBlank() }
                            ?: context.getString(R.string.plugin_bridge_failed)
                    }
                }
                if (localBridgeFailureDetail != null) {
                    AppLogger.e(
                        TAG,
                        "Local MCP plugins will be marked failed while remote plugins continue: $localBridgeFailureDetail"
                    )
                }

                // 将注册与处理串联到同一个插件任务中，避免“全部先转 loading，再同时完成”的体验
                val allVerificationResults = mutableListOf<VerificationResult>()
                val batchSize = 4
                val semaphore = Semaphore(batchSize)
                var pluginsProcessingStartedCount = 0
                var pluginsProcessedCount = 0
                val totalPluginsToProcess = pluginsToStart.size

                val jobs =
                    pluginsToStart.map { pluginId ->
                        async {
                            var serviceNameForFailure = pluginId

                            suspend fun reportPluginFailure(detail: String) {
                                val failureDetail = detail.takeIf { it.isNotBlank() }
                                    ?: "Plugin startup failed: $pluginId"
                                AppLogger.e(TAG, "Failed to start MCP plugin '$pluginId': $failureDetail")

                                synchronized(allVerificationResults) {
                                    allVerificationResults.add(
                                        VerificationResult(
                                            pluginId = pluginId,
                                            serviceName = serviceNameForFailure,
                                            isResponding = false,
                                            responseTime = 0,
                                            details = failureDetail
                                        )
                                    )
                                }
                                mcpLocalServer.updateServerStatus(
                                    serverId = pluginId,
                                    errorMessage = failureDetail,
                                    lastStopTime = System.currentTimeMillis()
                                )

                                val currentIndex = synchronized(this@MCPStarter) {
                                    pluginsProcessedCount++
                                    pluginsProcessedCount
                                }
                                progressListener.onPluginLog(pluginId, failureDetail)
                                progressListener.onPluginStarted(
                                    pluginId,
                                    false,
                                    currentIndex,
                                    totalPluginsToProcess,
                                    failureDetail
                                )
                            }

                            try {
                                val pluginType = mcpRepository.getInstalledPluginInfo(pluginId)?.type
                                val localBridgeReady = localBridgeFailureDetail == null
                                if (!shouldAttemptPlugin(pluginType, localBridgeReady)) {
                                    reportPluginFailure(requireNotNull(localBridgeFailureDetail))
                                    return@async
                                }

                                val registration = registerPlugin(pluginId, progressListener)
                                val serviceName = registration.serviceName
                                if (serviceName == null) {
                                    progressListener.onPluginRegistered(pluginId, "", false)
                                    reportPluginFailure(
                                        registration.failureDetail
                                            ?: "Failed to register MCP plugin: $pluginId"
                                    )
                                    return@async
                                }

                                serviceNameForFailure = serviceName
                                progressListener.onPluginRegistered(pluginId, serviceName, true)

                                val result = semaphore.withPermit {
                                    val startIndex = synchronized(this@MCPStarter) {
                                        pluginsProcessingStartedCount++
                                        pluginsProcessingStartedCount
                                    }

                                    progressListener.onPluginStarting(
                                        pluginId,
                                        startIndex,
                                        totalPluginsToProcess
                                    )

                                    processPlugin(
                                        pluginId,
                                        serviceName,
                                        mcpRepository,
                                        progressListener
                                    )
                                }

                                synchronized(allVerificationResults) {
                                    allVerificationResults.add(result)
                                }

                                val currentIndex = synchronized(this@MCPStarter) {
                                    pluginsProcessedCount++
                                    pluginsProcessedCount
                                }

                                progressListener.onPluginStarted(
                                    result.pluginId,
                                    result.isResponding,
                                    currentIndex,
                                    totalPluginsToProcess,
                                    result.details.takeIf { !result.isResponding }
                                )
                                delay(150)
                            } catch (e: CancellationException) {
                                // A plugin-local timeout is a failed plugin, not a reason to cancel
                                // the other services. External batch cancellation still propagates.
                                currentCoroutineContext().ensureActive()
                                reportPluginFailure(
                                    e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
                                )
                            } catch (e: Exception) {
                                AppLogger.e(TAG, "Failed to start MCP plugin '$pluginId'", e)
                                reportPluginFailure(
                                    e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
                                )
                            }
                        }
                    }

                jobs.awaitAll()

                val successfulResults = allVerificationResults.filter { it.isResponding }
                if (successfulResults.isNotEmpty()) {
                    generateMissingDescriptions(successfulResults)
                }

                val successCount = successfulResults.size
                AppLogger.i(TAG, "All plugin batches processed. Total successful: $successCount")

                progressListener.onAllPluginsStarted(
                    successCount,
                    pluginsToStart.size,
                    resolveBatchInitStatus(successCount, pluginsToStart.size)
                )

            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                AppLogger.e(TAG, "Error starting plugins", e)
                progressListener.onAllPluginsStarted(0, 0, PluginInitStatus.OTHER_ERROR)
            }
        }
    }

    private suspend fun processPlugin(
        pluginId: String,
        serviceName: String,
        mcpRepository: MCPRepository,
        progressListener: PluginStartProgressListener
    ): VerificationResult {
        val mcpLocalServer = MCPLocalServer.getInstance(context)
        val mcpManager = MCPManager.getInstance(context)
        val startTime = System.currentTimeMillis()
        val session = mcpManager.getOrCreateSession(pluginId)
        val responseTime = System.currentTimeMillis() - startTime

        if (session == null || !session.isActive()) {
            val message = mcpManager.getLastConnectionFailureReason(pluginId)
                ?: "Service is not responding"
            progressListener.onPluginLog(pluginId, message)
            // Persist the reason so the management page can explain the failure after the
            // loading overlay is dismissed (server_status.json otherwise stays silent).
            mcpLocalServer.updateServerStatus(
                serverId = pluginId,
                errorMessage = message,
                lastStopTime = System.currentTimeMillis()
            )
            return VerificationResult(pluginId, serviceName, false, 0, message)
        }

        // A responding service is the only proof the process started and completed the MCP
        // handshake. Recording it keeps `lastStartTime` (and the running badge) truthful.
        mcpLocalServer.updateServerStatus(
            serverId = pluginId,
            errorMessage = "",
            lastStartTime = System.currentTimeMillis()
        )

        if (!mcpLocalServer.hasValidToolCache(pluginId)) {
            cacheToolsFromService(pluginId)
        }

        // Register while this plugin is known to be up. Registering the whole batch after the
        // fan-out means a stalled or failing plugin keeps every other plugin, remote ones
        // included, out of the AI tool list.
        mcpRepository.registerToolsForPlugin(pluginId)

        return VerificationResult(
            pluginId = pluginId,
            serviceName = serviceName,
            isResponding = true,
            responseTime = responseTime,
            details = "Service is responding"
        )
    }

    /** Result of registering one plugin, carrying the concrete failure when registration fails. */
    private data class PluginRegistration(
        val serviceName: String?,
        val failureDetail: String? = null
    )

    private suspend fun registerPlugin(
        pluginId: String,
        progressListener: PluginStartProgressListener? = null
    ): PluginRegistration {
        try {
            val mcpRepository = MCPRepository(context)
            val pluginInfo = mcpRepository.getInstalledPluginInfo(pluginId)
                ?: return PluginRegistration(null, "Plugin metadata not found: $pluginId")

            if (pluginInfo.type == "local") {
                val mcpLocalServer = MCPLocalServer.getInstance(context)
                if (!mcpLocalServer.isPluginRuntimeReady(pluginId)) {
                    val deployer = MCPDeployer(context)
                    val pluginPath = mcpRepository.getInstalledPluginPath(pluginId)
                        ?: return PluginRegistration(
                            null,
                            context.getString(R.string.plugin_cannot_get_path, pluginId)
                        )
                    progressListener?.onPluginLog(pluginId, context.getString(R.string.plugin_auto_deploy))
                    val deployCommands =
                        if (pluginPath.startsWith("virtual://")) emptyList() else deployer.getDeployCommands(
                            pluginId,
                            pluginPath
                        )

                    if (deployCommands.isEmpty() && !pluginPath.startsWith("virtual://")) {
                        return PluginRegistration(
                            null,
                            context.getString(R.string.plugin_cannot_determine_deploy, pluginId)
                        )
                    }

                    var deploySuccess = false
                    var deployFailureMessage: String? = null
                    deployer.deployPluginWithCommands(
                        pluginId,
                        pluginPath,
                        deployCommands,
                        emptyMap()
                    ) { status ->
                        when (status) {
                            is MCPDeployer.DeploymentStatus.InProgress -> {
                                progressListener?.onPluginLog(pluginId, status.message)
                            }

                            is MCPDeployer.DeploymentStatus.Error -> {
                                deployFailureMessage = status.message
                                progressListener?.onPluginLog(pluginId, status.message)
                            }

                            is MCPDeployer.DeploymentStatus.Success -> {
                                progressListener?.onPluginLog(pluginId, status.message)
                            }

                            else -> {}
                        }
                        if (status is MCPDeployer.DeploymentStatus.Success) deploySuccess = true
                    }
                    if (!deploySuccess) {
                        return PluginRegistration(
                            null,
                            deployFailureMessage
                                ?: context.getString(R.string.plugin_deploy_error, pluginId)
                        )
                    }
                    progressListener?.onPluginLog(pluginId, context.getString(R.string.plugin_auto_deploy_complete))
                }
            }

            val serverName =
                pluginInfo.name.replace(" ", "_").lowercase().ifEmpty {
                    pluginId.split("/").last().lowercase()
                }
            val mcpManager = MCPManager.getInstance(context)

            when (pluginInfo.type) {
                "remote" -> {
                    mcpManager.registerRuntime(
                        pluginId,
                        McpRuntimeDescriptor.Remote(
                            endpoint = requireNotNull(pluginInfo.endpoint) {
                                "Remote service is missing endpoint: $pluginId"
                            },
                            connectionType = requireNotNull(pluginInfo.connectionType) {
                                "Remote service is missing connection type: $pluginId"
                            },
                            bearerToken = pluginInfo.bearerToken,
                            headers = pluginInfo.headers.orEmpty()
                        )
                    )
                    return PluginRegistration(serverName)
                }

                "local" -> {
                    val mcpLocalServer = MCPLocalServer.getInstance(context)
                    val pluginConfig = mcpLocalServer.getPluginConfig(pluginId)
                    val config = parseConfigJson(pluginConfig)
                        ?: return PluginRegistration(null, "Invalid plugin config: $pluginId")
                    val extractedServerName = extractServerNameFromConfig(pluginConfig) ?: serverName
                    val serverConfig = config.mcpServers?.get(extractedServerName)
                        ?: return PluginRegistration(
                            null,
                            "Missing mcpServers.$extractedServerName in plugin config: $pluginId"
                        )
                    val workingDirectory =
                        McpStdioConfigResolver.resolveWorkingDirectory(
                            configuredCwd = serverConfig.cwd,
                            pluginId = pluginId,
                            command = serverConfig.command,
                            args = serverConfig.args ?: emptyList()
                        )
                    val envKeysSummary = summarizeEnvKeys(serverConfig.env)

                    AppLogger.d(
                        TAG,
                        "Registering local plugin $pluginId with env keys: $envKeysSummary, cwd: $workingDirectory"
                    )
                    progressListener?.onPluginLog(pluginId, "读取到配置 env 键: $envKeysSummary")

                    val registerResult = MCPBridge.getInstance(context).registerMcpService(
                        name = extractedServerName,
                        command = serverConfig.command,
                        args = serverConfig.args ?: emptyList(),
                        description = "MCP Server: $pluginId",
                        env = serverConfig.env ?: emptyMap(),
                        cwd = workingDirectory
                    )
                    if (registerResult?.optBoolean("success", false) != true) {
                        val bridgeError = registerResult
                            ?.optJSONObject("error")
                            ?.optString("message")
                            ?.takeIf { it.isNotBlank() }
                        return PluginRegistration(
                            null,
                            bridgeError ?: "Bridge rejected registration for $pluginId"
                        )
                    }

                    mcpManager.registerRuntime(
                        pluginId,
                        McpRuntimeDescriptor.Local(extractedServerName)
                    )
                    return PluginRegistration(extractedServerName)
                }

                else -> return PluginRegistration(null, "Unsupported plugin type: ${pluginInfo.type}")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "Failed to register plugin $pluginId", e)
            return PluginRegistration(
                null,
                "Registration failed for $pluginId: ${e.message ?: e.javaClass.simpleName}"
            )
        }
    }

    /** Verify plugin statuses */
    private fun verifyPlugins(progressListener: PluginStartProgressListener) {
        starterScope.launch {
            try {
                delay(5000) // Wait for services to initialize
                val results = verifyAllMcpPlugins()

                // 自动生成空描述的工具包描述
                generateMissingDescriptions(results)

                // 注册验证成功的插件的工具
                registerToolsForVerifiedPlugins(results)

                progressListener.onAllPluginsVerified(results)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                AppLogger.e(TAG, "Error verifying plugins", e)
                progressListener.onAllPluginsVerified(emptyList())
            }
        }
    }

    /**
     * 从服务缓存工具列表
     */
    private suspend fun cacheToolsFromService(pluginId: String) {
        try {
            val mcpLocalServer = MCPLocalServer.getInstance(context)
            if (mcpLocalServer.hasValidToolCache(pluginId)) {
                AppLogger.d(TAG, "插件 $pluginId 已有工具缓存，跳过")
                return
            }

            AppLogger.d(TAG, "开始为插件 $pluginId 缓存工具列表")
            val session = MCPManager.getInstance(context).getOrCreateSession(pluginId)
                ?: return
            val tools = session.listTools()

            if (tools.isNotEmpty()) {
                val cachedTools = tools.map { tool ->
                    MCPLocalServer.CachedToolInfo(
                        name = tool.name,
                        description = tool.description,
                        inputSchema = tool.inputSchema,
                        cachedAt = System.currentTimeMillis()
                    )
                }
                mcpLocalServer.cacheServerTools(pluginId, cachedTools)
                AppLogger.i(TAG, "成功缓存插件 $pluginId 的 ${cachedTools.size} 个工具")
            } else {
                AppLogger.w(TAG, "插件 $pluginId 没有返回任何工具")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "缓存插件 $pluginId 的工具列表时出错", e)
        }
    }

    /**
     * 为验证成功的插件注册工具
     * 这确保只有真正就绪并响应的插件才会注册其工具
     */
    private suspend fun registerToolsForVerifiedPlugins(results: List<VerificationResult>) {
        try {
            val mcpRepository = MCPRepository(context)
            val successfulPluginIds = results
                .filter { it.isResponding }
                .map { it.pluginId }

            if (successfulPluginIds.isNotEmpty()) {
                AppLogger.d(
                    TAG,
                    "开始为 ${successfulPluginIds.size} 个验证成功的插件注册工具: $successfulPluginIds"
                )
                mcpRepository.registerToolsForLoadedPlugins(successfulPluginIds)
                AppLogger.d(TAG, "工具注册流程已完成")
            } else {
                AppLogger.d(TAG, "没有验证成功的插件，跳过工具注册")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "注册验证成功插件的工具时出错", e)
        }
    }

    /**
     * 为没有描述的工具包自动生成描述
     */
    private suspend fun generateMissingDescriptions(results: List<VerificationResult>) {
        try {
            val mcpRepository = MCPRepository(context)
            val mcpLocalServer = MCPLocalServer.getInstance(context)

            // 筛选出成功响应的插件
            val respondingPlugins = results.filter { it.isResponding }

            for (result in respondingPlugins) {
                try {
                    // 获取插件信息
                    val pluginInfo = mcpRepository.getInstalledPluginInfo(result.pluginId)

                    // 检查描述是否为空
                    if (pluginInfo != null && pluginInfo.description.isBlank()) {
                        AppLogger.d(TAG, "为插件 ${result.pluginId} 生成描述，当前描述为空")

                        val session = MCPManager.getInstance(context)
                            .getOrCreateSession(result.pluginId)
                            ?: continue
                        val toolDescriptions = session.getToolDescriptions()

                        if (toolDescriptions.isNotEmpty()) {
                            // 调用EnhancedAIService生成描述
                            val generatedDescription =
                                com.ai.assistance.operit.api.chat.EnhancedAIService.generatePackageDescription(
                                    context = context,
                                    pluginName = pluginInfo.name,
                                    toolDescriptions = toolDescriptions
                                )

                            // 只有在AI成功生成描述时才保存，失败时保持原有的空描述
                            if (generatedDescription.isNotBlank()) {
                                val updatedMetadata =
                                    pluginInfo.copy(description = generatedDescription)
                                mcpLocalServer.addOrUpdatePluginMetadata(updatedMetadata)
                                AppLogger.i(
                                    TAG,
                                    "已为插件 ${result.pluginId} 生成描述: $generatedDescription"
                                )
                            } else {
                                AppLogger.w(TAG, "插件 ${result.pluginId} 的描述生成失败，保持原有空描述")
                            }
                        } else {
                            AppLogger.w(TAG, "插件 ${result.pluginId} 没有可用的工具描述")
                        }
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    AppLogger.e(TAG, "为插件 ${result.pluginId} 生成描述时出错: ${e.message}", e)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "生成缺失描述时出错", e)
        }
    }

    /** Verify all MCP plugins */
    suspend fun verifyAllMcpPlugins(): List<VerificationResult> {
        val results = mutableListOf<VerificationResult>()

        try {
            val mcpRepository = MCPRepository(context)
            val mcpLocalServer = MCPLocalServer.getInstance(context)
            val mcpManager = MCPManager.getInstance(context)
            val enabledPlugins = mcpRepository.installedPluginIds.first().filter { pluginId ->
                mcpLocalServer.isServerEnabled(pluginId)
            }

            for (pluginId in enabledPlugins) {
                val pluginInfo = mcpRepository.getInstalledPluginInfo(pluginId) ?: continue
                val serviceName = if (pluginInfo.type == "local") {
                    extractServerNameFromConfig(mcpLocalServer.getPluginConfig(pluginId))
                        ?: pluginId.split("/").last().lowercase()
                } else {
                    pluginInfo.name.replace(" ", "_").lowercase()
                        .ifEmpty { pluginId.split("/").last().lowercase() }
                }
                val startTime = System.currentTimeMillis()
                val session = mcpManager.getOrCreateSession(pluginId)
                val isResponding = session?.isActive() == true
                val responseTime = System.currentTimeMillis() - startTime
                val failureDetail = if (isResponding) {
                    "Service is responding"
                } else {
                    mcpManager.getLastConnectionFailureReason(pluginId)
                        ?: "Service is not responding"
                }

                if (isResponding) {
                    mcpLocalServer.updateServerStatus(
                        serverId = pluginId,
                        errorMessage = "",
                        lastStartTime = System.currentTimeMillis()
                    )
                } else {
                    mcpLocalServer.updateServerStatus(
                        serverId = pluginId,
                        errorMessage = failureDetail,
                        lastStopTime = System.currentTimeMillis()
                    )
                }

                results.add(
                    VerificationResult(
                        pluginId = pluginId,
                        serviceName = serviceName,
                        isResponding = isResponding,
                        responseTime = if (isResponding) responseTime else 0,
                        details = failureDetail
                    )
                )
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "Error verifying plugins", e)
        }

        return results
    }

    /** Extract server name from config */
    private fun extractServerNameFromConfig(configJson: String): String? {
        if (configJson.isBlank()) return null

        try {
            val jsonObject = JsonParser.parseString(configJson).asJsonObject
            val mcpServers = jsonObject.getAsJsonObject("mcpServers")
            return mcpServers?.keySet()?.firstOrNull()
        } catch (e: Exception) {
            AppLogger.e(TAG, "解析配置JSON失败", e)
            return null
        }
    }

    /** Parse config JSON to MCPConfig */
    private fun parseConfigJson(configJson: String): MCPLocalServer.MCPConfig? {
        if (configJson.isBlank()) return null

        try {
            return Gson().fromJson(configJson, MCPLocalServer.MCPConfig::class.java)
        } catch (e: Exception) {
            AppLogger.e(TAG, "解析配置JSON失败", e)
            return null
        }
    }

    /** Start status */
    sealed class StartStatus {
        object NotStarted : StartStatus()
        data class InProgress(val message: String) : StartStatus()
        data class Success(val message: String) : StartStatus()
        data class Error(val message: String) : StartStatus()
        data class TerminalServiceUnavailable(
            val message: String = ""
        ) : StartStatus()

        data class PnpmMissing(
            val message: String = ""
        ) : StartStatus()
    }

    /** Verification result */
    data class VerificationResult(
        val pluginId: String,
        val serviceName: String,
        val isResponding: Boolean,
        val responseTime: Long,
        val details: String = ""
    )
}

 
