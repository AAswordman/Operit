package com.ai.assistance.operit.ui.features.packages.screens.market.viewmodel

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.ai.assistance.operit.R
import com.ai.assistance.operit.data.api.MarketStatsApiService
import com.ai.assistance.operit.data.api.MarketV2Entry
import com.ai.assistance.operit.data.api.MarketV2ManifestCategory
import com.ai.assistance.operit.data.api.MarketV2Notification
import com.ai.assistance.operit.core.tools.AIToolHandler
import com.ai.assistance.operit.core.tools.packTool.PackageManager
import com.ai.assistance.operit.ui.features.packages.market.MarketEntryInstallController
import com.ai.assistance.operit.ui.features.packages.market.MarketInstallMarker
import com.ai.assistance.operit.ui.features.packages.market.MarketInstallProgress
import com.ai.assistance.operit.ui.features.packages.market.MarketInstallStateStore
import com.ai.assistance.operit.ui.features.packages.market.MarketLocalInstallState
import com.ai.assistance.operit.ui.features.packages.market.MarketSortOption
import com.ai.assistance.operit.ui.features.packages.market.installedMarketEntriesById
import com.ai.assistance.operit.ui.features.packages.market.resolveMarketLocalInstallStates
import com.ai.assistance.operit.ui.features.packages.market.resolveMarketReviewSnapshot
import com.ai.assistance.operit.ui.features.packages.market.toRankMetric
import com.ai.assistance.operit.util.AppLogger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class UnifiedMarketListScope {
    ALL,
    TYPE,
    CATEGORY,
    TYPE_CATEGORY
}

data class UnifiedMarketBrowseScope(
    val kind: UnifiedMarketListScope,
    val categoryId: String = "",
    val type: String = ""
) {
    companion object {
        val All = UnifiedMarketBrowseScope(kind = UnifiedMarketListScope.ALL)

        fun type(type: String): UnifiedMarketBrowseScope {
            return UnifiedMarketBrowseScope(
                kind = UnifiedMarketListScope.TYPE,
                type = type
            )
        }

        fun category(categoryId: String): UnifiedMarketBrowseScope {
            return UnifiedMarketBrowseScope(
                kind = UnifiedMarketListScope.CATEGORY,
                categoryId = categoryId
            )
        }

        fun typeCategory(type: String, categoryId: String): UnifiedMarketBrowseScope {
            return UnifiedMarketBrowseScope(
                kind = UnifiedMarketListScope.TYPE_CATEGORY,
                categoryId = categoryId,
                type = type
            )
        }
    }
}

internal data class InstalledMarketItem(
    val marker: MarketInstallMarker,
    val displayName: String,
    val check: Result<MarketV2Entry?>? = null
) {
    val entry: MarketV2Entry? get() = check?.getOrNull()
    val hasUpdate: Boolean get() = entry?.latestVersion?.let { it.id != marker.versionId } == true
}

