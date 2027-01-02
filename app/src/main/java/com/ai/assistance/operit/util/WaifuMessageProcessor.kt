package com.ai.assistance.operit.util

import android.content.Context
import com.ai.assistance.operit.data.preferences.ActivePromptManager
import com.ai.assistance.operit.data.repository.CustomEmojiRepository
import com.ai.assistance.operit.ui.common.markdown.XmlRenderPluginRegistry
import com.ai.assistance.operit.util.markdown.MarkdownProcessorType
import com.ai.assistance.operit.util.stream.Stream
import com.ai.assistance.operit.util.stream.stream
import com.ai.assistance.operit.util.streamnative.NativeMarkdownSplitter
import com.ai.assistance.operit.util.streamnative.nativeMarkdownSplitByBlock
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import java.io.File

/**
 * Waifu模式消息处理器
 * 负责将AI回复按句号分割并模拟逐句发送
 */
object WaifuMessageProcessor {
    private const val URL_CHARS = "[A-Za-z0-9._~:/?#\\[\\]@!$&'()*+,;=%-]"
    private const val ENTITY_PLACEHOLDER_PREFIX = "{WAIFUENTITY:"
    private const val ENTITY_PLACEHOLDER_SUFFIX = "}"
    private const val MAX_TYPING_DELAY_MS = 3000L
    private val FENCED_CODE_BLOCK_REGEX =
        Regex(
            "^ {0,3}(`{3,})[^\\r\\n`]*\\r?\\n[\\s\\S]*?^ {0,3}\\1`*[ \\t]*(?=\\r?$)",
            RegexOption.MULTILINE,
        )
    private val UNCLOSED_FENCED_CODE_BLOCK_REGEX =
        Regex(
            "^ {0,3}`{3,}[^\\r\\n`]*(?:\\r?\\n[\\s\\S]*)?\\z",
            RegexOption.MULTILINE,
        )
    private val emotionRegex = Regex("<emotion>([^<]+)</emotion>", RegexOption.IGNORE_CASE)
    private val SENTENCE_SPLIT_REGEX =
        Regex("(?<=[。！？~～])(?![\"'”’」』])|(?<=[!?])(?![\"'”’」』])|(?<=\\.)(?![.\\d\"'”’」』])|(?<=\\.)$|(?<=\\.{3})|(?<=[…](?![…]))")
    private val SENTENCE_END_REGEX =
        Regex("(?:[。！？~～.!?…]|\\.{3})\\s*$")
    private val LIST_MARKER = Regex("""(?:\d+\.|[-*+])(?:\s+.*)?""")
    private val HORIZONTAL_RULE_REGEX = Regex("^[-_*]{3,}$")
    private val MARKDOWN_ENTITY_REGEX = Regex("""!?\[[^\]]*?\]\([^)]*?\)""")
    private val BARE_URL_REGEX = Regex("""https?://$URL_CHARS+""")
    private val EMAIL_ADDRESS_REGEX = Regex("""[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}""")
    private val DOMAIN_URL_REGEX =
        Regex("""(?<![@\w])(?:www\.)?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?::\d+)?(?:[/?#]$URL_CHARS*)?""")
    private val ENTITY_PLACEHOLDER_REGEX =
        Regex("${Regex.escape(ENTITY_PLACEHOLDER_PREFIX)}\\d+${Regex.escape(ENTITY_PLACEHOLDER_SUFFIX)}")

    /**
     * 不能按"插件渲染标签"放行的内部标签：控制信息、上下文包装标签，以及仍由
     * 表情转换链路单独处理的 emotion。即使插件注册了同名渲染器，这些标签也必须
     * 继续被过滤，否则思考过程、工具调用、附件上下文会重新出现在聊天气泡里。
     */
    private val nonRenderableXmlTags =
        setOf(
            "think",
            "thinking",
            "search",
            "tool",
            "tool_result",
            "status",
            "meta",
            "emotion",
            "memory",
            "attachment",
            "workspace_attachment",
            "proxy_sender",
            "reply_to",
            "content",
            "error",
            "param",
        )
    
    private var customEmojiRepository: CustomEmojiRepository? = null
    private var activePromptManager: ActivePromptManager? = null

    // Re-evaluating a snapshot must not pick a different sticker for an already displayed emotion.
    private fun replyEmojiResolver(): (String) -> String? {
        val paths = mutableMapOf<String, String?>()
        return { emotion ->
            if (emotion !in paths) paths[emotion] = getRandomEmojiPath(emotion)
            paths[emotion]
        }
    }

    class StreamingSession(
        private val removePunctuation: Boolean = false
    ) {
        private val emittedSegments = mutableListOf<String>()
        private val resolveEmoji = replyEmojiResolver()

        fun collectStableSegments(content: String): List<String> {
            return collectSegments(
                splitMessageBySentencesInternal(
                    content = buildRenderableContentForWaifu(content),
                    resolveEmoji = resolveEmoji,
                    removePunctuation = removePunctuation,
                    includeTrailingIncomplete = false,
                )
            )
        }

        fun collectFinalSegments(content: String): List<String> {
            return collectSegments(
                splitMessageBySentencesInternal(
                    content = buildRenderableContentForWaifu(content),
                    resolveEmoji = resolveEmoji,
                    removePunctuation = removePunctuation,
                    includeTrailingIncomplete = true,
                )
            )
        }

        private fun collectSegments(segments: List<String>): List<String> {
            if (segments.isEmpty()) {
                return emptyList()
            }

            if (segments.size < emittedSegments.size) {
                AppLogger.w(
                    "WaifuMessageProcessor",
                    "流式分句结果短于已输出结果，忽略本次快照: emitted=${emittedSegments.size}, current=${segments.size}"
                )
                return emptyList()
            }

            val prefixMatches =
                emittedSegments.indices.all { index ->
                    emittedSegments[index] == segments[index]
                }
            if (!prefixMatches) {
                AppLogger.w(
                    "WaifuMessageProcessor",
                    "流式分句前缀发生变化，忽略不可回滚的增量输出"
                )
                return emptyList()
            }

            val newSegments = segments.drop(emittedSegments.size)
            emittedSegments.addAll(newSegments)
            return newSegments
        }
    }

