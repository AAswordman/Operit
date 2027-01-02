package com.ai.assistance.operit.ui.features.packages.market

import android.content.Context
import com.ai.assistance.operit.core.tools.packTool.PackageManager
import com.ai.assistance.operit.data.api.MarketV2Entry
import com.ai.assistance.operit.data.mcp.MCPLocalServer
import com.ai.assistance.operit.data.skill.SkillRepository
import com.ai.assistance.operit.util.AppLogger
import com.google.gson.Gson
import java.io.File

data class MarketInstallMarker(
    val entryId: String,
    val versionId: String
)

enum class MarketLocalInstallStateKind {
    NOT_INSTALLED,
    INSTALLED,
    UPDATE_AVAILABLE
}

data class MarketLocalInstallState(
    val entryId: String,
    val kind: MarketLocalInstallStateKind
)

fun writeMarketInstallMarker(root: File, entry: MarketV2Entry) {
    val versionId = entry.latestVersion?.id?.trim().orEmpty()
    if (entry.id.isBlank() || versionId.isBlank()) {
        throw IllegalStateException("Market entry/version id is missing")
    }
    val markerDir = File(root, MARKET_MARKER_DIR_NAME)
    if (!markerDir.exists() && !markerDir.mkdirs()) {
        throw IllegalStateException("Failed to create market marker dir: ${markerDir.absolutePath}")
    }
    File(markerDir, MARKET_MARKER_FILE_NAME).writeText(
        Gson().toJson(MarketInstallMarker(entryId = entry.id, versionId = versionId))
    )
}

fun resolveMarketLocalInstallStates(
    context: Context,
    packageManager: PackageManager,
    entries: List<MarketV2Entry>
): Map<String, MarketLocalInstallState> {
    val markers = installedMarketEntriesById(context, packageManager)
    return entries.associate { entry ->
        val marker = markers[entry.id]?.marker
        val currentVersionId = entry.latestVersion?.id.orEmpty()
        val kind =
            when {
                marker == null -> MarketLocalInstallStateKind.NOT_INSTALLED
                marker.versionId == currentVersionId -> MarketLocalInstallStateKind.INSTALLED
                else -> MarketLocalInstallStateKind.UPDATE_AVAILABLE
            }
        entry.id to MarketLocalInstallState(entryId = entry.id, kind = kind)
    }
}

fun findInstalledMarketMarkerRoot(
    context: Context,
    packageManager: PackageManager,
    entryId: String
): File? {
    return findInstalledMarketMarkerRoots(context, packageManager, entryId).firstOrNull()
}

fun findInstalledMarketMarkerRoots(
    context: Context,
    packageManager: PackageManager,
    entryId: String
): List<File> {
    return readInstalledMarketMarkerRoots(context, packageManager)
        .filter { markerRoot -> markerRoot.marker.entryId == entryId }
        .map { markerRoot -> markerRoot.root }
}

fun artifactMarketMarkerRoot(packageManager: PackageManager, packageName: String): File {
    val path = packageManager.getPluginConfigDirPath(packageName)
    if (path.isBlank()) {
        throw IllegalStateException("Artifact package name is missing")
    }
    return File(path)
}

fun mcpConfigMarketMarkerRoot(context: Context, serverId: String): File {
    val safeServerId =
        serverId
            .trim()
            .replace(Regex("""[\\/:*?"<>|\u0000-\u001F]"""), "_")
            .trim('.', ' ')
            .ifBlank { throw IllegalStateException("MCP server id is missing") }
    return File(context.filesDir, "market_install_markers/mcp_config/$safeServerId")
}

internal data class MarketInstallMarkerRoot(
    val marker: MarketInstallMarker,
    val root: File,
    val displayName: String
)

internal fun installedMarketEntriesById(
    context: Context,
    packageManager: PackageManager
): Map<String, MarketInstallMarkerRoot> =
    readInstalledMarketMarkerRoots(context, packageManager).associateBy { it.marker.entryId }

private fun readInstalledMarketMarkerRoots(
    context: Context,
    packageManager: PackageManager
): List<MarketInstallMarkerRoot> = buildList {
    fun addRoot(root: File, displayName: String) {
        val marker = readMarketInstallMarker(root) ?: return
        add(MarketInstallMarkerRoot(marker, root, displayName))
    }

    val skillRoot = File(SkillRepository.getInstance(context).getSkillsDirectoryPath())
    skillRoot.listFiles()?.filter { it.isDirectory }?.forEach { addRoot(it, it.name) }

    val localServer = MCPLocalServer.getInstance(context)
    localServer.getAllPluginMetadata().values.forEach { metadata ->
        metadata.installedPath?.trim()?.takeIf { it.isNotBlank() }?.let {
            addRoot(File(it), metadata.name)
        }
    }
    localServer.getAllMCPServers().keys.forEach { serverId ->
        addRoot(mcpConfigMarketMarkerRoot(context, serverId), serverId)
    }

    packageManager.getPublishablePackageSources().forEach { source ->
        addRoot(artifactMarketMarkerRoot(packageManager, source.packageName), source.displayName)
    }
}

private fun readMarketInstallMarker(root: File): MarketInstallMarker? {
    val markerFile = File(File(root, MARKET_MARKER_DIR_NAME), MARKET_MARKER_FILE_NAME)
    return try {
        // A stale external-storage marker must not abort the market scan for every entry.
        if (!markerFile.exists() || !markerFile.isFile) return null
        Gson().fromJson(markerFile.readText(), MarketInstallMarker::class.java)
            .takeIf { marker ->
                marker.entryId.isNotBlank() && marker.versionId.isNotBlank()
            }
    } catch (error: Exception) {
        AppLogger.w(
            TAG,
            "Skipping unreadable market install marker: ${markerFile.absolutePath}",
            error
        )
        null
    }
}

private const val TAG = "MarketInstallMarker"
private const val MARKET_MARKER_DIR_NAME = ".operit"
private const val MARKET_MARKER_FILE_NAME = "market.json"
