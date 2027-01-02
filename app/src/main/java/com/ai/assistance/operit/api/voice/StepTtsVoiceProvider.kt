package com.ai.assistance.operit.api.voice

import android.content.Context
import com.ai.assistance.operit.R
import com.ai.assistance.operit.data.preferences.SpeechServicesPreferences

/** 阶跃星辰语音合成，接口直接返回音频。https://platform.stepfun.com/docs/zh/api-reference/audio/create-audio */
class StepTtsVoiceProvider(
    private val context: Context,
    private val config: SpeechServicesPreferences.TtsHttpConfig,
) : HttpVoiceProvider(context) {
    companion object {
        const val DEFAULT_ENDPOINT_URL = "https://api.stepfun.com/v1/audio/speech"
        const val DEFAULT_MODEL_NAME = "stepaudio-2.5-tts"
        const val DEFAULT_VOICE_ID = "jingdiannvsheng"
        const val DEFAULT_RESPONSE_FORMAT = "mp3"
        const val DEFAULT_VOLUME = "1.0"

        const val OPTION_RESPONSE_FORMAT = "response_format"
        const val OPTION_VOLUME = "volume"
        const val OPTION_VOICE_LABEL = "voice_label"
        const val OPTION_INSTRUCTION = "instruction"

        val AVAILABLE_MODELS = listOf(DEFAULT_MODEL_NAME, "stepaudio-3-tts", "step-tts-mini", "step-tts-2")
        // MediaPlayer 无法从裸 PCM 推断采样率和位深。
        val RESPONSE_FORMATS = listOf("mp3", "wav", "flac", "opus")

        fun instructionLimit(model: String): Int = when (model) {
            DEFAULT_MODEL_NAME -> 200
            "stepaudio-3-tts" -> 500
            else -> 0
        }

        // 各模型支持的音色和标签见 https://platform.stepfun.com/docs/zh/guides/developer/tts
        val EMOTION_LABELS = listOf(
            "高兴", "非常高兴", "悲伤", "生气", "非常生气", "撒娇", "恐惧", "惊讶", "兴奋", "钦佩", "困惑"
        )
        private val miniStyles = listOf("慢速", "极慢", "快速", "极快", "冷漠", "尴尬", "沮丧")
        private val fullStyles = miniStyles + listOf(
            "骄傲", "温柔", "甜美", "豪爽", "严肃", "傲慢", "老年", "吼叫", "阴阳怪气", "磕巴"
        )

        fun voiceLabels(model: String): List<String> = when (model) {
            "step-tts-mini" -> EMOTION_LABELS + miniStyles
            "step-tts-2" -> EMOTION_LABELS + fullStyles
            else -> emptyList()
        }

        val AVAILABLE_VOICES =
            listOf(
                VoiceService.Voice(id = "vibrant-youth", name = "Vibrant Youth", locale = "multi", gender = "NEUTRAL"),
                VoiceService.Voice(id = "lively-girl", name = "Lively Girl", locale = "multi", gender = "FEMALE"),
                VoiceService.Voice(id = "soft-spoken-gentleman", name = "Soft-spoken Gentleman", locale = "multi", gender = "MALE"),
                VoiceService.Voice(id = "magnetic-voiced-male", name = "Magnetic-voiced Male", locale = "multi", gender = "MALE"),
                VoiceService.Voice(id = "zixinnansheng", name = "自信男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "elegantgentle-female", name = "气质温婉", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "livelybreezy-female", name = "活力轻快", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "wenrounansheng", name = "温柔男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "wenrougongzi", name = "温柔公子", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "yuanqinansheng", name = "元气男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "jingdiannvsheng", name = "经典女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "wenroushunv", name = "温柔熟女", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "tianmeinvsheng", name = "甜美女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "qingchunshaonv", name = "清纯少女", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "cixingnansheng", name = "磁性男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "yuanqishaonv", name = "元气少女", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "linjiajiejie", name = "邻家姐姐", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "zhengpaiqingnian", name = "正派青年", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "qingniandaxuesheng", name = "青年大学生", locale = "zh-CN", gender = "NEUTRAL"),
                VoiceService.Voice(id = "boyinnansheng", name = "播音男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "ruyananshi", name = "儒雅男士", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "shenchennanyin", name = "深沉男音", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "qinqienvsheng", name = "亲切女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "wenrounvsheng", name = "温柔女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "jilingshaonv", name = "机灵少女", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "ruanmengnvsheng", name = "软萌女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "youyanvsheng", name = "优雅女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "lengyanyujie", name = "冷艳御姐", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "shuangkuaijiejie", name = "爽快姐姐", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "wenjingxuejie", name = "文静学姐", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "linjiameimei", name = "邻家妹妹", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "zhixingjiejie", name = "知性姐姐", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "shuangkuainansheng", name = "爽快男声", locale = "zh-CN", gender = "MALE"),
                VoiceService.Voice(id = "ganliannvsheng", name = "干练女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "qinhenvsheng", name = "亲和女声", locale = "zh-CN", gender = "FEMALE"),
                VoiceService.Voice(id = "huolinvsheng", name = "活力女声", locale = "zh-CN", gender = "FEMALE")
            )

        private val miniExcludedVoices = setOf(
            "vibrant-youth", "lively-girl", "soft-spoken-gentleman", "magnetic-voiced-male",
            "zixinnansheng", "shuangkuainansheng", "ganliannvsheng", "qinhenvsheng", "huolinvsheng"
        )

        fun voicesFor(model: String): List<VoiceService.Voice> =
            if (model == "step-tts-mini") AVAILABLE_VOICES.filterNot { it.id in miniExcludedVoices }
            else AVAILABLE_VOICES
    }

    private val model = config.modelName.trim().ifBlank { DEFAULT_MODEL_NAME }
    private val voiceLabel = config.options[OPTION_VOICE_LABEL].orEmpty().trim()
    private val instruction = config.options[OPTION_INSTRUCTION].orEmpty().trim()
    private val parameters = buildMap {
        put(OPTION_RESPONSE_FORMAT, config.options.getOrDefault(OPTION_RESPONSE_FORMAT, DEFAULT_RESPONSE_FORMAT))
        put(OPTION_VOLUME, config.options.getOrDefault(OPTION_VOLUME, DEFAULT_VOLUME))
        if (voiceLabel in voiceLabels(model)) put(OPTION_VOICE_LABEL, voiceLabel)
        if (instruction.isNotEmpty() && instructionLimit(model) > 0) put(OPTION_INSTRUCTION, instruction)
    }

    init {
        setConfiguration(
            SpeechServicesPreferences.TtsHttpConfig(
                urlTemplate = config.urlTemplate.trim().ifBlank { DEFAULT_ENDPOINT_URL },
                apiKey = config.apiKey.trim(),
                headers = config.headers,
                httpMethod = "POST",
                requestBody = buildRequestBody(),
                contentType = "application/json",
                voiceId = config.voiceId.trim().ifBlank { DEFAULT_VOICE_ID },
                modelName = model,
                responsePipeline = emptyList(),
            )
        )
    }

    override suspend fun initialize(): Boolean {
        if (config.apiKey.isBlank()) {
            throw TtsException(context.getString(R.string.step_tts_error_api_key_not_set))
        }
        if (OPTION_INSTRUCTION in parameters && instruction.codePointCount(0, instruction.length) > instructionLimit(model)) {
            throw TtsException(context.getString(R.string.speech_services_step_instruction_hint))
        }
        return super.initialize()
    }

    override suspend fun speak(
        text: String,
        interrupt: Boolean,
        rate: Float?,
        pitch: Float?,
        extraParams: Map<String, String>,
    ): Boolean = super.speak(text, interrupt, rate, pitch, extraParams + parameters + ("model" to model))

    override suspend fun getAvailableVoices(): List<VoiceService.Voice> = voicesFor(model)

    // 标签和自然语言指导都交给 HttpVoiceProvider 的 JSON 占位符转义。
    private fun buildRequestBody(): String = buildList {
        add("\"model\": \"{model}\"")
        add("\"input\": \"{text}\"")
        add("\"voice\": \"{voice}\"")
        add("\"response_format\": \"{response_format}\"")
        add("\"speed\": {rate}")
        add("\"volume\": {volume}")
        if (OPTION_VOICE_LABEL in parameters) {
            val field = if (voiceLabel in EMOTION_LABELS) "emotion" else "style"
            add("\"voice_label\": {\"$field\": \"{voice_label}\"}")
        }
        if (OPTION_INSTRUCTION in parameters) {
            add("\"instruction\": \"{instruction}\"")
        }
    }.joinToString(prefix = "{", postfix = "}")
}
