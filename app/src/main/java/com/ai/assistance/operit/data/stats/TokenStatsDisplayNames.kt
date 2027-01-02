package com.ai.assistance.operit.data.stats

internal object TokenStatsDisplayNames {
    fun resolve(
        models: List<TokenStatsDisplayModelBreakdown>,
        configurationNames: Map<String, String>,
        deletedConfigLabel: String,
    ): List<TokenStatsDisplayModelBreakdown> =
        models.map { model ->
            val configId = model.configId
            if (configId.isNullOrEmpty()) {
                model
            } else {
                val configName = configurationNames[configId] ?: deletedConfigLabel
                model.copy(displayName = "$configName/${model.displayName}")
            }
        }
}
