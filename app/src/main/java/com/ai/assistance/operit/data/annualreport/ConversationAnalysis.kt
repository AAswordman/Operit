package com.ai.assistance.operit.data.annualreport

/** 只统计用户原话。只保留可重复计数的短句，长消息只参与长度和问号统计。 */
internal class ConversationAnalysis {
    private var textMessages = 0L
    private var characters = 0L
    private var longest = 0
    private var questions = 0L
    private val phrases = mutableMapOf<String, Int>()
    private val shortPhrase = Regex("""[\p{L} ]{2,16}""")

    fun add(text: String) {
        if (text.isBlank()) return
        val length = text.codePointCount(0, text.length)
        textMessages++
        characters += length
        longest = maxOf(longest, length)
        if ('?' in text || '？' in text) questions++

        val phrase = text.trimEnd('。', '.', '！', '!', '?', '？', ' ')
        if (shortPhrase.matches(phrase)) {
            phrases[phrase] = phrases.getOrDefault(phrase, 0) + 1
        }
    }

    fun summary(): ConversationInsights? {
        if (textMessages == 0L) return null
        val repeated = phrases.entries
            .filter { it.value >= 2 }
            .sortedByDescending { it.value }
            .take(3)
            .map { PhraseCount(it.key, it.value) }
        return ConversationInsights(textMessages, characters, longest, questions, repeated)
    }
}
