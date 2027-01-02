package com.ai.assistance.operit.util

import org.junit.Assert.assertEquals
import org.junit.Test

class ChatUtilsThinkingEdgeTest {

    @Test fun removeThinkingContent_handlesThinkingTagVariant() {
        assertEquals("answer", ChatUtils.removeThinkingContent("<thinking>x</thinking>answer"))
    }

    @Test fun extractThinkingContent_handlesNoSearchTag() {
        val result = ChatUtils.extractThinkingContent("<think>x</think>")
        assertEquals("", result.first)
        assertEquals("x", result.second)
    }

    @Test fun extractThinkingContent_keepsInterruptedReasoningOutOfBody() {
        val partial = ChatUtils.escapeThinkingContent("quote </think> private")
        assertEquals("answer" to "", ChatUtils.extractThinkingContent("answer<think>$partial"))
    }

    @Test fun removeThinkingContent_handlesSearchOnlyContent() {
        assertEquals("", ChatUtils.removeThinkingContent("<search>x</search>"))
    }
}