    fun streamSegments(
        sourceStream: Stream<String>,
        removePunctuation: Boolean = false,
    ): Stream<String> = streamSegmentsWithTypingQueue(
        sourceStream = sourceStream,
        removePunctuation = removePunctuation,
        charDelayMs = 0,
    )

    /**
     * Ensure a BLOCK_LATEX body carries a recognized block delimiter pair.
     *
     * `StreamMarkdownBlockLaTeXPlugin` strips the `$$…$$` delimiters from its output while
     * `StreamMarkdownBlockBracketLaTeXPlugin` keeps `\[…\]`. In Waifu mode the block content
     * is flattened back into a raw string buffer that is later re-parsed by the same block
     * splitter and, ultimately, rendered by `StreamMarkdownRenderer`. Without delimiters the
     * body is indistinguishable from plain text and the LaTeX renderer never fires. This
     * helper re-attaches `$$` around the body when neither `$$…$$` nor `\[…\]` is present.
     * Leading and trailing whitespace are preserved so the block still nests correctly inside
     * the surrounding buffer.
     */
    internal fun ensureBlockLatexDelimiters(rawContent: String): String {
        if (rawContent.isEmpty()) return rawContent
        val start = rawContent.indexOfFirst { !it.isWhitespace() }
        if (start < 0) return rawContent
        val end = rawContent.indexOfLast { !it.isWhitespace() } + 1
        val body = rawContent.substring(start, end)
        val hasBracketDelims = body.length >= 4 && body.startsWith("\\[") && body.endsWith("\\]")
        val hasDollarDelims = body.length >= 4 && body.startsWith("$$") && body.endsWith("$$")
        if (hasBracketDelims || hasDollarDelims) {
            return rawContent
        }
        // A lone delimiter marker has no interior to wrap; leave it untouched.
        if (body == "$$" || body == "\\[" || body == "\\]") {
            return rawContent
        }
        return rawContent.substring(0, start) + "$$" + body + "$$" + rawContent.substring(end)
    }

    internal fun calculateTypingDelayMs(
        segmentLength: Int,
        charDelayMs: Int,
        isFirstSegment: Boolean,
    ): Long {
        if (isFirstSegment || segmentLength <= 0 || charDelayMs <= 0) {
            return 0L
        }

        return (segmentLength.toLong() * charDelayMs.toLong()).coerceAtMost(MAX_TYPING_DELAY_MS)
    }

    fun streamSegmentsWithTypingQueue(
        sourceStream: Stream<String>,
        removePunctuation: Boolean = false,
        charDelayMs: Int,
    ): Stream<String> = stream {
        // Tool/HTTP delta consumers remain append-only; their final full response is collected
        // from the revisable source. The chat UI consumes Retain updates as well as Append.
        streamSegmentUpdatesWithTypingQueue(
            sourceStream = sourceStream,
            removePunctuation = removePunctuation,
            charDelayMs = charDelayMs,
        ).collect { update ->
            if (update is WaifuSegmentUpdate.Append) emit(update.content)
        }
    }

    internal fun streamSegmentUpdatesWithTypingQueue(
        sourceStream: Stream<String>,
        removePunctuation: Boolean = false,
        charDelayMs: Int,
    ): Stream<WaifuSegmentUpdate> {
        val resolveEmoji = replyEmojiResolver()
        return streamWaifuUpdates(
            sourceStream = sourceStream,
            splitSnapshot = { content, final ->
                val session = NativeMarkdownSplitter.createBlockSession()
                val renderable = try {
                    buildRenderableSnapshot(content, final, session.push(content))
                } finally {
                    session.destroy()
                }
                val segments = splitMessageBySentencesInternal(
                    content = buildRenderableContentForWaifu(renderable),
                    removePunctuation = false,
                    includeTrailingIncomplete = final,
                    resolveEmoji = resolveEmoji,
                )
                if (removePunctuation) {
                    segments.map(::removeSentenceEndPunctuation).filter { it.isNotBlank() }
                } else {
                    segments
                }
            },
            typingDelayMs = { length, first -> calculateTypingDelayMs(length, charDelayMs, first) },
        )
    }

