package com.ai.assistance.operit.data.mcp.plugins

import org.junit.Assert.assertEquals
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
    fun `empty enabled plugin batch is successful`() {
        assertEquals(
            MCPStarter.PluginInitStatus.SUCCESS,
            MCPStarter.resolveBatchInitStatus(successCount = 0, totalCount = 0)
        )
    }
}
