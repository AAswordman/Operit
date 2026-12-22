package com.ai.assistance.operit.core.tools.packTool

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * Regression tests for host (Operit) version strings carrying a trailing
 * suffix, e.g. the arm32 CI marker "1.12.2+2-arm32".
 *
 * ABI-suffixed variant builds append the marker via versionNameSuffix
 * (derived from -Poperit.abis=armeabi-v7a). ToolPkg API version gating must treat the
 * suffix as an insignificant variant marker: a suffixed version compares exactly like
 * its base version.
 */
class ToolPkgApiVersionSuffixTest {

    @Test
    fun `suffixed host version supports the same API versions as its base`() {
        assertEquals(
            ToolPkgApiCompatibility.supportedApiVersions("1.12.2+2"),
            ToolPkgApiCompatibility.supportedApiVersions("1.12.2+2-arm32")
        )
    }

    @Test
    fun `suffixed host version before an API introduction still rejects it`() {
        expectIllegalArgument("Supported ToolPkg API versions: 1.0.0") {
            ToolPkgApiCompatibility.requireSupported(
                apiVersion = "1.0.1",
                operitVersion = "1.12.1+3-arm32"
            )
        }
    }

    @Test
    fun `suffixed host version at an API introduction still supports it`() {
        assertEquals(
            ToolPkgApiVersion.parse("1.1.0"),
            ToolPkgApiCompatibility.requireSupported(
                apiVersion = "1.1.0",
                operitVersion = "1.12.2+2-arm32"
            )
        )
    }

    @Test
    fun `suffix marker without numeric build still compares like its base`() {
        assertEquals(
            ToolPkgApiCompatibility.supportedApiVersions("1.12.2"),
            ToolPkgApiCompatibility.supportedApiVersions("1.12.2-arm32")
        )
    }

    @Test
    fun `empty suffix marker is rejected instead of silently accepted`() {
        expectIllegalArgument("Operit version is not supported") {
            ToolPkgApiCompatibility.supportedApiVersions("1.12.2-")
        }
    }

    private fun expectIllegalArgument(
        messageFragment: String,
        block: () -> Unit
    ) {
        try {
            block()
            fail("Expected IllegalArgumentException")
        } catch (error: IllegalArgumentException) {
            assertTrue(error.message.orEmpty().contains(messageFragment))
        }
    }
}