    /** Replays native block events without treating the current live snapshot as an EOF. */
    internal fun buildRenderableSnapshot(
        content: String,
        final: Boolean,
        nativeSegments: IntArray,
    ): String {
        val renderable = StringBuilder()
        val block = StringBuilder()
        var activeType: MarkdownProcessorType? = null

        fun closeBlock() {
            when (activeType) {
                MarkdownProcessorType.XML_BLOCK -> {
                    val xml = block.toString()
                    if (isRenderableWaifuXmlBlock(xml) || isRenderablePluginXmlContent(xml)) renderable.append(xml)
                }
                MarkdownProcessorType.BLOCK_LATEX ->
                    renderable.append(ensureBlockLatexDelimiters(block.toString()))
                else -> renderable.append(block)
            }
            block.setLength(0)
            activeType = null
        }

        require(nativeSegments.size % 3 == 0)
        for (index in nativeSegments.indices step 3) {
            val ordinal = nativeSegments[index]
            if (ordinal < 0) {
                closeBlock()
                continue
            }
            val type = MarkdownProcessorType.entries[ordinal]
            if (type != activeType) {
                closeBlock()
                activeType = type
            }
            val piece = content.substring(nativeSegments[index + 1], nativeSegments[index + 2])
            when (type) {
                MarkdownProcessorType.XML_BLOCK,
                MarkdownProcessorType.CODE_BLOCK,
                MarkdownProcessorType.TABLE,
                MarkdownProcessorType.IMAGE,
                MarkdownProcessorType.BLOCK_LATEX -> block.append(piece)
                else -> renderable.append(piece)
            }
        }
        // A live native session has not closed its active protected block yet. Publishing it
        // here would flash partial code/tables/LaTeX and recreate their bubbles on every chunk.
        if (final) closeBlock()
        return renderable.toString()
    }

    fun streamTtsText(sourceStream: Stream<String>): Stream<Char> = stream {
        var lastCharWasNewline = true

        suspend fun emitText(text: String) {
            text.forEach { char ->
                val isCurrentCharNewline = char == '\n'
                if (isCurrentCharNewline) {
                    if (!lastCharWasNewline) {
                        emit('\n')
                        lastCharWasNewline = true
                    }
                } else if (char.isWhitespace() && lastCharWasNewline) {
                    Unit
                } else {
                    emit(char)
                    lastCharWasNewline = false
                }
            }
        }

        sourceStream.nativeMarkdownSplitByBlock().collect { blockGroup ->
            val blockType = blockGroup.tag ?: MarkdownProcessorType.PLAIN_TEXT
            when (blockType) {
                MarkdownProcessorType.XML_BLOCK,
                MarkdownProcessorType.CODE_BLOCK -> {
                    blockGroup.stream.collect { }
                    if (!lastCharWasNewline) {
                        emit('\n')
                        lastCharWasNewline = true
                    }
                }

                else -> {
                    blockGroup.stream.collect { piece ->
                        emitText(piece)
                    }
                }
            }
        }
    }

    private fun removeSentenceEndPunctuation(sentence: String): String {
        val trimmed = sentence.trim()
        return if (trimmed.endsWith("...")) {
            trimmed
        } else {
            trimmed.replace(Regex("[。！？.!?]+$"), "").trim()
        }
    }
    
    /**
     * 初始化处理器（需要在应用启动时调用）
     */
    fun initialize(appContext: Context) {
        customEmojiRepository = CustomEmojiRepository.getInstance(appContext)
        activePromptManager = ActivePromptManager.getInstance(appContext)
    }
    
    /**
     * 将完整的消息按句号分割成句子
     * @param content 完整的消息内容
     * @param removePunctuation 是否移除标点符号
     * @return 分割后的句子列表
     */
    fun splitMessageBySentences(content: String, removePunctuation: Boolean = false): List<String> {
        return splitMessageBySentencesInternal(
            content = buildRenderableContentForWaifu(content),
            removePunctuation = removePunctuation,
            includeTrailingIncomplete = true,
        )
    }

    fun splitStableMessageSegments(content: String, removePunctuation: Boolean = false): List<String> {
        return splitMessageBySentencesInternal(
            content = buildRenderableContentForWaifu(content),
            removePunctuation = removePunctuation,
            includeTrailingIncomplete = false,
        )
    }

