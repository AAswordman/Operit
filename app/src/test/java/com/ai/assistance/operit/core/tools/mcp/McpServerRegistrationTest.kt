package com.ai.assistance.operit.core.tools.mcp

import android.content.Context
import com.ai.assistance.operit.data.mcp.MCPLocalServer
import com.ai.assistance.operit.data.mcp.remoteDescriptor
import com.ai.assistance.operit.data.mcp.serverConfig
import org.junit.Assert.assertNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mockito.kotlin.mock

/**
 * Guards the registration surface remote MCP plugins depend on (issue #907).
 *
 * Bringing a remote plugin up only installs a runtime descriptor. The AI can reach it only once
 * the plugin is also registered as a server, because the "Available packages" prompt section and
 * the package auto-activation path both read [MCPManager.getRegisteredServers].
 */
class McpServerRegistrationTest {

    private val context: Context = mock()

    private val remoteDescriptor = McpRuntimeDescriptor.Remote(
        endpoint = "https://example.invalid/mcp",
        connectionType = "httpStream",
        bearerToken = "token",
        headers = mapOf("X-Client" to "Operit")
    )

    private fun remoteServerConfig(name: String = PLUGIN_ID) = MCPServerConfig(
        name = name,
        endpoint = remoteDescriptor.endpoint,
        description = "Remote MCP service",
        capabilities = listOf("tools"),
        extraData = emptyMap()
    )

    @Test
    fun `connecting a remote runtime does not expose the server to the AI`() {
        val manager = MCPManager(context)

        manager.registerRuntime(PLUGIN_ID, remoteDescriptor)

        assertFalse(manager.isServerRegistered(PLUGIN_ID))
        assertTrue(manager.getRegisteredServers().isEmpty())
    }

    @Test
    fun `registering the server exposes the remote endpoint to the AI`() {
        val manager = MCPManager(context)

        manager.registerServer(PLUGIN_ID, remoteServerConfig(), remoteDescriptor)

        assertTrue(manager.isServerRegistered(PLUGIN_ID))
        assertEquals(
            remoteDescriptor.endpoint,
            manager.getRegisteredServers().getValue(PLUGIN_ID).endpoint
        )
    }

    @Test
    fun `repeated registration keeps a single server entry`() {
        val manager = MCPManager(context)

        repeat(3) {
            manager.registerServer(PLUGIN_ID, remoteServerConfig(), remoteDescriptor.copy())
        }

        assertEquals(setOf(PLUGIN_ID), manager.getRegisteredServers().keys)
    }

    @Test
    fun `registered servers have stable name order regardless of registration order`() {
        val names = listOf("zeta", "Beta", "alpha", "Gamma")
        val expected = listOf("alpha", "Beta", "Gamma", "zeta")

        val firstManager = MCPManager(context)
        names.forEach { name ->
            firstManager.registerServer(name, remoteServerConfig(name), remoteDescriptor.copy())
        }

        val secondManager = MCPManager(context)
        names.reversed().forEach { name ->
            secondManager.registerServer(name, remoteServerConfig(name), remoteDescriptor.copy())
        }

        assertEquals(expected, firstManager.getRegisteredServers().keys.toList())
        assertEquals(expected, secondManager.getRegisteredServers().keys.toList())
    }

    @Test
    fun `descriptors rebuilt from the same metadata compare equal`() {
        // registerRuntime closes the cached session whenever the incoming descriptor differs from
        // the previous one. Registration runs from several lifecycle points, so unchanged plugin
        // metadata has to keep producing an equal descriptor or a live session gets torn down on
        // every refresh.
        val rebuilt = McpRuntimeDescriptor.Remote(
            endpoint = "https://example.invalid/mcp",
            connectionType = "httpStream",
            bearerToken = "token",
            headers = mapOf("X-Client" to "Operit")
        )

        assertEquals(remoteDescriptor, rebuilt)
    }

    @Test
    fun `unregistering a server hides it from the AI again`() {
        val manager = MCPManager(context)
        manager.registerServer(PLUGIN_ID, remoteServerConfig(), remoteDescriptor)

        manager.unregisterServer(PLUGIN_ID)

        assertFalse(manager.isServerRegistered(PLUGIN_ID))
        assertTrue(manager.getRegisteredServers().isEmpty())
    }

    @Test
    fun `only an enabled installed remote can rebuild its authenticated runtime`() {
        val metadata = MCPLocalServer.PluginMetadata(
            id = PLUGIN_ID, name = PLUGIN_ID, description = "Remote MCP service",
            type = "remote", isInstalled = true, endpoint = remoteDescriptor.endpoint,
            connectionType = remoteDescriptor.connectionType, bearerToken = remoteDescriptor.bearerToken,
            headers = remoteDescriptor.headers
        )
        val descriptor = requireNotNull(metadata.remoteDescriptor(PLUGIN_ID))
        assertEquals(remoteDescriptor, descriptor)
        assertEquals(remoteServerConfig(), metadata.serverConfig(PLUGIN_ID, descriptor))
        assertNull(metadata.copy(disabled = true).remoteDescriptor(PLUGIN_ID))
        assertNull(metadata.copy(isInstalled = false).remoteDescriptor(PLUGIN_ID))
        assertNull(metadata.copy(type = "local").remoteDescriptor(PLUGIN_ID))
        assertNull(metadata.copy(endpoint = "").remoteDescriptor(PLUGIN_ID))
        assertNull(metadata.remoteDescriptor("other"))
    }

    private companion object {
        const val PLUGIN_ID = "galatea-garden"
    }
}
