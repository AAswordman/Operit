package com.ai.assistance.operit.ui.main.layout

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalDragOrCancellation
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.ai.assistance.operit.ui.common.NavItem
import com.ai.assistance.operit.ui.main.navigation.NavigationEntrySpec
import com.ai.assistance.operit.ui.main.components.CollapsedDrawerContent
import com.ai.assistance.operit.ui.main.components.DrawerContent
import com.ai.assistance.operit.ui.main.components.rememberNavigationDrawerAppearance
import com.ai.assistance.operit.ui.main.screens.Screen
import com.ai.assistance.operit.ui.theme.waterGlass
import kotlinx.coroutines.CoroutineScope

/** Layout for tablet devices with a permanent side navigation drawer */
@Composable
fun TabletLayout(
        selectedItem: NavItem?,
        isTabletSidebarExpanded: Boolean,
        navItems: List<NavItem>,
        pluginSidebarEntries: List<NavigationEntrySpec>,
        selectedRouteId: String,
        isNetworkAvailable: Boolean,
        networkType: String,
        scope: CoroutineScope,
        drawerState: androidx.compose.material3.DrawerState,
        tabletSidebarWidth: androidx.compose.ui.unit.Dp,
        collapsedTabletSidebarWidth: androidx.compose.ui.unit.Dp,
        onDrawerItemSelected: (Screen) -> Unit,
        onNavigationEntrySelected: (NavigationEntrySpec) -> Unit,
        onToggleSidebar: () -> Unit,
        content: @Composable () -> Unit
) {
        val drawerAppearance = rememberNavigationDrawerAppearance()
        val sidebarWidthAnimationDurationMillis = 280
        val sidebarContentFadeDurationMillis = 160
        var isSidebarWidthExpanded by remember { mutableStateOf(isTabletSidebarExpanded) }
        var isSidebarContentExpanded by remember { mutableStateOf(isTabletSidebarExpanded) }

        LaunchedEffect(isTabletSidebarExpanded) {
                if (isTabletSidebarExpanded) {
                        isSidebarWidthExpanded = true
                        kotlinx.coroutines.delay(sidebarWidthAnimationDurationMillis.toLong())
                        isSidebarContentExpanded = true
                } else {
                        isSidebarContentExpanded = false
                        kotlinx.coroutines.delay(sidebarContentFadeDurationMillis.toLong())
                        isSidebarWidthExpanded = false
                }
        }

        // 计算侧边栏的动画宽度，轻微调整动画时间为280ms，保持原有效果但稍快
        val animatedSidebarWidth by
                animateDpAsState(
                        targetValue =
                                if (isSidebarWidthExpanded) tabletSidebarWidth
                                else collapsedTabletSidebarWidth,
                        animationSpec = tween(durationMillis = sidebarWidthAnimationDurationMillis),
                        label = "sidebarWidth"
                )

        val sidebarGestures = Modifier.pointerInput(isTabletSidebarExpanded) {
                val edgeSwipeWidthPx = 24.dp.toPx()
                val sidebarSwipeThresholdPx = 40.dp.toPx()
                awaitEachGesture {
                        // 快速滑动超过触摸阈值时，手指可能已经离开边缘，按最初落点判断。
                        val down = awaitFirstDown(requireUnconsumed = false)
                        if (!isTabletSidebarExpanded && down.position.x > edgeSwipeWidthPx) {
                                return@awaitEachGesture
                        }
                        var drag = awaitHorizontalTouchSlopOrCancellation(down.id) { change, _ ->
                                change.consume()
                        } ?: return@awaitEachGesture
                        while (drag.pressed && drag.id == down.id) {
                                val totalDragPx = drag.position.x - down.position.x
                                val distance = if (isTabletSidebarExpanded) -totalDragPx else totalDragPx
                                if (distance >= sidebarSwipeThresholdPx) {
                                        onToggleSidebar()
                                        break
                                }
                                drag = awaitHorizontalDragOrCancellation(drag.id) ?: break
                                drag.consume()
                        }
                }
        }

        // 使用Box作为顶层容器，这样可以允许子元素重叠
        Box(modifier = Modifier.fillMaxSize()) {
                // 计算主内容区域的宽度（屏幕宽度减去侧边栏宽度），轻微调整动画时间
                val contentWidth by
                        animateDpAsState(
                                targetValue =
                                        if (isSidebarWidthExpanded)
                                                androidx.compose.ui.platform.LocalConfiguration
                                                        .current
                                                        .screenWidthDp
                                                        .dp - tabletSidebarWidth + 1.dp // 增加1dp解决右侧白线问题
                                        else
                                                androidx.compose.ui.platform.LocalConfiguration
                                                        .current
                                                        .screenWidthDp
                                                        .dp - collapsedTabletSidebarWidth + 1.dp, // 增加1dp解决右侧白线问题
                                animationSpec = tween(durationMillis = sidebarWidthAnimationDurationMillis),
                                label = "contentWidth"
                        )

                // 侧边栏区域，使用动画宽度，无圆角以完全遮住背景
                Surface(
                        modifier =
                                Modifier.width(animatedSidebarWidth)
                                        .fillMaxHeight()
                                        // 手势绑定在侧栏本身，避免主内容的横向手势被拦截。
                                        .then(sidebarGestures)
                                        .waterGlass(
                                                enabled = drawerAppearance.waterGlassEnabled,
                                                shape = MaterialTheme.shapes.medium,
                                                containerColor = drawerAppearance.containerColor,
                                                shadowElevation = 4.dp,
                                                borderWidth = 0.7.dp,
                                                overlayAlphaBoost = 0.04f
                                        )
                                        .zIndex(2f), // 确保侧边栏在主内容之上
                        shadowElevation = if (drawerAppearance.waterGlassEnabled) 0.dp else 4.dp,
                        color =
                                if (drawerAppearance.waterGlassEnabled) Color.Transparent
                                else drawerAppearance.containerColor
                ) {
                        Crossfade(
                                targetState = isSidebarContentExpanded,
                                animationSpec = tween(durationMillis = sidebarContentFadeDurationMillis),
                                label = "sidebarContent"
                        ) { isContentExpanded ->
                                if (isContentExpanded) {
                                        DrawerContent(
                                                navItems = navItems,
                                                pluginEntries = pluginSidebarEntries,
                                                selectedItem = selectedItem,
                                                selectedRouteId = selectedRouteId,
                                                isNetworkAvailable = isNetworkAvailable,
                                                networkType = networkType,
                                                appearance = drawerAppearance,
                                                scope = scope,
                                                drawerState = drawerState,
                                                onScreenSelected = onDrawerItemSelected,
                                                onNavigationEntrySelected = onNavigationEntrySelected
                                        )
                                } else {
                                        CollapsedDrawerContent(
                                                navItems = navItems,
                                                pluginEntries = pluginSidebarEntries,
                                                selectedItem = selectedItem,
                                                selectedRouteId = selectedRouteId,
                                                isNetworkAvailable = isNetworkAvailable,
                                                appearance = drawerAppearance,
                                                onScreenSelected = onDrawerItemSelected,
                                                onNavigationEntrySelected = onNavigationEntrySelected
                                        )
                                }
                        }
                }

                // 主内容区域 - 使用width+offset方式，保留稳定的布局
                Box(
                        modifier =
                                Modifier.width(contentWidth)
                                        .fillMaxHeight()
                                        .offset(x = animatedSidebarWidth)
                                        .zIndex(1f)
                ) {
                        content()
                }
        }
}