    private fun splitMessageBySentencesInternal(
        content: String,
        removePunctuation: Boolean,
        includeTrailingIncomplete: Boolean,
        resolveEmoji: (String) -> String? = ::getRandomEmojiPath,
    ): List<String> {
        if (content.isBlank()) return emptyList()

        val entities = mutableListOf<String>()

        fun createPlaceholder(value: String): String {
            val placeholder = "$ENTITY_PLACEHOLDER_PREFIX${entities.size}$ENTITY_PLACEHOLDER_SUFFIX"
            entities.add(value)
            return placeholder
        }

        fun protectMatches(source: String, regex: Regex): String =
            regex.replace(source) { matchResult ->
                val (protectedValue, trailingPunctuation) =
                    splitTrailingProtectedText(matchResult.value)

                if (protectedValue.isBlank()) {
                    matchResult.value
                } else {
                    createPlaceholder(protectedValue) + trailingPunctuation
                }
            }

        // 1. 将Markdown实体、URL和邮箱替换为占位符，以保护它们不被错误分割
        var contentWithPlaceholders =
            MARKDOWN_ENTITY_REGEX.replace(content) { createPlaceholder(it.value) }
        contentWithPlaceholders = protectMatches(contentWithPlaceholders, BARE_URL_REGEX)
        contentWithPlaceholders = protectMatches(contentWithPlaceholders, EMAIL_ADDRESS_REGEX)
        contentWithPlaceholders = protectMatches(contentWithPlaceholders, DOMAIN_URL_REGEX)
        
        // 2. 首先分离表情包和文本内容（在处理占位符版本的内容上）
        val segments = splitIntoSegments(contentWithPlaceholders)
        val hasFollowingStableBoundarySegment =
            BooleanArray(segments.size).also { flags ->
                var seenStableBoundarySegment = false
                for (index in segments.indices.reversed()) {
                    flags[index] = seenStableBoundarySegment
                    if (
                        segmentProducesOutput(segments[index], resolveEmoji) &&
                        segments[index].blockType.canCloseStableTextAtBlockBoundary()
                    ) {
                        seenStableBoundarySegment = true
                    }
                }
            }

        val resultWithPlaceholders = mutableListOf<String>()

        for ((segmentIndex, segment) in segments.withIndex()) {
            if (segment.isProtected) {
                val block = segment.content.trim('\n', '\r')
                if (block.isNotBlank()) {
                    resultWithPlaceholders.add(block)
                }
                continue
            }

            val contentWithoutThinking = ChatUtils.removeThinkingContent(segment.content)
            if (contentWithoutThinking.isBlank()) continue

            val separatedContent = separateEmotionAndText(contentWithoutThinking, resolveEmoji)

            for (item in separatedContent) {
                // 如果这个item是表情包（包含![开头的），直接添加
                if (item.startsWith("![")) {
                    resultWithPlaceholders.add(item)
                    continue
                }

                // 对于文本内容，进行正常的清理和分句处理
                val cleanedContent = cleanContentForWaifu(item)

                if (cleanedContent.isBlank()) continue

                var sentences = splitPlainTextIntoSentences(cleanedContent, removePunctuation = removePunctuation)

                if (shouldSplitStructuredMarkdownLines(item, sentences)) {
                    sentences = splitStructuredMarkdownLines(item, removePunctuation = removePunctuation)
                }

                if (!includeTrailingIncomplete && sentences.isNotEmpty()) {
                    val unclosedInlineMarkdownStart = findLastUnclosedInlineMarkdownStart(item)
                    if (unclosedInlineMarkdownStart != null) {
                        val stableRawContent = item.substring(0, unclosedInlineMarkdownStart)
                        val stableCleanedContent = cleanContentForWaifu(stableRawContent)
                        sentences =
                            splitStableSentencesForRawContent(
                                rawContent = stableRawContent,
                                cleanedContent = stableCleanedContent,
                                removePunctuation = removePunctuation,
                                segment = segment,
                                hasFollowingStableBoundarySegment =
                                    hasFollowingStableBoundarySegment[segmentIndex]
                            )
                    } else if (
                        shouldHoldLastStableSentence(
                            rawContent = item,
                            cleanedContent = cleanedContent,
                            segment = segment,
                            hasFollowingStableBoundarySegment =
                                hasFollowingStableBoundarySegment[segmentIndex]
                        )
                    ) {
                        sentences = sentences.dropLast(1)
                    }
                }

                resultWithPlaceholders.addAll(sentences)
            }
        }
        
        // 3.5. 合并仅包含标点符号的句子到前一句
        val mergedResultWithPlaceholders = mergePunctuationOnlySegments(resultWithPlaceholders)
        
        // 4. 将占位符恢复为原始的Markdown实体
        val finalResult = mergedResultWithPlaceholders.map { sentence ->
            var currentSentence = sentence
            val placeholderRegex =
                Regex(
                    "${Regex.escape(ENTITY_PLACEHOLDER_PREFIX)}(\\d+)${Regex.escape(ENTITY_PLACEHOLDER_SUFFIX)}"
                )
            
            // 循环替换，以处理一个句子中可能存在的多个占位符
            while (placeholderRegex.containsMatchIn(currentSentence)) {
                currentSentence = placeholderRegex.replace(currentSentence) { matchResult ->
                    val index = matchResult.groupValues[1].toInt()
                    
                    if (index < entities.size) {
                        entities[index]
                    } else {
                        matchResult.value // 理论上不会发生，作为安全回退
                    }
                }
            }
            currentSentence
        }

        return finalResult
    }

    private fun splitTrailingProtectedText(value: String): Pair<String, String> {
        if (value.isEmpty()) {
            return "" to ""
        }

        var splitIndex = value.length
        while (splitIndex > 0 && value[splitIndex - 1] in TRAILING_PROTECTED_TEXT_CHARS) {
            splitIndex--
        }

        return value.substring(0, splitIndex) to value.substring(splitIndex)
    }

    private fun splitPlainTextIntoSentences(
        cleanedContent: String,
        removePunctuation: Boolean,
    ): List<String> {
        if (cleanedContent.isBlank()) {
            return emptyList()
        }

        var sentences =
            cleanedContent.split(SENTENCE_SPLIT_REGEX)
                .filter { it.isNotBlank() }
                .map { it.trim() }

        if (removePunctuation) {
            sentences =
                sentences
                    .map { sentence ->
                        if (sentence.endsWith("...")) {
                            sentence.trim()
                        } else {
                            sentence.replace(Regex("[。！？.!?]+$"), "").trim()
                        }
                    }
                    .filter { it.isNotBlank() }
        }

        return sentences
    }

    private fun mergePunctuationOnlySegments(segments: List<String>): MutableList<String> {
        val mergedSegments = mutableListOf<String>()
        if (segments.isEmpty()) {
            return mergedSegments
        }

        mergedSegments.add(segments[0])
        for (i in 1 until segments.size) {
            val currentSentence = segments[i]
            val trimmedSentence = currentSentence.trim()
            if (trimmedSentence.isNotEmpty() && trimmedSentence.matches(Regex("^[。！？~～.!?…]+$"))) {
                val lastIndex = mergedSegments.size - 1
                val lastSentence = mergedSegments[lastIndex]
                if (!lastSentence.contains('\n') && !lastSentence.contains('\r')) {
                    mergedSegments[lastIndex] = lastSentence + currentSentence
                } else {
                    mergedSegments.add(currentSentence)
                }
            } else {
                mergedSegments.add(currentSentence)
            }
        }

        return mergedSegments
    }

