package com.ai.assistance.operit.data.mcp.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MCPStarterBatchStatusTest {

    @Test
    fun `all responding plugins produce success status`() {
        assertEquals(
            MCPStarter.PluginInitStatus.SUCCESS,
            MCPStarter.resolveBatchInitStatus(successCount = 6, totalCount = 6)
        )
    }

    @Test
    fun `partial startup is reported as partial success`() {
        assertEquals(
            MCPStarter.PluginInitStatus.PARTIAL_SUCCESS,
            MCPStarter.resolveBatchInitStatus(successCount = 4, totalCount = 6)
        )
    }

    @Test
    fun `all failed plugins still report completed failures`() {
        assertEquals(
            MCPStarter.PluginInitStatus.PARTIAL_SUCCESS,
            MCPStarter.resolveBatchInitStatus(successCount = 0, totalCount = 5)
        )
    }

    @Test
    fun `empty enabled plugin batch is successful`() {
        assertEquals(
            MCPStarter.PluginInitStatus.SUCCESS,
            MCPStarter.resolveBatchInitStatus(successCount = 0, totalCount = 0)
        )
    }

    @Test
    fun `remote plugins can start when local bridge is unavailable`() {
        assertTrue(MCPStarter.shouldAttemptPlugin("remote", localBridgeReady = false))
    }

    @Test
    fun `local plugins wait for a ready bridge`() {
        assertFalse(MCPStarter.shouldAttemptPlugin("local", localBridgeReady = false))
        assertTrue(MCPStarter.shouldAttemptPlugin("local", localBridgeReady = true))
    }

    @Test
    fun `unknown plugin metadata still reaches registration validation`() {
        assertTrue(MCPStarter.shouldAttemptPlugin(null, localBridgeReady = false))
    }

    @Test
    fun `missing bridge registration is already stopped`() {
        assertTrue(MCPStarter.isMcpServiceAlreadyStopped("Service 'demo' not registered"))
    }

    @Test
    fun `other bridge errors do not count as a confirmed stop`() {
        assertFalse(MCPStarter.isMcpServiceAlreadyStopped("Bridge connection refused"))
        assertFalse(MCPStarter.isMcpServiceAlreadyStopped(null))
    }
}
