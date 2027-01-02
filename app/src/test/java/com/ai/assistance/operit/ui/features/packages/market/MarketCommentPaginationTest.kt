package com.ai.assistance.operit.ui.features.packages.market

import com.ai.assistance.operit.data.api.MarketV2Comment
import com.ai.assistance.operit.data.api.MarketV2CommentsPageResponse
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class MarketCommentPaginationTest {
    @Test
    fun `page count covers every comment`() {
        assertEquals(0, commentPageCount(total = 0, pageSize = 50))
        assertEquals(1, commentPageCount(total = 1, pageSize = 50))
        assertEquals(1, commentPageCount(total = 50, pageSize = 50))
        assertEquals(2, commentPageCount(total = 51, pageSize = 50))
        assertEquals(2, commentPageCount(total = 66, pageSize = 50))
        assertEquals(3, commentPageCount(total = 101, pageSize = 50))
        assertEquals(5, commentPageCount(total = 101, pageSize = 25))
    }

    @Test
    fun `failed next page keeps published comments and reports the failure`() = runBlocking {
        val first = MarketV2Comment(id = "first")
        val error = java.io.IOException("page 2 unavailable")
        var visible = emptyList<MarketV2Comment>()
        val result = runCatching {
            loadCommentPages({ page ->
                when (page) {
                    1 -> Result.success(MarketV2CommentsPageResponse(total = 2, pageSize = 1, items = listOf(first)))
                    else -> Result.failure(error)
                }
            }) { visible = it }
        }
        assertEquals(error, result.exceptionOrNull())
        assertEquals(listOf(first), visible)
    }
}
