package com.ai.assistance.operit.util

import com.ai.assistance.operit.core.chat.hooks.PromptTurn
import com.ai.assistance.operit.core.chat.hooks.withContent

/** Utility functions for chat message handling */
object ChatUtils {
    // getMemoryFromMessages 会对每条 AI 消息调用 removeThinkingContent。
    // 每次 toRegex() 都会走 ICU Pattern.compile，长会话会把主线程卡死。
    private val thinkContentPattern =
        Regex("<think(?:ing)?>.*?(</think(?:ing)?>|\\z)", RegexOption.DOT_MATCHES_ALL)
    private val searchContentPattern =
        Regex(
            "<search\\b[\\s\\S]*?(</search>|\\z)",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        )
    private val thinkCapturePattern =
        Regex("<think(?:ing)?>([\\s\\S]*?)</think(?:ing)?>", RegexOption.DOT_MATCHES_ALL)

    // A word joiner keeps quoted XML readable without letting the stream splitters or
    // tool/history regexes recognize it. Protect '<' even at the end of a delta.
    private const val LITERAL_THINKING_LT = "<\u2060"

    internal fun escapeThinkingContent(text: String): String = text.replace("<", LITERAL_THINKING_LT)

    fun stripGeminiThoughtSignatureMeta(content: String): String {
        return ChatMarkupRegex.removeGeminiThoughtSignatureMeta(content)
    }

    fun stripGeminiThoughtSignatureMeta(messages: List<Pair<String, String>>): List<Pair<String, String>> {
        return messages.map { (role, content) ->
            role to stripGeminiThoughtSignatureMeta(content)
        }
    }

    fun stripGeminiThoughtSignatureMetaTurns(messages: List<PromptTurn>): List<PromptTurn> {
        return messages.map { turn ->
            turn.withContent(stripGeminiThoughtSignatureMeta(turn.content))
        }
    }

    fun stripOpenAiResponsesReasoningMeta(content: String): String {
        return ChatMarkupRegex.removeOpenAiResponsesReasoningMeta(content)
    }

    fun stripOpenAiResponsesReasoningMetaTurns(messages: List<PromptTurn>): List<PromptTurn> {
        return messages.map { turn ->
            turn.withContent(stripOpenAiResponsesReasoningMeta(turn.content))
        }
    }

    fun stripOpenAiResponsesProtocolMeta(content: String): String {
        return ChatMarkupRegex.removeOpenAiResponsesProtocolMeta(content)
    }

    fun stripOpenAiResponsesProtocolMarkup(content: String): String {
        return stripOpenAiResponsesProtocolMeta(content)
            .let(ChatMarkupRegex::removeDeepseekServerToolCallsMeta)
            .replace(ChatMarkupRegex.searchTag, "")
            .replace(ChatMarkupRegex.searchSelfClosingTag, "")
            .trim()
    }

    fun stripOpenAiResponsesProtocolMarkupTurns(messages: List<PromptTurn>): List<PromptTurn> {
        return messages.map { turn ->
            turn.withContent(stripOpenAiResponsesProtocolMarkup(turn.content))
        }
    }

    fun isGeminiProviderModel(providerModel: String): Boolean {
        return when (providerModel.substringBefore(":").uppercase()) {
            "GOOGLE", "GEMINI_GENERIC" -> true
            else -> false
        }
    }

    /** 过滤掉内容中的思考部分和搜索来源 移除<think></think>、<thinking></thinking>和<search></search>标签及其中的内容，并处理未闭合的情况 */
    fun removeThinkingContent(content: String): String {
        if (!containsThinkOrSearchMarkup(content)) {
            return content.trim()
        }
        return content.replace(thinkContentPattern, "").replace(searchContentPattern, "").trim()
    }

    /**
     * 提取think标签内的内容（用于DeepSeek的reasoning_content）
     * @param content 包含think标签的内容
     * @return Pair(移除think标签后的内容, think标签内的内容)
     */
    fun extractThinkingContent(content: String): Pair<String, String> {
        if (!containsThinkOrSearchMarkup(content)) {
            return Pair(content.trim(), "")
        }
        val thinkMatches = thinkCapturePattern.findAll(content)
        // Restore literals only after isolating the provider's reasoning field. An interrupted
        // block must stay out of the assistant body even if it has no closing tag to capture.
        val thinkingContent = thinkMatches.joinToString("\n") {
            it.groupValues[1].trim().replace(LITERAL_THINKING_LT, "<")
        }
        return Pair(removeThinkingContent(content), thinkingContent)
    }

    private fun containsThinkOrSearchMarkup(content: String): Boolean {
        return content.contains("<think", ignoreCase = true) ||
            content.contains("<search", ignoreCase = true)
    }

    /**
     * 估算给定文本的token数量
     * @param text 要估算token的文本
     * @return 估算的token数量
     */
    fun estimateTokenCount(text: String): Long {
        // 简单估算：中文每个字约1.5个token，英文每4个字符约1个token
        val chineseCharCount = text.count { it.code in 0x4E00..0x9FFF }
        val otherCharCount = text.length - chineseCharCount
        return (chineseCharCount * 1.5 + otherCharCount * 0.25).toLong()
    }

    /**
     * 从 AI 响应中提取 JSON 对象部分
     * AI 可能会在 JSON 前后添加说明文字或使用 ```json 代码块，需要提取出纯净的 JSON
     */
    fun extractJson(response: String): String {
        var text = response.trim()
        
        // 处理 markdown 代码块格式 ```json ... ```
        if (text.startsWith("```")) {
            val lines = text.lines()
            text = lines.drop(1).dropLast(1).joinToString("\n").trim()
        }
        
        // 寻找第一个 { 和最后一个 }
        val firstBrace = text.indexOf('{')
        val lastBrace = text.lastIndexOf('}')
        
        return if (firstBrace != -1 && lastBrace != -1 && firstBrace < lastBrace) {
            text.substring(firstBrace, lastBrace + 1)
        } else {
            // 如果没找到完整的 JSON 结构，返回原始字符串
            text
        }
    }

    /**
     * 从 AI 响应中提取 JSON 数组部分
     * AI 可能会在 JSON 前后添加说明文字或使用 ```json 代码块，需要提取出纯净的 JSON
     */
    fun extractJsonArray(response: String): String {
        var text = response.trim()
        
        // 处理 markdown 代码块格式 ```json ... ```
        if (text.startsWith("```")) {
            val lines = text.lines()
            text = lines.drop(1).dropLast(1).joinToString("\n").trim()
        }
        
        // 寻找第一个 [ 和最后一个 ]
        val firstBracket = text.indexOf('[')
        val lastBracket = text.lastIndexOf(']')
        
        return if (firstBracket != -1 && lastBracket != -1 && firstBracket < lastBracket) {
            text.substring(firstBracket, lastBracket + 1)
        } else {
            // 如果没找到完整的 JSON 结构，返回原始字符串
            text
        }
    }
}
