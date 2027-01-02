package com.ai.assistance.operit.ui.common.markdown

import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.ai.assistance.operit.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class EnhancedTableBlockAndroidTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @OptIn(ExperimentalFoundationApi::class)
    @Test
    fun linksInsideClickableMessage_handleTapsButLeaveLongPressToMessage() {
        val content = mutableStateOf("| [Docs](https://example.org/docs) |")
        val links = mutableListOf<String>()
        var messageClicks = 0
        var longPresses = 0
        val tableDescription =
            InstrumentationRegistry.getInstrumentation().targetContext.getString(R.string.table_block)

        composeTestRule.setContent {
            MaterialTheme {
                Column(
                    Modifier.width(80.dp).combinedClickable(
                        onClick = { messageClicks++ },
                        onLongClick = { longPresses++ },
                    )
                ) {
                    EnhancedTableBlock(tableContent = content.value, onLinkClick = { links.add(it) })
                }
            }
        }

        val table = composeTestRule.onNodeWithContentDescription(tableDescription, useUnmergedTree = true)
        table.performTouchInput { click(center) }
        table.performTouchInput { longClick(center) }
        composeTestRule.runOnIdle { content.value = "| https://example.org |" }
        table.performTouchInput { click(center) }
        composeTestRule.runOnIdle {
            assertEquals(listOf("https://example.org/docs", "https://example.org"), links)
            assertEquals(0, messageClicks)
            assertEquals(1, longPresses)
        }
    }

    @Test
    fun imageCells_drawLocalThumbnailsSideBySide() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val left = File.createTempFile("left", ".png", context.cacheDir)
        val right = File.createTempFile("right", ".png", context.cacheDir)
        try {
            val bitmap = Bitmap.createBitmap(16, 16, Bitmap.Config.ARGB_8888)
            for ((file, color) in listOf(left to Color.Red, right to Color.Blue)) {
                bitmap.eraseColor(color.toArgb())
                file.outputStream().use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
            }
            val content = "| ![Left](${Uri.fromFile(left)}) | ![](${Uri.fromFile(right)}) |"
            composeTestRule.setContent {
                MaterialTheme {
                    EnhancedTableBlock(tableContent = content, modifier = Modifier.width(240.dp))
                }
            }

            val table = composeTestRule.onNodeWithContentDescription(context.getString(R.string.table_block))
            composeTestRule.waitUntil(timeoutMillis = 5_000L) {
                val pixels = table.captureToImage().toPixelMap()
                val y = pixels.height / 2
                pixels[pixels.width / 4, y] == Color.Red && pixels[3 * pixels.width / 4, y] == Color.Blue
            }
        } finally {
            left.delete()
            right.delete()
        }
    }

    @Test
    fun streamingContentUpdate_keepsHorizontalScrollInteractive() {
        val content = mutableStateOf(WIDE_TABLE)
        val tableDescription =
            InstrumentationRegistry.getInstrumentation().targetContext.getString(R.string.table_block)

        composeTestRule.setContent {
            MaterialTheme {
                Column(
                    modifier =
                        Modifier
                            .width(240.dp)
                            .height(300.dp)
                            .verticalScroll(rememberScrollState())
                ) {
                    EnhancedTableBlock(tableContent = content.value)
                    Spacer(modifier = Modifier.height(500.dp))
                }
            }
        }

        val table = composeTestRule.onNodeWithContentDescription(tableDescription)
        table.assertIsDisplayed()
        val initialImage = table.captureToImage().asAndroidBitmap()

        table.performTouchInput {
            swipe(
                start = center + Offset(80f, 0f),
                end = center - Offset(80f, 0f),
                durationMillis = 2_000L,
            )
        }
        composeTestRule.waitForIdle()
        val afterFirstSwipe = table.captureToImage().asAndroidBitmap()
        assertFalse(initialImage.sameAs(afterFirstSwipe))

        composeTestRule.runOnIdle {
            content.value = "$WIDE_TABLE\n"
        }
        composeTestRule.waitForIdle()
        val afterStreamingUpdate = table.captureToImage().asAndroidBitmap()
        assertTrue(afterFirstSwipe.sameAs(afterStreamingUpdate))

        table.performTouchInput {
            swipe(
                start = center - Offset(80f, 0f),
                end = center + Offset(80f, 0f),
                durationMillis = 2_000L,
            )
        }
        composeTestRule.waitForIdle()
        val afterSecondSwipe = table.captureToImage().asAndroidBitmap()
        assertFalse(afterStreamingUpdate.sameAs(afterSecondSwipe))
    }

    private companion object {
        val WIDE_TABLE =
            """
            | Package identifier with a long value | Recommendation with detailed status | Reason for the recommendation | Application category | Discovery source | Additional notes |
            | --- | --- | --- | --- | --- | --- |
            | com.example.application.identifier | Keep installed for system behavior | Required by a core device service | System application | Package manager | Do not disable this package |
            """.trimIndent()
    }
}