    private fun shouldSplitStructuredMarkdownLines(
        content: String,
        sentences: List<String>,
    ): Boolean {
        if (sentences.size != 1) {
            return false
        }

        val nonEmptyLines =
            content.lineSequence()
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .toList()

        if (nonEmptyLines.size < 2) {
            return false
        }

        return nonEmptyLines.any { line ->
            isUrlOrEmailLine(cleanStructuredMarkdownLine(line))
        }
    }

    private fun splitStructuredMarkdownLines(
        content: String,
        removePunctuation: Boolean,
    ): List<String> {
        val results = mutableListOf<String>()

        content.lineSequence().forEach { rawLine ->
            val trimmedLine = rawLine.trim()
            if (trimmedLine.isEmpty() || HORIZONTAL_RULE_REGEX.matches(trimmedLine)) {
                return@forEach
            }

            val cleanedLine = cleanStructuredMarkdownLine(trimmedLine)
            if (cleanedLine.isBlank()) {
                return@forEach
            }

            val lineContent = cleanContentForWaifu(cleanedLine)
            results.addAll(splitPlainTextIntoSentences(lineContent, removePunctuation))
        }

        return mergePunctuationOnlySegments(results)
    }

    private fun cleanStructuredMarkdownLine(line: String): String =
        line
            .trim()
            .replace(Regex("^#+\\s*"), "")
            .replace(Regex("^>\\s*"), "")
            .replace(Regex("^(?:[\\-*+]\\s+|\\d+\\.\\s+)"), "")
            .replace(Regex("^\\*\\*(.+)\\*\\*$"), "$1")
            .replace(Regex("^__(.+)__$"), "$1")
            .replace(Regex("^~~(.+)~~$"), "$1")
            .trim()

    private fun getLastVisibleLine(content: String): String =
        content.lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .lastOrNull()
            ?: ""

    private fun lineAllowsStableWithoutSentenceEnding(line: String): Boolean {
        val trimmedLine = line.trim()
        if (trimmedLine.isEmpty()) {
            return false
        }

        if (
            trimmedLine.startsWith("```") ||
            trimmedLine.startsWith("|") ||
            trimmedLine.startsWith("$$") ||
            Regex("^(?:#+\\s*|>\\s*|[-*+]\\s+|\\d+\\.\\s+)").containsMatchIn(trimmedLine)
        ) {
            return true
        }

        return isUrlOrEmailLine(cleanStructuredMarkdownLine(trimmedLine))
    }

    private fun isUrlOrEmailLine(line: String): Boolean {
        val trimmedLine = line.trim()
        if (trimmedLine.isEmpty()) {
            return false
        }

        return BARE_URL_REGEX.containsMatchIn(trimmedLine) ||
            DOMAIN_URL_REGEX.containsMatchIn(trimmedLine) ||
            EMAIL_ADDRESS_REGEX.containsMatchIn(trimmedLine) ||
            ENTITY_PLACEHOLDER_REGEX.containsMatchIn(trimmedLine)
    }

    private fun hasStableSentenceEnding(content: String): Boolean {
        return SENTENCE_END_REGEX.containsMatchIn(content.trimEnd())
    }

    private fun splitStableSentencesForRawContent(
        rawContent: String,
        cleanedContent: String,
        removePunctuation: Boolean,
        segment: Segment,
        hasFollowingStableBoundarySegment: Boolean,
    ): List<String> {
        if (cleanedContent.isBlank()) {
            return emptyList()
        }

        var stableSentences =
            splitPlainTextIntoSentences(cleanedContent, removePunctuation = removePunctuation)

        if (shouldSplitStructuredMarkdownLines(rawContent, stableSentences)) {
            stableSentences =
                splitStructuredMarkdownLines(rawContent, removePunctuation = removePunctuation)
        }

        if (
            stableSentences.isNotEmpty() &&
            shouldHoldLastStableSentence(
                rawContent = rawContent,
                cleanedContent = cleanedContent,
                segment = segment,
                hasFollowingStableBoundarySegment = hasFollowingStableBoundarySegment
            )
        ) {
            stableSentences = stableSentences.dropLast(1)
        }

        return stableSentences
    }

    private fun shouldHoldLastStableSentence(
        rawContent: String,
        cleanedContent: String,
        segment: Segment,
        hasFollowingStableBoundarySegment: Boolean,
    ): Boolean {
        val lastLine = getLastVisibleLine(rawContent)
        // A trailing "1." can still become a list marker when the next chunk starts with a space.
        if (!hasFollowingStableBoundarySegment) {
            val isList = segment.blockType == MarkdownProcessorType.ORDERED_LIST ||
                segment.blockType == MarkdownProcessorType.UNORDERED_LIST
            val startsWithMarker = LIST_MARKER.matches(lastLine)
            if (startsWithMarker && lastLine.none { it.isWhitespace() }) return true
            if (isList || startsWithMarker) return !hasStableSentenceEnding(cleanedContent)
        }
        return !hasStableSentenceEnding(cleanedContent) &&
            !lineAllowsStableWithoutSentenceEnding(lastLine) &&
            !segment.canUseBlockBoundaryAsStableEnding(
                hasFollowingStableBoundarySegment = hasFollowingStableBoundarySegment
            )
    }

