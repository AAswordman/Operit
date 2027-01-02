package com.ai.assistance.operit.core.tools.skill

import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS

private val ignoredDirectories = setOf(".git", ".backup", ".operit", "node_modules", "__pycache__")
private val supportDirectories = setOf("scripts", "references", "assets")

private fun File.isIgnoredDirectory(): Boolean =
    name in ignoredDirectories || name.startsWith(".import_tmp_")

private fun skillFileIn(directory: File): File? =
    listOf("SKILL.md", "skill.md").firstNotNullOfOrNull { name ->
        File(directory, name).takeIf { Files.isRegularFile(it.toPath(), NOFOLLOW_LINKS) }
    }

// The skills directory is depth zero. Visit each level in path order so that a
// collection cannot shadow a shallower skill with the same declared name.
internal fun discoverSkillFiles(
    skillsDir: File,
    maxDepth: Int = 3,
    onMissing: (File) -> Unit
): Map<File, File> {
    fun directories(parent: File): List<File> = parent.listFiles().orEmpty()
        .filter { !it.isIgnoredDirectory() && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS) }
        .sortedBy { it.name }

    if (!Files.isDirectory(skillsDir.toPath(), NOFOLLOW_LINKS)) return emptyMap()
    val matches = linkedMapOf<File, File>()
    val roots = directories(skillsDir)
    val missing = roots.toMutableSet()
    var level = roots.map { it to it }
    for (depth in 1..maxDepth) {
        val next = mutableListOf<Pair<File, File>>()
        for ((root, directory) in level) {
            val skillFile = skillFileIn(directory)
            if (skillFile != null) {
                matches[directory] = skillFile
                missing.remove(root)
            }
            if (depth == maxDepth || directory.name.startsWith('.')) continue

            for (child in directories(directory)) {
                if (child.name.startsWith('.')) continue
                if (skillFile != null && child.name in supportDirectories) continue
                next.add(root to child)
            }
        }
        if (next.isEmpty()) break
        level = next
    }
    missing.filterNot { it.name.startsWith('.') }.forEach(onMissing)
    return matches
}

// A nested skill has its own prompt and file preview. Never follow links into
// another directory when describing the selected skill.
internal fun SkillPackage.listSkillContents(directory: File): List<File> = directory.listFiles().orEmpty()
    .filterNot { child ->
        child in nestedSkillDirectories || Files.isSymbolicLink(child.toPath()) ||
            (child.isDirectory && child.isIgnoredDirectory())
    }
    .sortedWith(compareBy<File>({ !it.isDirectory }, { it.name.lowercase() }))
