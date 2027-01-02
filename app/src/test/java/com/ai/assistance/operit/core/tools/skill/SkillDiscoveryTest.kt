package com.ai.assistance.operit.core.tools.skill

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SkillDiscoveryTest {
    @get:Rule
    val skills = TemporaryFolder()

    private fun marker(path: String, fileName: String = "SKILL.md"): File {
        val directory = skills.root.resolve(path)
        directory.mkdirs()
        return directory.resolve(fileName).apply { writeText("---\nname: ${directory.name}\n---") }
    }

    @Test
    fun `flat skills precede duplicates in collections and only empty roots report errors`() {
        val nested = marker("collection/engineering/lint")
        val direct = marker("collection/review", "skill.md")
        val flat = marker("lint")
        val empty = skills.newFolder("empty")
        marker("collection/engineering/deeper/ignored")
        marker(".import_tmp_123/unfinished")
        marker("collection/node_modules/dependency")
        val missing = mutableListOf<File>()

        val files = discoverSkillFiles(skills.root) { missing.add(it) }

        assertEquals(listOf(flat, direct, nested), files.values.toList())
        assertEquals(listOf(empty), missing)
    }

    @Test
    fun `a collection entry and its children are distinct from bundled support files`() {
        val entry = marker("collection")
        val child = marker("collection/review")
        marker("collection/assets/template")
        val files = discoverSkillFiles(skills.root) { error("Unexpected missing marker in $it") }
        assertEquals(listOf(entry, child), files.values.toList())

        val root = skills.root.resolve("collection")
        val skill = SkillPackage("collection", "", root, entry)
        skill.nestedSkillDirectories.add(root.resolve("review"))
        assertEquals(listOf(root.resolve("assets"), entry), skill.listSkillContents(root))
    }
}