    private fun findLastUnclosedInlineMarkdownStart(content: String): Int? {
        val trimmedContent = content.trimEnd()
        if (trimmedContent.isEmpty()) {
            return null
        }

        return listOf("**", "__", "~~", "`")
            .mapNotNull { delimiter -> findLastUnclosedDelimiterStart(trimmedContent, delimiter) }
            .maxOrNull()
    }

    private fun findLastUnclosedDelimiterStart(content: String, delimiter: String): Int? {
        val starts = mutableListOf<Int>()
        var index = 0
        while (index <= content.length - delimiter.length) {
            val foundIndex = content.indexOf(delimiter, startIndex = index)
            if (foundIndex < 0) {
                break
            }

            if (!isEscaped(content, foundIndex)) {
                starts.add(foundIndex)
            }
            index = foundIndex + delimiter.length
        }

        if (starts.size % 2 == 0) {
            return null
        }

        return starts.lastOrNull()
    }

    private fun isEscaped(content: String, index: Int): Boolean {
        var slashCount = 0
        var cursor = index - 1
        while (cursor >= 0 && content[cursor] == '\\') {
            slashCount += 1
            cursor -= 1
        }

        return slashCount % 2 == 1
    }

    private fun segmentProducesOutput(segment: Segment, resolveEmoji: (String) -> String?): Boolean {
        if (segment.isProtected) {
            return segment.content.trim('\n', '\r').isNotBlank()
        }

        val contentWithoutThinking = ChatUtils.removeThinkingContent(segment.content)
        if (contentWithoutThinking.isBlank()) {
            return false
        }

        return separateEmotionAndText(contentWithoutThinking, resolveEmoji).any { item ->
            item.startsWith("![") || cleanContentForWaifu(item).isNotBlank()
        }
    }

    /**
     * 判断某个标签名是否由插件渲染器接管，同时排除内部控制标签。
     *
     * 这里复用 [XmlRenderPluginRegistry] 的注册信息，而不是在消息链路上另立一份白名单：
     * ToolPkg 通过 `registerXmlRenderPlugin` 注册的标签（如 voice）会随包同步进入注册表，
     * 消息分段只保留这些标签，其余未知 XML 仍然按控制信息丢弃。
     */
    private fun isRenderablePluginTagName(rawTagName: String): Boolean {
        val tagName = rawTagName.trim().lowercase()
        if (tagName.isEmpty() || tagName in nonRenderableXmlTags) {
            return false
        }
        if (ChatMarkupRegex.isToolTagName(tagName) || ChatMarkupRegex.isToolResultTagName(tagName)) {
            return false
        }
        return XmlRenderPluginRegistry.supportsTag(tagName)
    }

    /**
     * 判断一段原始 XML 文本是否是"已注册渲染标签"的完整块。
     *
     * 未闭合的标签不算：流式期间标签可能只到达一半，此时把它当成分段内容会固化成
     * 不完整的标签；等标签闭合后的下一次分段快照再输出。
     */
    internal fun isRenderablePluginXmlContent(rawContent: String): Boolean {
        val trimmed = rawContent.trim()
        if (!trimmed.startsWith("<")) {
            return false
        }
        val rawTagName = ChatMarkupRegex.extractOpeningTagName(trimmed) ?: return false
        if (!isRenderablePluginTagName(rawTagName)) {
            return false
        }
        if (trimmed.endsWith("/>")) {
            return true
        }
        return trimmed.contains("</$rawTagName>", ignoreCase = true)
    }

    internal fun isRenderablePluginXmlBlock(block: StructuredAssistantContentParser.Block): Boolean {
        if (block.kind != StructuredAssistantContentParser.BlockKind.XML) {
            return false
        }
        val rawTagName = block.rawTagName ?: return false
        return block.closed && isRenderablePluginTagName(rawTagName)
    }

    internal fun isRenderableWaifuXmlBlock(rawContent: String): Boolean =
        emotionRegex.matches(rawContent.trim())

    fun buildRenderableContentForWaifu(content: String): String {
        if (content.isBlank()) {
            return ""
        }

        val blocks = StructuredAssistantContentParser.parse(content)
        if (blocks.isEmpty()) {
            return content
        }

        val builder = StringBuilder()
        blocks.forEach { block ->
            when (block.kind) {
                StructuredAssistantContentParser.BlockKind.TEXT -> {
                    builder.append(block.rawContent)
                }

                // 只丢弃控制 XML；已注册插件渲染器（如 voice）的标签必须留在消息里，
                // 否则渲染器注册信息形同虚设，语音气泡等内容永远无法出现。
                StructuredAssistantContentParser.BlockKind.XML -> {
                    if (isRenderablePluginXmlBlock(block) || (block.closed && isRenderableWaifuXmlBlock(block.rawContent))) {
                        builder.append(block.rawContent)
                    }
                }
            }
        }

        return builder.toString()
    }
    
    // 只过滤从行首合法开启的代码块，避免讲解反引号时丢失后续正文。
    internal fun removeFencedCodeBlocks(content: String): String =
        content
            .replace(FENCED_CODE_BLOCK_REGEX, " ")
            .replace(UNCLOSED_FENCED_CODE_BLOCK_REGEX, " ")

