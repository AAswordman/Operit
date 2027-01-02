package com.ai.assistance.operit.data.annualreport

import com.ai.assistance.operit.data.model.Memory
import com.ai.assistance.operit.data.model.MemoryLink
import com.ai.assistance.operit.data.model.Memory_
import io.objectbox.BoxStore
import java.time.ZoneId
import java.util.Date

/** 每个空间独立解析 ObjectBox ID。只把年度节点之间的关联传给本地页面。 */
internal class AnnualMemoryGraph {
    private class Node(val title: String, val createdAt: Date) {
        val neighbors = mutableSetOf<Node>()
    }

    private val nodes = mutableListOf<Node>()
    val size: Long get() = nodes.size.toLong()

    fun addSpace(store: BoxStore, start: Date, end: Date) {
        store.runInReadTx {
            val byId = mutableMapOf<Long, Node>()
            val box = store.boxFor(Memory::class.java)
            val inYear = Memory_.createdAt.greaterOrEqual(start).and(Memory_.createdAt.less(end))
            box.query(inYear).build().use { query ->
                query.forEach { memory ->
                    byId[memory.id] = Node(memory.title.take(48), memory.createdAt)
                }
            }
            if (byId.isEmpty()) return@runInReadTx
            store.boxFor(MemoryLink::class.java).query().build().use { query ->
                query.forEach { link ->
                    val from = byId[link.source.targetId]
                    val to = byId[link.target.targetId]
                    if (from != null && to != null && from !== to) {
                        from.neighbors.add(to)
                        to.neighbors.add(from)
                    }
                }
            }
            nodes.addAll(byId.values)
        }
    }

    fun map(zone: ZoneId): MemoryMap {
        // 保留全图计数，限制 WebView 中同时可点击的星数。反向和同一对节点的多种关系只画一条线。
        val visible = nodes.sortedWith(
            compareByDescending<Node> { it.neighbors.size }.thenBy { it.createdAt }
        ).take(160)
        val positions = visible.withIndex().associate { it.value to it.index }
        val edges = mutableListOf<MemoryEdge>()
        val stars = visible.mapIndexed { index, node ->
            for (neighbor in node.neighbors) {
                val other = positions[neighbor] ?: continue
                if (other > index) edges.add(MemoryEdge(index, other))
            }
            MemoryStar(node.title, node.createdAt.toInstant().atZone(zone).toLocalDate().toString(), node.neighbors.size)
        }
        return MemoryMap(stars, edges, nodes.sumOf { it.neighbors.size } / 2)
    }
}
