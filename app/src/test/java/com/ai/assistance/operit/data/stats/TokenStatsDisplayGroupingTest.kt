package com.ai.assistance.operit.data.stats

import com.ai.assistance.operit.data.collects.PricingCurrency
import com.ai.assistance.operit.data.dao.TokenUsageModelAggregateRow
import com.ai.assistance.operit.data.model.BillingMode
import com.ai.assistance.operit.data.model.normalizeProviderModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TokenStatsDisplayGroupingTest {

    private fun row(
        provider: String,
        model: String,
        configId: String,
        requests: Long = 1L,
        outputTokens: Long = 100L,
    ): TokenUsageModelAggregateRow =
        TokenUsageModelAggregateRow(
            provider = provider,
            model = model,
            configId = configId,
            requests = requests,
            uncachedInputTokens = 10L,
            uncachedInputKnown = requests,
            cachedInputTokens = 0L,
            cachedInputKnown = requests,
            cacheWriteTokens = 0L,
            cacheWriteKnown = requests,
            totalInputTokens = 10L,
            totalInputKnown = requests,
            outputTokens = outputTokens,
            outputKnown = requests,
        )

    private val prices = TokenPriceSettingsSnapshot(
        providerModels = emptyMap(),
        configs = emptyMap(),
    )

    private fun params(grouping: TokenStatsGrouping) = TokenStatsQueryParams(
        targetCurrency = PricingCurrency.CNY,
        grouping = grouping,
    )

    @Test
    fun `config grouping splits identical model across configurations`() {
        val rows = listOf(
            row("OPENAI_GENERIC", "glm-5.2", "config-a"),
            row("OPENAI_GENERIC", "glm-5.2", "config-b"),
        )
        val models = TokenStatsQueryService.buildDisplayModels(rows, prices, params(TokenStatsGrouping.CONFIG_MODEL))

        assertEquals(2, models.size)
        assertEquals(
            setOf("config:config-a|model:glm-5.2", "config:config-b|model:glm-5.2"),
            models.map { it.displayModelId }.toSet(),
        )
        assertEquals(
            setOf("OPENAI_GENERIC:glm-5.2\u001fconfig-a", "OPENAI_GENERIC:glm-5.2\u001fconfig-b"),
            models.flatMap { it.filterKeys }.toSet(),
        )
        assertEquals(2L, models.sumOf { it.totals.requests })
        assertEquals(220L, models.sumOf { it.totals.totalTokens.knownSum })
        models.forEach { breakdown ->
            assertEquals(1, breakdown.identities.size)
            assertEquals(breakdown.identities.first().configId, breakdown.configId)
        }
    }

    @Test
    fun `splitting same model preserves each configuration charge exactly once`() {
        val rows = listOf(
            row("OPENAI_GENERIC", "glm-5.2", "config-a", requests = 2L),
            row("OPENAI_GENERIC", "glm-5.2", "config-b"),
        )
        val providerModel = normalizeProviderModel(rows.first().providerModel)
        val countPrice = ModelPriceSettings(billingMode = BillingMode.COUNT, currency = PricingCurrency.CNY)
        val settings = prices.copy(
            configs = mapOf(
                tokenPriceConfigKey(providerModel, "config-a") to countPrice.copy(pricePerRequest = 3.0),
                tokenPriceConfigKey(providerModel, "config-b") to countPrice.copy(pricePerRequest = 1.0),
            ),
        )
        val merged = TokenStatsQueryService.buildDisplayModels(rows, settings, TokenStatsQueryParams())
        val split = TokenStatsQueryService.buildDisplayModels(rows, settings, params(TokenStatsGrouping.CONFIG_MODEL))

        assertEquals(7.0, merged.single().totals.cost.knownAmount, 0.0)
        assertEquals(mapOf("config-a" to 6.0, "config-b" to 1.0), split.associate { it.configId to it.totals.cost.knownAmount })
    }

    @Test
    fun `config grouping keeps legacy empty configId as its own group`() {
        val rows = listOf(
            row("OPENAI_GENERIC", "glm-5.2", ""),
            row("OPENAI_GENERIC", "glm-5.2", "config-a"),
        )
        val models = TokenStatsQueryService.buildDisplayModels(rows, prices, params(TokenStatsGrouping.CONFIG_MODEL))

        assertEquals(2, models.size)
        val legacy = models.first { it.configId == "" }
        assertEquals("config:|model:glm-5.2", legacy.displayModelId)
        assertEquals("glm-5.2", legacy.displayName)
        assertEquals(listOf("OPENAI_GENERIC:glm-5.2\u001f"), legacy.filterKeys)
    }

    @Test
    fun `default grouping combines identical models across configurations`() {
        val rows = listOf(
            row("OPENAI_GENERIC", "glm-5.2", "config-a"),
            row("OPENAI_GENERIC", "glm-5.2", "config-b"),
            row("OPENAI_GENERIC", "GLM-5.2", "config-a"),
        )
        val models = TokenStatsQueryService.buildDisplayModels(rows, prices, TokenStatsQueryParams())

        assertEquals(1, models.size)
        assertEquals("model:glm-5.2", models.single().displayModelId)
        assertNull(models.single().configId)
        assertEquals(models.single().providerModels, models.single().filterKeys)
        assertEquals(3, models.single().identities.size)
        assertEquals(3L, models.single().totals.requests)
    }

    @Test
    fun `config grouping does not merge different models of same configuration`() {
        val rows = listOf(
            row("OPENAI_GENERIC", "glm-5.2", "config-a"),
            row("OPENAI_GENERIC", "deepseek-v4-flash", "config-a"),
        )
        val models = TokenStatsQueryService.buildDisplayModels(rows, prices, params(TokenStatsGrouping.CONFIG_MODEL))

        assertEquals(2, models.size)
        assertEquals(
            setOf("config:config-a|model:glm-5.2", "config:config-a|model:deepseek-v4-flash"),
            models.map { it.displayModelId }.toSet(),
        )
    }
}