    /**
     * 清理内容中的状态标签和XML标签，只保留纯文本
     */
    fun cleanContentForWaifu(content: String): String {
        val sanitizedContent =
            ChatUtils.removeThinkingContent(
                ChatUtils.stripGeminiThoughtSignatureMeta(
                    buildRenderableContentForWaifu(content)
                )
            )

        return removeFencedCodeBlocks(sanitizedContent)
            // 移除状态标签
            .replace(ChatMarkupRegex.statusTag, "")
            .replace(ChatMarkupRegex.statusSelfClosingTag, "")
            // 移除工具标签
            .replace(ChatMarkupRegex.toolTag, "")
            .replace(ChatMarkupRegex.toolSelfClosingTag, "")
            // 移除工具结果标签
            .replace(ChatMarkupRegex.toolResultTag, "")
            .replace(ChatMarkupRegex.toolResultSelfClosingTag, "")
            // 移除emotion标签（因为已经在processEmotionTags中处理过了）
            .replace(ChatMarkupRegex.emotionTag, "")
            
            // --- 新增：移除Markdown相关标记 ---
            // 1. 移除图片和链接，保留替代文本或链接文本
            .replace(Regex("!?\\[(.*?)\\]\\(.*?\\)"), "$1")
            // 2. 移除标题标记
            .replace(Regex("^#+\\s*", RegexOption.MULTILINE), "")
            // 3. 移除引用标记
            .replace(Regex("^>\\s*", RegexOption.MULTILINE), "")
            // 4. 移除列表标记
            .replace(Regex("^[\\*\\-\\+]\\s+", RegexOption.MULTILINE), "")
            .replace(Regex("^\\d+\\.\\s+", RegexOption.MULTILINE), "")
            // 5. 移除加粗、斜体、删除线 (注意顺序和互斥)
            .replace(Regex("(\\*\\*\\*|___)(.+?)\\1"), "$2") // 加粗斜体
            .replace(Regex("(\\*\\*|__(?!MD_ENTITY__))(.+?)\\1"), "$2") // 加粗 (避免匹配占位符)
            .replace(Regex("(\\*|_)(.+?)\\1"), "$2")        // 斜体
            .replace(Regex("~~(.+?)~~"), "$1")              // 删除线
            // 6. 移除行内代码
            .replace(Regex("`(.+?)`"), "$1")
            // 7. 移除水平线
            .replace(Regex("^[-_*]{3,}\\s*$", RegexOption.MULTILINE), "")
            // --- Markdown移除结束 ---
            
            // 移除其他常见的XML标签
            .replace(ChatMarkupRegex.anyXmlTag, "")
            // 清理多余的空白
            .replace(Regex("\\s+"), " ")
            .trim()
    }
    

    
    private data class Segment(
        val content: String,
        val isProtected: Boolean,
        val blockType: MarkdownProcessorType,
    ) {
        fun canUseBlockBoundaryAsStableEnding(hasFollowingStableBoundarySegment: Boolean): Boolean {
            return hasFollowingStableBoundarySegment || blockType.canCloseStableTextAtBlockBoundary()
        }
    }

    private fun MarkdownProcessorType.canCloseStableTextAtBlockBoundary(): Boolean =
        when (this) {
            MarkdownProcessorType.HEADER,
            MarkdownProcessorType.BLOCK_QUOTE,
            MarkdownProcessorType.CODE_BLOCK,
            MarkdownProcessorType.ORDERED_LIST,
            MarkdownProcessorType.UNORDERED_LIST,
            MarkdownProcessorType.BLOCK_LATEX,
            MarkdownProcessorType.TABLE,
            MarkdownProcessorType.IMAGE,
            MarkdownProcessorType.XML_BLOCK -> true

            MarkdownProcessorType.HORIZONTAL_RULE,
            MarkdownProcessorType.BOLD,
            MarkdownProcessorType.ITALIC,
            MarkdownProcessorType.INLINE_CODE,
            MarkdownProcessorType.LINK,
            MarkdownProcessorType.STRIKETHROUGH,
            MarkdownProcessorType.UNDERLINE,
            MarkdownProcessorType.INLINE_LATEX,
            MarkdownProcessorType.PLAIN_TEXT,
            MarkdownProcessorType.HTML_BREAK -> false
        }

    private val TRAILING_PROTECTED_TEXT_CHARS =
        setOf('。', '！', '？', '.', '!', '?', '…', '，', ',', '；', ';', '：', ':', ')', '）', ']', '】', '}', '」', '"', '\'')

    private fun splitIntoSegments(content: String): List<Segment> {
        if (content.isEmpty()) {
            return listOf(
                Segment(
                    content = "",
                    isProtected = false,
                    blockType = MarkdownProcessorType.PLAIN_TEXT,
                )
            )
        }

        val segments = mutableListOf<Segment>()

        runBlocking {
            content.stream()
                .nativeMarkdownSplitByBlock()
                .collect { blockGroup ->
                    val blockType = blockGroup.tag ?: MarkdownProcessorType.PLAIN_TEXT
                    val sb = StringBuilder()
                    blockGroup.stream.collect { sb.append(it) }
                    val block = sb.toString()
                    if (block.isEmpty()) return@collect

                    val isProtected =
                        when (blockType) {
                            MarkdownProcessorType.CODE_BLOCK,
                            MarkdownProcessorType.TABLE,
                            MarkdownProcessorType.BLOCK_LATEX -> true
                            // 已注册渲染标签在这里是完整的可见内容（如语音气泡），
                            // 必须像代码块一样作为不可分割的原子段落保留，不能交给
                            // cleanContentForWaifu 的标签清理逻辑再拆一次。
                            MarkdownProcessorType.XML_BLOCK -> isRenderablePluginXmlContent(block)
                            else -> false
                        }

                    // BLOCK_LATEX from `$$…$$` reaches us stripped of delimiters. Re-attach
                    // them so the emitted segment renders as LaTeX in the chat bubble.
                    val normalizedBlock =
                        if (blockType == MarkdownProcessorType.BLOCK_LATEX) {
                            ensureBlockLatexDelimiters(block)
                        } else {
                            block
                        }

                    segments.add(
                        Segment(
                            content = normalizedBlock,
                            isProtected = isProtected,
                            blockType = blockType,
                        )
                    )
                }
        }

        return segments
    }
    