class UnifiedMarketBrowseViewModel(
    private val context: Context,
    private val browseScope: UnifiedMarketBrowseScope
) : ViewModel() {
    private val marketApiService = MarketStatsApiService()
    private val installController = MarketEntryInstallController(context, marketApiService)
    private val packageManager =
        PackageManager.getInstance(context.applicationContext, AIToolHandler.getInstance(context.applicationContext))

    private val _isLoading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    private val _isLoadingMore = MutableStateFlow(false)
    val isLoadingMore: StateFlow<Boolean> = _isLoadingMore.asStateFlow()

    private val _hasMore = MutableStateFlow(false)
    val hasMore: StateFlow<Boolean> = _hasMore.asStateFlow()

    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()

    val installStates: StateFlow<Map<String, MarketInstallProgress>> = MarketInstallStateStore.installStates
    private val _localInstallStates = MutableStateFlow<Map<String, MarketLocalInstallState>>(emptyMap())
    val localInstallStates: StateFlow<Map<String, MarketLocalInstallState>> = _localInstallStates.asStateFlow()
    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _sortOption = MutableStateFlow(MarketSortOption.UPDATED)
    val sortOption: StateFlow<MarketSortOption> = _sortOption.asStateFlow()

    private val _featuredOnly = MutableStateFlow(false)
    val featuredOnly: StateFlow<Boolean> = _featuredOnly.asStateFlow()

    private val _entries = MutableStateFlow<List<MarketV2Entry>>(emptyList())
    private val _categories = MutableStateFlow<List<MarketV2ManifestCategory>>(emptyList())
    val categories: StateFlow<List<MarketV2ManifestCategory>> = _categories.asStateFlow()

    private val _installedItems = MutableStateFlow<List<InstalledMarketItem>>(emptyList())
    internal val installedItems = _installedItems.asStateFlow()

    private val _notifications = MutableStateFlow<List<MarketV2Notification>>(emptyList())
    val notifications: StateFlow<List<MarketV2Notification>> = _notifications.asStateFlow()

    private val _listScrollIndex = MutableStateFlow(0)
    val listScrollIndex: StateFlow<Int> = _listScrollIndex.asStateFlow()

    private val _listScrollOffset = MutableStateFlow(0)
    val listScrollOffset: StateFlow<Int> = _listScrollOffset.asStateFlow()

    val entries: StateFlow<List<MarketV2Entry>> =
        combine(_entries, _searchQuery, _featuredOnly) { entries, query, featuredOnly ->
            val trimmedQuery = query.trim()
            var filtered = entries
            if (!trimmedQuery.isBlank()) {
                filtered = filtered.filter { entry ->
                    entry.title.contains(trimmedQuery, ignoreCase = true) ||
                        entry.description.contains(trimmedQuery, ignoreCase = true) ||
                        entry.detail.contains(trimmedQuery, ignoreCase = true) ||
                        entry.categoryId.contains(trimmedQuery, ignoreCase = true) ||
                        entry.type.contains(trimmedQuery, ignoreCase = true) ||
                        entry.publisherLogin().contains(trimmedQuery, ignoreCase = true)
                }
            }
            if (featuredOnly) {
                filtered = filtered.filter { it.featured }
            }
            filtered
        }.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = emptyList()
        )

    private var entriesJob: Job? = null
    private var currentPage = 0
    private var hasLoadedEntries = false
    fun onSearchQueryChanged(query: String) {
        _searchQuery.value = query
        if (query.isNotBlank() && hasLoadedEntries) loadMoreEntries()
    }

    fun onSortOptionChanged(option: MarketSortOption) {
        if (_sortOption.value == option) return
        _sortOption.value = option
        loadEntries()
    }

    fun onFeaturedOnlyChanged(enabled: Boolean) {
        if (_featuredOnly.value == enabled) return
        _featuredOnly.value = enabled
    }

    fun loadManifest() {
        viewModelScope.launch {
            marketApiService.getManifest().fold(
                onSuccess = { manifest ->
                    _categories.value = manifest.categories.filter { it.id.isNotBlank() }
                },
                onFailure = { error ->
                    _errorMessage.value = error.message ?: "Failed to load market manifest"
                    AppLogger.e(TAG, "Failed to load market manifest", error)
                }
            )
        }
    }

    fun loadEntries() {
        entriesJob?.cancel()
        _hasMore.value = false
        currentPage = 0
        loadEntryPages()
    }

    fun loadEntriesIfNeeded() {
        if (hasLoadedEntries || _isLoading.value) return
        loadEntries()
    }

    fun updateListScrollPosition(index: Int, offset: Int) {
        _listScrollIndex.value = index
        _listScrollOffset.value = offset
    }

    fun loadMoreEntries() {
        if (entriesJob?.isActive == true || !_hasMore.value) return
        loadEntryPages()
    }

    // Browse one page at a time. A search must also inspect pages with no matches so far.
    private fun loadEntryPages() {
        entriesJob = viewModelScope.launch {
            _isLoading.value = currentPage == 0
            _isLoadingMore.value = currentPage > 0
            _errorMessage.value = null
            try {
                do {
                    val next = currentPage + 1
                    val result = loadPage(next)
                    ensureActive()
                    val error = result.exceptionOrNull()
                    if (error != null) {
                        if (next == 1) _entries.value = emptyList()
                        refreshLocalInstallStates(_entries.value)
                        _hasMore.value = currentPage > 0
                        _errorMessage.value = error.message ?: "Failed to load market list"
                        AppLogger.e(TAG, "Failed to load market page $next", error)
                        break
                    }
                    val page = result.getOrThrow()
                    currentPage = next
                    val previous = if (next == 1) emptyList() else _entries.value
                    _entries.value = (previous + page.items.map { it.entry })
                        .distinctBy { it.id }
                        .orderedForCurrentSort()
                    _hasMore.value = currentPage < page.totalPages
                    if (!_hasMore.value || _searchQuery.value.isBlank()) {
                        refreshLocalInstallStates(_entries.value)
                    }
                } while (_searchQuery.value.isNotBlank() && _hasMore.value)
            } finally {
                if (isActive) {
                    hasLoadedEntries = true
                    _isLoading.value = false
                    _isLoadingMore.value = false
                }
            }
        }
    }

    internal suspend fun loadInstalledItems(checkUpdates: Boolean) {
        if (_isLoading.value) return
        _isLoading.value = true
        _errorMessage.value = null
        try {
            val installed = withContext(Dispatchers.IO) {
                installedMarketEntriesById(context, packageManager)
            }
            val previous = _installedItems.value.associateBy { it.marker.entryId }
            val items = installed.map { (id, root) ->
                // A different local version may be newer than the last check.
                val cached = previous[id]?.takeIf {
                    it.marker == root.marker || it.entry?.latestVersion?.id == root.marker.versionId
                }
                InstalledMarketItem(root.marker, root.displayName, cached?.check)
            }
            val results = if (checkUpdates) {
                items.chunked(4).flatMap { batch ->
                    coroutineScope {
                        batch.map { item -> async { checkInstalledItem(item) } }.awaitAll()
                    }
                }
            } else {
                items
            }
            _installedItems.value = results.sortedByDescending { it.hasUpdate }
        } catch (e: Exception) {
            currentCoroutineContext().ensureActive()
            _errorMessage.value = context.getString(R.string.market_error_load_failed)
            AppLogger.e(TAG, "Failed to read installed market entries", e)
        } finally {
            _isLoading.value = false
        }
    }

    private suspend fun checkInstalledItem(item: InstalledMarketItem): InstalledMarketItem {
        val id = item.marker.entryId
        val result = marketApiService.getEntry(id).map { entry ->
            entry?.takeIf {
                it.id == id && it.resolveMarketReviewSnapshot().isPubliclyApproved &&
                    !it.latestVersion?.id.isNullOrBlank() && !it.latestVersion?.version.isNullOrBlank()
            }
        }
        return item.copy(check = result)
    }

    fun loadNotifications() {
        viewModelScope.launch {
            _isLoading.value = true
            try {
                marketApiService.getNotifications(limit = 50, offset = 0).fold(
                    onSuccess = { _notifications.value = it },
                    onFailure = { error ->
                        _errorMessage.value = error.message ?: "Failed to load market notifications"
                        AppLogger.e(TAG, "Failed to load market notifications", error)
                    }
                )
            } finally {
                _isLoading.value = false
            }
        }
    }

    fun installEntry(entry: MarketV2Entry) {
        val entryId = entry.id.trim()
        if (!MarketInstallStateStore.start(entryId)) return
        viewModelScope.launch {
            _errorMessage.value = null
            try {
                installController.install(entry) { stage, progress ->
                    MarketInstallStateStore.update(entryId, stage, progress)
                }
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Failed to install market entry"
                AppLogger.e(TAG, "Failed to install market entry ${entry.id}", e)
            } finally {
                refreshLocalInstallStates(_entries.value)
                MarketInstallStateStore.finish(entryId)
            }
        }
    }

    fun clearError() {
        _errorMessage.value = null
    }

    private suspend fun loadPage(page: Int) =
        when (browseScope.kind) {
            UnifiedMarketListScope.ALL ->
                marketApiService.getAllRankPage(
                    metric = _sortOption.value.toRankMetric(),
                    page = page
                )

            UnifiedMarketListScope.TYPE ->
                marketApiService.getTypeRankPage(
                    type = browseScope.type,
                    metric = _sortOption.value.toRankMetric(),
                    page = page
                )

            UnifiedMarketListScope.CATEGORY ->
                marketApiService.getCategoryRankPage(
                    categoryId = browseScope.categoryId,
                    metric = _sortOption.value.toRankMetric(),
                    page = page
                )

            UnifiedMarketListScope.TYPE_CATEGORY ->
                marketApiService.getTypedCategoryRankPage(
                    type = browseScope.type,
                    categoryId = browseScope.categoryId,
                    metric = _sortOption.value.toRankMetric(),
                    page = page
                )
        }

    private suspend fun refreshLocalInstallStates(entries: List<MarketV2Entry>) {
        if (entries.isEmpty()) {
            _localInstallStates.value = emptyMap()
            return
        }
        _localInstallStates.value =
            withContext(Dispatchers.IO) {
                resolveMarketLocalInstallStates(
                    context = context.applicationContext,
                    packageManager = packageManager,
                    entries = entries
                )
            }
    }

    class Factory(
        private val context: Context,
        private val browseScope: UnifiedMarketBrowseScope
    ) : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            if (modelClass.isAssignableFrom(UnifiedMarketBrowseViewModel::class.java)) {
                @Suppress("UNCHECKED_CAST")
                return UnifiedMarketBrowseViewModel(context, browseScope) as T
            }
            throw IllegalArgumentException("Unknown ViewModel class")
        }
    }

    companion object {
        private const val TAG = "UnifiedMarketBrowseVM"
    }

    private fun List<MarketV2Entry>.orderedForCurrentSort(): List<MarketV2Entry> {
        return when (_sortOption.value) {
            MarketSortOption.UPDATED -> sortedByDescending { it.updatedTimestamp() }
            MarketSortOption.DOWNLOADS -> sortedByDescending { it.stats?.downloads ?: it.downloadCount.takeIf { count -> count > 0 } ?: it.downloads }
            MarketSortOption.LIKES -> sortedByDescending { it.likeCount() }
        }
    }
}

private fun MarketV2Entry.publisherLogin(): String {
    return publisher?.login?.ifBlank { author?.login.orEmpty() }
        ?.ifBlank { publisherId.removePrefix("gh_").ifBlank { authorId.removePrefix("gh_") } }
        .orEmpty()
}

private fun MarketV2Entry.updatedTimestamp(): String {
    return updatedAt ?: publishedAt ?: createdAt.orEmpty()
}

private fun MarketV2Entry.likeCount(): Int {
    return stats?.likes ?: reactions.sumOf { reaction ->
        val key = reaction.reaction.ifBlank { reaction.content }
        if (key == "+1" || key.equals("like", ignoreCase = true)) reaction.total.coerceAtLeast(1) else 0
    }
}