    /**
     * 处理表情包标签，将<emotion>标签替换为对应的表情图片
     * @param content 包含emotion标签的内容
     * @return 处理后的内容，emotion标签被替换为表情图片
     */
    fun processEmotionTags(content: String): String {
        if (content.isBlank()) return content
        
        // 匹配<emotion>标签的正则表达式
        
        return emotionRegex.replace(content) { matchResult ->
            val emotion = matchResult.groupValues[1].trim()
            val emojiPath = getRandomEmojiPath(emotion)
            
            if (emojiPath != null) {
                // 判断是自定义表情（绝对路径）还是assets表情（相对路径）
                val imageUrl = if (emojiPath.startsWith("/")) {
                    // 自定义表情：使用绝对路径
                    val encodedPath = emojiPath.replace(" ", "%20").replace("(", "%28").replace(")", "%29")
                    "file://$encodedPath"
                } else {
                    // assets表情：使用相对路径
                    val encodedPath = emojiPath.replace(" ", "%20").replace("(", "%28").replace(")", "%29")
                    "file:///android_asset/emoji/$encodedPath"
                }
                "![$emotion]($imageUrl)"
            } else {
                // 如果找不到对应的表情，返回原始文本
                matchResult.value
            }
        }
    }
    
    /**
     * 分离表情包和文本内容
     * @param content 包含emotion标签的内容
     * @return 包含文本内容和表情包内容的列表，表情包会单独作为一个元素
     */
    fun separateEmotionAndText(content: String): List<String> =
        separateEmotionAndText(content, ::getRandomEmojiPath)

    private fun separateEmotionAndText(content: String, resolveEmoji: (String) -> String?): List<String> {
        if (content.isBlank()) return listOf(content)
        
        val result = mutableListOf<String>()
        
        // 找到所有emotion标签的位置
        val matches = emotionRegex.findAll(content)
        var lastEnd = 0
        
        for (match in matches) {
            // 添加emotion标签之前的文本（如果有的话）
            val beforeText = content.substring(lastEnd, match.range.first).trim()
            if (beforeText.isNotEmpty()) {
                result.add(beforeText)
            }
            
            // 处理emotion标签
            val emotion = match.groupValues[1].trim()
            val emojiPath = resolveEmoji(emotion)
            
            if (emojiPath != null) {
                // 判断是自定义表情（绝对路径）还是assets表情（相对路径）
                val imageUrl = if (emojiPath.startsWith("/")) {
                    // 自定义表情：使用绝对路径
                    val encodedPath = emojiPath.replace(" ", "%20").replace("(", "%28").replace(")", "%29")
                    "file://$encodedPath"
                } else {
                    // assets表情：使用相对路径
                    val encodedPath = emojiPath.replace(" ", "%20").replace("(", "%28").replace(")", "%29")
                    "file:///android_asset/emoji/$encodedPath"
                }
                result.add("![$emotion]($imageUrl)")
            }
            
            lastEnd = match.range.last + 1
        }
        
        // 添加最后一个emotion标签之后的文本（如果有的话）
        val afterText = content.substring(lastEnd).trim()
        if (afterText.isNotEmpty()) {
            result.add(afterText)
        }
        
        // 如果没有找到任何emotion标签，返回原始内容
        if (result.isEmpty()) {
            result.add(content)
        }
        
        return result
    }
    
    /**
     * 根据情绪名称获取随机的表情图片路径
     * @param emotion 情绪名称（如：happy、sad、miss_you等）
     * @return 表情图片的完整路径（file:// 格式），如果找不到则返回null
     */
    private fun getRandomEmojiPath(emotion: String): String? {
        try {
            // 只从自定义表情中查找
            val customEmoji = try {
                customEmojiRepository?.let { repo ->
                    runBlocking {
                        val activePrompt = activePromptManager?.getActivePrompt() ?: return@runBlocking null
                        repo.initializeBuiltinEmojis(activePrompt)
                        val emojis = repo.getEmojisForCategory(activePrompt, emotion).first()
                        if (emojis.isNotEmpty()) {
                            val randomEmoji = emojis.random()
                            val file = repo.getEmojiFile(activePrompt, randomEmoji)
                            if (file.exists()) {
                                return@runBlocking file.absolutePath
                            }
                        }
                        null
                    }
                }
            } catch (e: Exception) {
                com.ai.assistance.operit.util.AppLogger.e("WaifuMessageProcessor", "查询自定义表情失败", e)
                null
            }
            
            // 如果找到自定义表情，直接返回（已经是完整路径）
            if (customEmoji != null) {
                return customEmoji
            }
            
            // 如果自定义表情中没有找到，则直接返回null
            com.ai.assistance.operit.util.AppLogger.w("WaifuMessageProcessor", "在自定义表情中未找到对于情绪 '$emotion' 的表情")
            return null
            
        } catch (e: Exception) {
            com.ai.assistance.operit.util.AppLogger.e("WaifuMessageProcessor", "获取表情图片失败: $emotion", e)
            return null
        }
    }
}
