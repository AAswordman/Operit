package com.ai.assistance.operit.ui.features.settings.screens

import android.annotation.SuppressLint
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DragHandle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.automirrored.filled.FormatListBulleted
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ai.assistance.operit.R
import com.ai.assistance.operit.api.speech.SpeechServiceFactory
import com.ai.assistance.operit.api.voice.HttpTtsResponsePipelineStep
import com.ai.assistance.operit.api.voice.VoiceServiceFactory
import com.ai.assistance.operit.data.preferences.SpeechServiceProfilesPreferences
import com.ai.assistance.operit.data.preferences.SpeechServicesPreferences
import com.ai.assistance.operit.util.AppLogger
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import androidx.compose.foundation.layout.Arrangement
import com.ai.assistance.operit.data.model.ApiProviderType
import com.ai.assistance.operit.data.model.ModelOption
import com.ai.assistance.operit.ui.components.CustomScaffold
import com.ai.assistance.operit.api.voice.SiliconFlowVoiceProvider
import com.ai.assistance.operit.api.voice.MimoVoiceProvider
import com.ai.assistance.operit.api.voice.DoubaoVoiceProvider
import com.ai.assistance.operit.api.voice.StepTtsVoiceProvider
import com.ai.assistance.operit.api.voice.OpenAIRealtimeVoiceProvider
import com.ai.assistance.operit.api.voice.OpenAIVoiceProvider
import com.ai.assistance.operit.api.voice.SimpleVoiceProvider
import com.ai.assistance.operit.api.voice.VoiceListFetcher
import com.ai.assistance.operit.api.voice.VoiceService
import com.ai.assistance.operit.api.chat.llmprovider.ModelListFetcher
import com.ai.assistance.operit.api.chat.llmprovider.AudioTranscriptionProtocol
import androidx.compose.runtime.LaunchedEffect
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState

@SuppressLint("LocalContextGetResourceValueCall")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SpeechServicesSettingsScreen(
    onBackPressed: () -> Unit,
    onNavigateToTextToSpeech: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val profilePrefs = remember { SpeechServiceProfilesPreferences(context) }
    val ttsProfiles by profilePrefs.ttsProfilesFlow.collectAsState(initial = emptyList())
    val sttProfiles by profilePrefs.sttProfilesFlow.collectAsState(initial = emptyList())
    val currentTtsProfile by profilePrefs.currentTtsProfileOrNullFlow.collectAsState(initial = null)
    val currentSttProfile by profilePrefs.currentSttProfileOrNullFlow.collectAsState(initial = null)
    if (currentTtsProfile == null || currentSttProfile == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }
    val activeTtsProfile = checkNotNull(currentTtsProfile)
    val activeSttProfile = checkNotNull(currentSttProfile)
    val currentTtsProfileId = activeTtsProfile.id
    val currentSttProfileId = activeSttProfile.id
    var showCreateTtsProfileDialog by remember { mutableStateOf(false) }
    var showSaveVoiceDialog by remember { mutableStateOf(false) }
    var showCreateSttProfileDialog by remember { mutableStateOf(false) }
    var renameTtsProfileId by remember { mutableStateOf<String?>(null) }
    var showRenameSttProfileDialog by remember { mutableStateOf(false) }
    var renameSttProfileName by remember { mutableStateOf("") }
    var ttsProfilePendingDeletionId by remember { mutableStateOf<String?>(null) }
    var sttProfilePendingDeletionId by remember { mutableStateOf<String?>(null) }
    var ttsProfileError by remember { mutableStateOf<String?>(null) }
    var sttProfileError by remember { mutableStateOf<String?>(null) }
    val snackbarHostState = remember { SnackbarHostState() }
    var selectedTabIndex by remember { mutableStateOf(0) }
    var ttsCleanerExpanded by remember { mutableStateOf(false) }
    var ttsHttpAdvancedExpanded by remember { mutableStateOf(false) }

    LaunchedEffect(ttsProfileError, sttProfileError) {
        val message = ttsProfileError ?: sttProfileError
        if (message != null) {
            snackbarHostState.showSnackbar(message)
        }
    }

    // --- State for TTS Settings ---
    val ttsServiceType = activeTtsProfile.serviceType
    val httpConfig = activeTtsProfile.httpConfig
    val vitsConfig = activeTtsProfile.vitsConfig
    val ttsCleanerRegexs = activeTtsProfile.cleanerRegexs
    val ttsSpeechRate = activeTtsProfile.speechRate
    val ttsPitch = activeTtsProfile.pitch

    var ttsServiceTypeInput by remember(currentTtsProfileId, ttsServiceType) { mutableStateOf(ttsServiceType) }
    var ttsUrlTemplateInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.urlTemplate) }
    var ttsApiKeyInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.apiKey) }
    var ttsHeadersInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(Json.encodeToString(httpConfig.headers)) }
    var ttsHttpMethodInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.httpMethod) }
    var ttsRequestBodyInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.requestBody) }
    var ttsContentTypeInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.contentType) }
    var ttsLocaleTagInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.localeTag) }
    var ttsVoiceIdInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.voiceId) }
    var ttsModelNameInput by remember(currentTtsProfileId, httpConfig) { mutableStateOf(httpConfig.modelName) }
    var ttsResponsePipelineInput by remember(currentTtsProfileId, httpConfig) {
        mutableStateOf(HttpTtsResponsePipelineStep.encodeList(httpConfig.responsePipeline))
    }
    var stepOptions by remember(currentTtsProfileId, httpConfig.options) { mutableStateOf(httpConfig.options) }
    val stepModel = ttsModelNameInput.trim().ifBlank { StepTtsVoiceProvider.DEFAULT_MODEL_NAME }
    val stepLabels = remember(stepModel) { StepTtsVoiceProvider.voiceLabels(stepModel) }
    val stepVoices = remember(stepModel) { StepTtsVoiceProvider.voicesFor(stepModel) }
    val stepInstructionLimit = StepTtsVoiceProvider.instructionLimit(stepModel)
    val stepInstructionInput = stepOptions[StepTtsVoiceProvider.OPTION_INSTRUCTION].orEmpty()
    val stepInstructionTooLong = stepInstructionLimit > 0 &&
        stepInstructionInput.codePointCount(0, stepInstructionInput.length) > stepInstructionLimit
    val stepVoiceUnsupported = StepTtsVoiceProvider.AVAILABLE_VOICES.any { it.id == ttsVoiceIdInput.trim() } &&
        stepVoices.none { it.id == ttsVoiceIdInput.trim() }
    val isStepTts = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.STEP_TTS
    var vitsPackagePathInput by remember(currentTtsProfileId, vitsConfig) { mutableStateOf(vitsConfig.packagePath) }
    var vitsSpeakerIdInput by remember(currentTtsProfileId, vitsConfig) { mutableStateOf(vitsConfig.speakerId) }
    var vitsOptionsInput by remember(currentTtsProfileId, vitsConfig) { mutableStateOf(Json.encodeToString(vitsConfig.options)) }
    var ttsSpeechRateInput by remember(currentTtsProfileId, ttsSpeechRate) { mutableStateOf(ttsSpeechRate) }
    var ttsPitchInput by remember(currentTtsProfileId, ttsPitch) { mutableStateOf(ttsPitch) }
    var ttsHeadersJsonError by remember(currentTtsProfileId) { mutableStateOf<String?>(null) }
    var ttsResponsePipelineJsonError by remember(currentTtsProfileId) { mutableStateOf<String?>(null) }
    var vitsOptionsJsonError by remember(currentTtsProfileId) { mutableStateOf<String?>(null) }
    var httpMethodDropdownExpanded by remember { mutableStateOf(false) }
    val ttsCleanerRegexsState = remember(currentTtsProfileId) {
        mutableStateListOf<String>().apply { addAll(ttsCleanerRegexs) }
    }
    val hasHttpTtsJsonError = ttsHeadersJsonError != null || ttsResponsePipelineJsonError != null
    val hasVitsTtsJsonError = vitsOptionsJsonError != null
    var simpleTtsVoices by remember { mutableStateOf<List<VoiceService.Voice>>(emptyList()) }
    var simpleTtsVoicesLoading by remember { mutableStateOf(false) }
    var simpleTtsVoicesError by remember { mutableStateOf<String?>(null) }
    var simpleTtsLocaleExpanded by remember { mutableStateOf(false) }
    var simpleTtsShowVoiceDialog by remember { mutableStateOf(false) }

    // --- State for STT Settings ---
    val sttServiceType = activeSttProfile.serviceType
    val sttHttpConfig = activeSttProfile.httpConfig
    var sttServiceTypeInput by remember(sttServiceType) { mutableStateOf(sttServiceType) }

    var sttEndpointUrlInput by remember(sttHttpConfig) { mutableStateOf(sttHttpConfig.endpointUrl) }
    var sttApiKeyInput by remember(sttHttpConfig) { mutableStateOf(sttHttpConfig.apiKey) }
    var sttModelNameInput by remember(sttHttpConfig) { mutableStateOf(sttHttpConfig.modelName) }

    // 同步 DataStore 的数据到 State
    LaunchedEffect(ttsCleanerRegexs) {
        if (ttsCleanerRegexs != ttsCleanerRegexsState.toList()) {
            ttsCleanerRegexsState.clear()
            ttsCleanerRegexsState.addAll(ttsCleanerRegexs)
        }
    }

    val hasPendingChanges =
        ttsServiceTypeInput != ttsServiceType ||
            ttsUrlTemplateInput != httpConfig.urlTemplate ||
            ttsApiKeyInput != httpConfig.apiKey ||
            ttsHeadersInput != Json.encodeToString(httpConfig.headers) ||
            ttsHttpMethodInput != httpConfig.httpMethod ||
            ttsRequestBodyInput != httpConfig.requestBody ||
            ttsContentTypeInput != httpConfig.contentType ||
            ttsLocaleTagInput != httpConfig.localeTag ||
            ttsVoiceIdInput != httpConfig.voiceId ||
            ttsModelNameInput != httpConfig.modelName ||
            ttsResponsePipelineInput != HttpTtsResponsePipelineStep.encodeList(httpConfig.responsePipeline) ||
            (isStepTts && stepOptions != httpConfig.options) ||
            vitsPackagePathInput != vitsConfig.packagePath ||
            vitsSpeakerIdInput != vitsConfig.speakerId ||
            vitsOptionsInput != Json.encodeToString(vitsConfig.options) ||
            ttsCleanerRegexsState.toList() != ttsCleanerRegexs ||
            ttsSpeechRateInput != ttsSpeechRate ||
            ttsPitchInput != ttsPitch ||
            sttServiceTypeInput != sttServiceType ||
            sttEndpointUrlInput != sttHttpConfig.endpointUrl ||
            sttApiKeyInput != sttHttpConfig.apiKey ||
            sttModelNameInput != sttHttpConfig.modelName

    // 另存时直接读取表单，避免在自动保存延时内复制到上一次的音色或语速。
    fun editedTtsProfile(): SpeechServiceProfilesPreferences.TtsProfile? {
        if (ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.HTTP_TTS && hasHttpTtsJsonError) return null
        if (ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.VITS_TTS && hasVitsTtsJsonError) return null
        if (isStepTts && (stepInstructionTooLong || stepVoiceUnsupported)) return null

        val headers = if (ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.HTTP_TTS) {
            if (ttsHeadersInput.isBlank()) {
                emptyMap()
            } else {
                try {
                    Json.decodeFromString<Map<String, String>>(ttsHeadersInput)
                } catch (_: Exception) {
                    return null
                }
            }
        } else {
            emptyMap()
        }

        val responsePipeline =
            if (ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.HTTP_TTS) {
                try {
                    HttpTtsResponsePipelineStep.parseList(ttsResponsePipelineInput)
                } catch (_: Exception) {
                    return null
                }
            } else {
                httpConfig.responsePipeline
            }

        val vitsOptions =
            if (ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.VITS_TTS) {
                if (vitsOptionsInput.isBlank()) {
                    emptyMap()
                } else {
                    try {
                        Json.decodeFromString<Map<String, String>>(vitsOptionsInput)
                    } catch (_: Exception) {
                        return null
                    }
                }
            } else {
                vitsConfig.options
            }

        val httpConfigData = SpeechServicesPreferences.TtsHttpConfig(
            urlTemplate = ttsUrlTemplateInput,
            apiKey = ttsApiKeyInput,
            headers = headers,
            httpMethod = ttsHttpMethodInput,
            requestBody = ttsRequestBodyInput,
            contentType = ttsContentTypeInput,
            localeTag = ttsLocaleTagInput,
            voiceId = ttsVoiceIdInput,
            modelName = ttsModelNameInput,
            responsePipeline = responsePipeline,
            options = if (isStepTts) stepOptions else httpConfig.options
        )

        val vitsConfigData = SpeechServicesPreferences.VitsTtsPackageConfig(
            packagePath = vitsPackagePathInput,
            speakerId = vitsSpeakerIdInput,
            options = vitsOptions
        )

        return activeTtsProfile.copy(
            serviceType = ttsServiceTypeInput,
            httpConfig = httpConfigData,
            vitsConfig = vitsConfigData,
            cleanerRegexs = ttsCleanerRegexsState.toList(),
            speechRate = ttsSpeechRateInput,
            pitch = ttsPitchInput,
        )
    }

    LaunchedEffect(
        ttsServiceTypeInput,
        ttsUrlTemplateInput,
        ttsApiKeyInput,
        ttsHeadersInput,
        ttsHttpMethodInput,
        ttsRequestBodyInput,
        ttsContentTypeInput,
        ttsLocaleTagInput,
        ttsVoiceIdInput,
        ttsModelNameInput,
        ttsResponsePipelineInput,
        stepOptions,
        vitsPackagePathInput,
        vitsSpeakerIdInput,
        vitsOptionsInput,
        ttsSpeechRateInput,
        ttsPitchInput,
        ttsCleanerRegexsState.toList(),
        sttServiceTypeInput,
        sttEndpointUrlInput,
        sttApiKeyInput,
        sttModelNameInput,
        currentTtsProfileId,
        currentSttProfileId,
    ) {
        if (!hasPendingChanges) return@LaunchedEffect
        kotlinx.coroutines.delay(500)
        val editedProfile = editedTtsProfile() ?: return@LaunchedEffect
        val sttHttpConfigData = SpeechServicesPreferences.SttHttpConfig(
            endpointUrl = sttEndpointUrlInput,
            apiKey = sttApiKeyInput,
            modelName = sttModelNameInput,
        )

        try {
            profilePrefs.updateTtsProfile(editedProfile)

            profilePrefs.updateSttProfile(
                activeSttProfile.copy(
                    serviceType = sttServiceTypeInput,
                    httpConfig = sttHttpConfigData,
                ),
            )

            VoiceServiceFactory.resetInstance()
            SpeechServiceFactory.resetInstance()
        } catch (error: Exception) {
            AppLogger.e("SpeechServicesSettings", "Failed to save speech service profile", error)
            val message = error.message ?: "Failed to save speech service profile"
            ttsProfileError = message
            sttProfileError = message
        }
    }

    LaunchedEffect(ttsServiceTypeInput) {
        if (ttsServiceTypeInput != VoiceServiceFactory.VoiceServiceType.SIMPLE_TTS) return@LaunchedEffect
        simpleTtsVoicesLoading = true
        simpleTtsVoicesError = null
        var provider: SimpleVoiceProvider? = null
        try {
            provider = SimpleVoiceProvider(
                context = context.applicationContext,
                initialLocaleTag = ttsLocaleTagInput,
                initialVoiceId = ttsVoiceIdInput
            )
            simpleTtsVoices = provider.getAvailableVoices()
        } catch (e: Exception) {
            simpleTtsVoices = emptyList()
            simpleTtsVoicesError = e.message
        } finally {
            provider?.shutdown()
            simpleTtsVoicesLoading = false
        }
    }

    val simpleTtsLocaleOptions = remember(simpleTtsVoices) {
        simpleTtsVoices
            .map { it.locale.trim() }
            .filter { it.isNotBlank() }
            .distinct()
            .sorted()
    }
    val simpleTtsSelectedVoice = remember(simpleTtsVoices, ttsVoiceIdInput) {
        simpleTtsVoices.firstOrNull { it.id == ttsVoiceIdInput }
    }
    val simpleTtsFilteredVoices = remember(simpleTtsVoices, ttsLocaleTagInput) {
        if (ttsLocaleTagInput.isBlank()) {
            simpleTtsVoices
        } else {
            simpleTtsVoices.filter { it.locale.equals(ttsLocaleTagInput, ignoreCase = true) }
                .ifEmpty { simpleTtsVoices }
        }
    }


    fun selectTtsProfile(id: String) {
        scope.launch {
            try {
                profilePrefs.selectTtsProfile(id)
                VoiceServiceFactory.resetInstance()
                ttsProfileError = null
            } catch (error: Exception) {
                AppLogger.e("SpeechServicesSettings", "Failed to select TTS profile", error)
                ttsProfileError = error.message
            }
        }
    }

    CustomScaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { paddingValues ->
        Box(modifier = Modifier
            .padding(paddingValues)
            .fillMaxSize()) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
            ) {
                item {
                    SpeechServicesModeTabs(
                        selectedTabIndex = selectedTabIndex,
                        onTabSelected = { selectedTabIndex = it },
                    )
                }

                item {
                    SpeechProfileManagementBar(
                        selectedTabIndex = selectedTabIndex,
                        ttsProfiles = ttsProfiles.map { SpeechProfileOption(it.id, it.name) },
                        sttProfiles = sttProfiles.map { SpeechProfileOption(it.id, it.name) },
                        currentTtsProfileId = currentTtsProfileId,
                        currentSttProfileId = currentSttProfileId,
                        ttsProfileError = ttsProfileError,
                        sttProfileError = sttProfileError,
                        onCreateTts = { showCreateTtsProfileDialog = true },
                        onCreateStt = { showCreateSttProfileDialog = true },
                        onRenameTts = { renameTtsProfileId = currentTtsProfileId },
                        onRenameStt = {
                            renameSttProfileName = activeSttProfile.name
                            showRenameSttProfileDialog = true
                        },
                        onSelectTts = ::selectTtsProfile,
                        onSelectStt = { id ->
                            scope.launch {
                                try {
                                    profilePrefs.selectSttProfile(id)
                                    SpeechServiceFactory.resetInstance()
                                    sttProfileError = null
                                } catch (error: Exception) {
                                    AppLogger.e("SpeechServicesSettings", "Failed to select STT profile", error)
                                    sttProfileError = error.message
                                }
                            }
                        },
                        onDeleteTts = { id -> ttsProfilePendingDeletionId = id },
                        onDeleteStt = { id -> sttProfilePendingDeletionId = id },
                    )
                }

                if (selectedTabIndex == 0) item(key = "tts-settings") {
                // --- TTS Section ---
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    border = BorderStroke(0.7.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {

                        Text(
                            text = stringResource(R.string.speech_services_service_type),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(bottom = 4.dp)
                        )

                        var ttsDropdownExpanded by remember { mutableStateOf(false) }

                        ExposedDropdownMenuBox(
                            expanded = ttsDropdownExpanded,
                            onExpandedChange = { ttsDropdownExpanded = it }
                        ) {
                            OutlinedTextField(
                                value = when(ttsServiceTypeInput) {
                                    VoiceServiceFactory.VoiceServiceType.SIMPLE_TTS -> stringResource(R.string.speech_services_tts_type_simple)
                                    VoiceServiceFactory.VoiceServiceType.HTTP_TTS -> stringResource(R.string.speech_services_tts_type_http)
                                    VoiceServiceFactory.VoiceServiceType.OPENAI_WS_TTS -> stringResource(R.string.speech_services_tts_type_openai_ws)
                                    VoiceServiceFactory.VoiceServiceType.SILICONFLOW_TTS -> stringResource(R.string.speech_services_tts_type_siliconflow)
                                    VoiceServiceFactory.VoiceServiceType.MINIMAX_TTS -> stringResource(R.string.speech_services_tts_type_minimax)
                                    VoiceServiceFactory.VoiceServiceType.MIMO_TTS -> stringResource(R.string.speech_services_tts_type_mimo)
                                    VoiceServiceFactory.VoiceServiceType.DOUBAO_TTS -> stringResource(R.string.speech_services_tts_type_doubao)
                                    VoiceServiceFactory.VoiceServiceType.STEP_TTS -> stringResource(R.string.speech_services_tts_type_step)
                                    VoiceServiceFactory.VoiceServiceType.OPENAI_TTS -> stringResource(R.string.speech_services_tts_type_openai)
                                    VoiceServiceFactory.VoiceServiceType.VITS_TTS -> stringResource(R.string.speech_services_tts_type_vits)
                                },
                                onValueChange = {},
                                readOnly = true,
                                label = { Text(stringResource(R.string.speech_services_tts_engine)) },
                                trailingIcon = { 
                                    Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_dropdown_expand))
                                },
                                modifier = Modifier.menuAnchor().fillMaxWidth()
                            )
                            ExposedDropdownMenu(
                                expanded = ttsDropdownExpanded,
                                onDismissRequest = { ttsDropdownExpanded = false }
                            ) {
                                VoiceServiceFactory.VoiceServiceType.values().forEach { type ->
                                    DropdownMenuItem(
                                        text = { 
                                            Text(
                                                text = when(type) {
                                                    VoiceServiceFactory.VoiceServiceType.SIMPLE_TTS -> stringResource(R.string.speech_services_tts_type_simple)
                                                    VoiceServiceFactory.VoiceServiceType.HTTP_TTS -> stringResource(R.string.speech_services_tts_type_http)
                                                    VoiceServiceFactory.VoiceServiceType.OPENAI_WS_TTS -> stringResource(R.string.speech_services_tts_type_openai_ws)
                                                    VoiceServiceFactory.VoiceServiceType.SILICONFLOW_TTS -> stringResource(R.string.speech_services_tts_type_siliconflow)
                                                    VoiceServiceFactory.VoiceServiceType.MINIMAX_TTS -> stringResource(R.string.speech_services_tts_type_minimax)
                                                    VoiceServiceFactory.VoiceServiceType.MIMO_TTS -> stringResource(R.string.speech_services_tts_type_mimo)
                                                    VoiceServiceFactory.VoiceServiceType.DOUBAO_TTS -> stringResource(R.string.speech_services_tts_type_doubao)
                                                    VoiceServiceFactory.VoiceServiceType.STEP_TTS -> stringResource(R.string.speech_services_tts_type_step)
                                                    VoiceServiceFactory.VoiceServiceType.OPENAI_TTS -> stringResource(R.string.speech_services_tts_type_openai)
                                                    VoiceServiceFactory.VoiceServiceType.VITS_TTS -> stringResource(R.string.speech_services_tts_type_vits)
                                                },
                                                fontWeight = if (ttsServiceTypeInput == type) FontWeight.Medium else FontWeight.Normal
                                            ) 
                                        },
                                        onClick = {
                                            val switching = ttsServiceTypeInput != type
                                            if (switching && (isStepTts || type == VoiceServiceFactory.VoiceServiceType.STEP_TTS)) {
                                                // 避免把原服务的密钥发送到另一个服务端。
                                                ttsUrlTemplateInput = ""
                                                ttsVoiceIdInput = ""
                                                ttsModelNameInput = ""
                                                ttsHeadersInput = "{}"
                                                ttsHeadersJsonError = null
                                                ttsApiKeyInput = ""
                                            }
                                            ttsServiceTypeInput = type
                                            if (type == VoiceServiceFactory.VoiceServiceType.DOUBAO_TTS) {
                                                ttsUrlTemplateInput = DoubaoVoiceProvider.DEFAULT_ENDPOINT_URL
                                                ttsVoiceIdInput = DoubaoVoiceProvider.DEFAULT_VOICE_ID
                                                ttsContentTypeInput = "application/json"
                                            }
                                            if (switching && type == VoiceServiceFactory.VoiceServiceType.STEP_TTS) {
                                                ttsUrlTemplateInput = StepTtsVoiceProvider.DEFAULT_ENDPOINT_URL
                                                ttsModelNameInput = StepTtsVoiceProvider.DEFAULT_MODEL_NAME
                                                ttsHttpMethodInput = "POST"
                                                ttsVoiceIdInput = StepTtsVoiceProvider.DEFAULT_VOICE_ID
                                                ttsContentTypeInput = "application/json"
                                            }
                                            ttsDropdownExpanded = false
                                        }
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = stringResource(R.string.speech_services_tts_speech_rate_value, ttsSpeechRateInput),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Slider(
                                    value = ttsSpeechRateInput,
                                    onValueChange = { ttsSpeechRateInput = it },
                                    valueRange = 0.5f..2.0f,
                                    steps = 5,
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = stringResource(R.string.speech_services_tts_pitch_value, ttsPitchInput),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Slider(
                                    value = ttsPitchInput,
                                    onValueChange = { ttsPitchInput = it },
                                    valueRange = 0.5f..2.0f,
                                    steps = 5,
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.SIMPLE_TTS) {
                            Column {
                                Text(
                                    text = stringResource(R.string.speech_services_simple_tts_settings),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                Text(
                                    text = stringResource(R.string.speech_services_simple_tts_desc),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                ExposedDropdownMenuBox(
                                    expanded = simpleTtsLocaleExpanded,
                                    onExpandedChange = { simpleTtsLocaleExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = if (ttsLocaleTagInput.isBlank()) {
                                            stringResource(R.string.speech_services_simple_tts_locale_follow_system)
                                        } else {
                                            ttsLocaleTagInput
                                        },
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_simple_tts_locale)) },
                                        trailingIcon = {
                                            Icon(
                                                Icons.Default.ArrowDropDown,
                                                contentDescription = stringResource(R.string.speech_services_dropdown_expand)
                                            )
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = simpleTtsLocaleExpanded,
                                        onDismissRequest = { simpleTtsLocaleExpanded = false }
                                    ) {
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_simple_tts_locale_follow_system)) },
                                            onClick = {
                                                ttsLocaleTagInput = ""
                                                simpleTtsLocaleExpanded = false
                                            }
                                        )
                                        simpleTtsLocaleOptions.forEach { localeTag ->
                                            DropdownMenuItem(
                                                text = { Text(localeTag) },
                                                onClick = {
                                                    ttsLocaleTagInput = localeTag
                                                    if (simpleTtsSelectedVoice?.locale?.equals(localeTag, ignoreCase = true) != true) {
                                                        ttsVoiceIdInput = ""
                                                    }
                                                    simpleTtsLocaleExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = simpleTtsSelectedVoice?.let { "${it.name} (${it.locale})" }
                                        ?: stringResource(R.string.speech_services_simple_tts_voice_default),
                                    onValueChange = {},
                                    readOnly = true,
                                    label = { Text(stringResource(R.string.speech_services_simple_tts_voice)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    trailingIcon = {
                                        Row {
                                            if (ttsVoiceIdInput.isNotBlank()) {
                                                IconButton(onClick = { ttsVoiceIdInput = "" }) {
                                                    Icon(
                                                        imageVector = Icons.Default.Clear,
                                                        contentDescription = stringResource(R.string.speech_services_simple_tts_voice_clear)
                                                    )
                                                }
                                            }
                                            IconButton(onClick = { simpleTtsShowVoiceDialog = true }) {
                                                Icon(
                                                    imageVector = Icons.AutoMirrored.Filled.FormatListBulleted,
                                                    contentDescription = stringResource(R.string.speech_services_simple_tts_voice_select)
                                                )
                                            }
                                        }
                                    }
                                )

                                if (simpleTtsVoicesLoading) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(16.dp),
                                            strokeWidth = 2.dp
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = stringResource(R.string.speech_services_simple_tts_loading),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }

                                simpleTtsVoicesError?.let { msg ->
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = msg,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { ttsCleanerExpanded = !ttsCleanerExpanded }
                                .padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${stringResource(R.string.speech_services_tts_cleaner_title)} (${ttsCleanerRegexsState.size})",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = stringResource(R.string.speech_services_tts_cleaner_desc),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Icon(
                                imageVector = if (ttsCleanerExpanded) {
                                    Icons.Default.KeyboardArrowUp
                                } else {
                                    Icons.Default.KeyboardArrowDown
                                },
                                contentDescription = stringResource(
                                    if (ttsCleanerExpanded) R.string.collapse else R.string.expand,
                                ),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }

                        AnimatedVisibility(visible = ttsCleanerExpanded) {
                            Column {
                                ttsCleanerRegexsState.forEachIndexed { index, regex ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        OutlinedTextField(
                                            value = regex,
                                            onValueChange = { ttsCleanerRegexsState[index] = it },
                                            placeholder = { Text(stringResource(R.string.speech_services_tts_cleaner_placeholder)) },
                                            modifier = Modifier.weight(1f),
                                            singleLine = true,
                                        )
                                        IconButton(onClick = { ttsCleanerRegexsState.removeAt(index) }) {
                                            Icon(
                                                Icons.Default.Delete,
                                                contentDescription = stringResource(R.string.speech_services_tts_cleaner_delete),
                                            )
                                        }
                                    }
                                    Spacer(modifier = Modifier.height(8.dp))
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    TextButton(
                                        onClick = { ttsCleanerRegexsState.add("") },
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Icon(Icons.Default.Add, contentDescription = null)
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(stringResource(R.string.speech_services_tts_cleaner_add))
                                    }

                                    var showTemplateMenu by remember { mutableStateOf(false) }
                                    TextButton(
                                        onClick = { showTemplateMenu = true },
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Text(stringResource(R.string.speech_services_tts_cleaner_template))
                                        Icon(Icons.Default.ArrowDropDown, contentDescription = null)
                                    }

                                    DropdownMenu(
                                        expanded = showTemplateMenu,
                                        onDismissRequest = { showTemplateMenu = false },
                                    ) {
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_tts_cleaner_template_asterisk)) },
                                            onClick = {
                                                ttsCleanerRegexsState.add("\\*[^*]+\\*")
                                                showTemplateMenu = false
                                            },
                                        )
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_tts_cleaner_template_double_asterisk)) },
                                            onClick = {
                                                ttsCleanerRegexsState.add("\\*\\*[^*]+\\*\\*")
                                                showTemplateMenu = false
                                            },
                                        )
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_tts_cleaner_template_parenthesis)) },
                                            onClick = {
                                                ttsCleanerRegexsState.add("\\([^)]+\\)")
                                                showTemplateMenu = false
                                            },
                                        )
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_tts_cleaner_template_chinese_parenthesis)) },
                                            onClick = {
                                                ttsCleanerRegexsState.add("（[^）]+）")
                                                showTemplateMenu = false
                                            },
                                        )
                                        DropdownMenuItem(
                                            text = { Text(stringResource(R.string.speech_services_tts_cleaner_template_xml)) },
                                            onClick = {
                                                ttsCleanerRegexsState.add("<[^>]+>")
                                                showTemplateMenu = false
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.HTTP_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_http_tts_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_http_url_template)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_http_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_http_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_http_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                key(currentTtsProfileId, ttsUrlTemplateInput, ttsApiKeyInput) {
                                    RemoteTtsVoiceField(
                                        endpointUrl = ttsUrlTemplateInput,
                                        apiKey = ttsApiKeyInput,
                                        voiceId = ttsVoiceIdInput,
                                        isHttp = true,
                                        onVoiceSelected = { ttsVoiceIdInput = it },
                                    )
                                }

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { ttsHttpAdvancedExpanded = !ttsHttpAdvancedExpanded }
                                        .padding(vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = stringResource(R.string.advanced_settings),
                                        style = MaterialTheme.typography.titleSmall,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Icon(
                                        imageVector = if (ttsHttpAdvancedExpanded) {
                                            Icons.Default.KeyboardArrowUp
                                        } else {
                                            Icons.Default.KeyboardArrowDown
                                        },
                                        contentDescription = stringResource(
                                            if (ttsHttpAdvancedExpanded) R.string.collapse else R.string.expand,
                                        ),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }

                                AnimatedVisibility(visible = ttsHttpAdvancedExpanded) {
                                    Column {
                                        Spacer(modifier = Modifier.height(4.dp))

                                        OutlinedTextField(
                                            value = ttsHeadersInput,
                                            onValueChange = {
                                        ttsHeadersInput = it
                                        try {
                                            Json.decodeFromString<Map<String, String>>(it)
                                            ttsHeadersJsonError = null
                                        } catch (e: Exception) {
                                            if (it.isNotBlank() && it != "{}") {
                                                ttsHeadersJsonError = context.getString(R.string.speech_services_http_headers_error)
                                            } else {
                                                ttsHeadersJsonError = null
                                            }
                                        }
                                    },
                                            label = { Text(stringResource(R.string.speech_services_http_headers)) },
                                            placeholder = { Text(stringResource(R.string.speech_services_http_headers_placeholder)) },
                                            modifier = Modifier.fillMaxWidth(),
                                            minLines = 2,
                                            isError = ttsHeadersJsonError != null,
                                        )

                                if (ttsHeadersJsonError != null) {
                                    Text(
                                        text = ttsHeadersJsonError!!,
                                        color = MaterialTheme.colorScheme.error,
                                        style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.padding(top = 4.dp)
                                    )
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                Row(modifier = Modifier.fillMaxWidth()) {
                                    OutlinedTextField(
                                        value = ttsHttpMethodInput,
                                        onValueChange = { },
                                        label = { Text(stringResource(R.string.speech_services_http_method)) },
                                        readOnly = true,
                                        modifier = Modifier.weight(1f),
                                        trailingIcon = {
                                            DropdownMenu(
                                                expanded = httpMethodDropdownExpanded,
                                                onDismissRequest = { httpMethodDropdownExpanded = false }
                                            ) {
                                                listOf("GET", "POST").forEach { method ->
                                                    DropdownMenuItem(
                                                        text = { Text(method) },
                                                        onClick = {
                                                            ttsHttpMethodInput = method
                                                            httpMethodDropdownExpanded = false
                                                        }
                                                    )
                                                }
                                            }
                                            IconButton(onClick = { httpMethodDropdownExpanded = true }) {
                                                Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_http_method_select))
                                            }
                                        }
                                    )

                                    Spacer(modifier = Modifier.width(8.dp))

                                    OutlinedTextField(
                                        value = ttsContentTypeInput,
                                        onValueChange = { ttsContentTypeInput = it },
                                        label = { Text(stringResource(R.string.speech_services_http_content_type)) },
                                        placeholder = { Text(stringResource(R.string.speech_services_http_content_type_placeholder)) },
                                        modifier = Modifier.weight(1f),
                                        singleLine = true
                                    )
                                }

                                if (ttsHttpMethodInput == "POST") {
                                    Spacer(modifier = Modifier.height(8.dp))

                                    OutlinedTextField(
                                        value = ttsRequestBodyInput,
                                        onValueChange = { ttsRequestBodyInput = it },
                                        label = { Text(stringResource(R.string.speech_services_http_request_body)) },
                                        placeholder = { Text(stringResource(R.string.speech_services_http_request_body_placeholder)) },
                                        modifier = Modifier.fillMaxWidth(),
                                        minLines = 3
                                    )
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsResponsePipelineInput,
                                    onValueChange = {
                                        ttsResponsePipelineInput = it
                                        try {
                                            HttpTtsResponsePipelineStep.parseList(it)
                                            ttsResponsePipelineJsonError = null
                                        } catch (e: Exception) {
                                            ttsResponsePipelineJsonError =
                                                if (it.isBlank() || it.trim() == "[]") {
                                                    null
                                                } else {
                                                    context.getString(R.string.speech_services_http_response_pipeline_error)
                                                }
                                        }
                                    },
                                    label = { Text(stringResource(R.string.speech_services_http_response_pipeline)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_http_response_pipeline_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    minLines = 6,
                                    isError = ttsResponsePipelineJsonError != null,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_http_response_pipeline_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                if (ttsResponsePipelineJsonError != null) {
                                    Text(
                                        text = ttsResponsePipelineJsonError!!,
                                        color = MaterialTheme.colorScheme.error,
                                        style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.padding(top = 4.dp)
                                    )
                                }
                                    }
                                }
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.VITS_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_vits_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = vitsPackagePathInput,
                                    onValueChange = { vitsPackagePathInput = it },
                                    label = { Text(stringResource(R.string.speech_services_vits_package_path)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_vits_package_path_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_vits_package_path_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = vitsSpeakerIdInput,
                                    onValueChange = { vitsSpeakerIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_vits_speaker_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_vits_speaker_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_vits_speaker_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = vitsOptionsInput,
                                    onValueChange = {
                                        vitsOptionsInput = it
                                        try {
                                            if (it.isBlank()) {
                                                vitsOptionsJsonError = null
                                            } else {
                                                Json.decodeFromString<Map<String, String>>(it)
                                                vitsOptionsJsonError = null
                                            }
                                        } catch (_: Exception) {
                                            vitsOptionsJsonError = context.getString(R.string.speech_services_vits_options_error)
                                        }
                                    },
                                    label = { Text(stringResource(R.string.speech_services_vits_options)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_vits_options_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    minLines = 5,
                                    isError = vitsOptionsJsonError != null,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_vits_options_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                if (vitsOptionsJsonError != null) {
                                    Text(
                                        text = vitsOptionsJsonError!!,
                                        color = MaterialTheme.colorScheme.error,
                                        style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.padding(top = 4.dp)
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.SILICONFLOW_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_siliconflow_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_siliconflow_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_siliconflow_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(16.dp))

                                // 模型设置
                                Text(
                                    text = stringResource(R.string.speech_services_siliconflow_model_settings),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_siliconflow_model_name)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_siliconflow_model_name_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_siliconflow_model_name_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(16.dp))

                                // 音色选择
                                var voiceDropdownExpanded by remember { mutableStateOf(false) }
                                val availableVoices = remember(context) { SiliconFlowVoiceProvider.getAvailableVoices(context) }
                                val selectedVoiceName = remember(ttsVoiceIdInput) {
                                    availableVoices.find { it.id == ttsVoiceIdInput }?.name ?: context.getString(R.string.speech_services_siliconflow_voice_custom)
                                }

                                Text(
                                    text = stringResource(R.string.speech_services_siliconflow_voice_settings),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                // 预设音色选择下拉菜单
                                ExposedDropdownMenuBox(
                                    expanded = voiceDropdownExpanded,
                                    onExpandedChange = { voiceDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = selectedVoiceName,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_siliconflow_voice_select)) },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_siliconflow_voice_select_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = voiceDropdownExpanded,
                                        onDismissRequest = { voiceDropdownExpanded = false }
                                    ) {
                                        availableVoices.forEach { voice ->
                                            DropdownMenuItem(
                                                text = { Text(voice.name) },
                                                onClick = {
                                                    ttsVoiceIdInput = voice.id
                                                    voiceDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                // 自定义音色ID输入框
                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_siliconflow_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_siliconflow_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_siliconflow_voice_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.MINIMAX_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_minimax_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_minimax_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_minimax_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_minimax_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_minimax_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_minimax_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_minimax_model_name)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_minimax_model_name_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_minimax_model_name_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_minimax_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_minimax_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_minimax_voice_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.MIMO_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_mimo_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_mimo_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_mimo_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_mimo_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_mimo_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_mimo_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_mimo_model_name)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_mimo_model_name_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_mimo_model_name_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                var mimoVoiceDropdownExpanded by remember { mutableStateOf(false) }
                                val mimoVoices = remember { MimoVoiceProvider.AVAILABLE_VOICES }
                                val selectedMimoVoiceName = remember(ttsVoiceIdInput) {
                                    mimoVoices.find { it.id == ttsVoiceIdInput }?.name
                                        ?: context.getString(R.string.speech_services_mimo_voice_custom)
                                }

                                ExposedDropdownMenuBox(
                                    expanded = mimoVoiceDropdownExpanded,
                                    onExpandedChange = { mimoVoiceDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = selectedMimoVoiceName,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_mimo_voice_select)) },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_mimo_voice_select_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = mimoVoiceDropdownExpanded,
                                        onDismissRequest = { mimoVoiceDropdownExpanded = false }
                                    ) {
                                        mimoVoices.forEach { voice ->
                                            DropdownMenuItem(
                                                text = { Text("${voice.name} (${voice.id})") },
                                                onClick = {
                                                    ttsVoiceIdInput = voice.id
                                                    mimoVoiceDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_mimo_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_mimo_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    minLines = 3,
                                    maxLines = 8,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_mimo_voice_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.DOUBAO_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_doubao_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_doubao_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_doubao_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_doubao_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_doubao_appid)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_doubao_appid_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_doubao_token)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_doubao_token_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                var doubaoVoiceDropdownExpanded by remember { mutableStateOf(false) }
                                val doubaoVoices = remember { DoubaoVoiceProvider.AVAILABLE_VOICES }
                                val selectedDoubaoVoiceName = remember(ttsVoiceIdInput) {
                                    doubaoVoices.find { it.id == ttsVoiceIdInput }?.name
                                        ?: context.getString(R.string.speech_services_doubao_voice_custom)
                                }

                                ExposedDropdownMenuBox(
                                    expanded = doubaoVoiceDropdownExpanded,
                                    onExpandedChange = { doubaoVoiceDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = selectedDoubaoVoiceName,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_doubao_voice_select)) },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_doubao_voice_select_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = doubaoVoiceDropdownExpanded,
                                        onDismissRequest = { doubaoVoiceDropdownExpanded = false }
                                    ) {
                                        doubaoVoices.forEach { voice ->
                                            DropdownMenuItem(
                                                text = { Text("${voice.name} (${voice.id})") },
                                                onClick = {
                                                    ttsVoiceIdInput = voice.id
                                                    doubaoVoiceDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_doubao_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_doubao_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_doubao_voice_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )
                            }
                        }

                        AnimatedVisibility(visible = isStepTts) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_step_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_step_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_step_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_step_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_step_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_step_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                // 预置模型下拉
                                var stepModelDropdownExpanded by remember { mutableStateOf(false) }
                                val stepModels = remember { StepTtsVoiceProvider.AVAILABLE_MODELS }

                                ExposedDropdownMenuBox(
                                    expanded = stepModelDropdownExpanded,
                                    onExpandedChange = { stepModelDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = stepModel,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_step_model_select)) },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_step_model_select_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = stepModelDropdownExpanded,
                                        onDismissRequest = { stepModelDropdownExpanded = false }
                                    ) {
                                        stepModels.forEach { model ->
                                            DropdownMenuItem(
                                                text = { Text(model) },
                                                onClick = {
                                                    ttsModelNameInput = model
                                                    stepModelDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_step_model_name)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_step_model_name_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_step_model_name_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                // 预置音色下拉
                                var stepVoiceDropdownExpanded by remember { mutableStateOf(false) }
                                val selectedStepVoiceName = remember(stepVoices, ttsVoiceIdInput) {
                                    val id = ttsVoiceIdInput.trim().ifBlank { StepTtsVoiceProvider.DEFAULT_VOICE_ID }
                                    stepVoices.find { it.id == id }?.name
                                        ?: context.getString(R.string.speech_services_step_voice_custom)
                                }

                                ExposedDropdownMenuBox(
                                    expanded = stepVoiceDropdownExpanded,
                                    onExpandedChange = { stepVoiceDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = selectedStepVoiceName,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_step_voice_select)) },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_step_voice_select_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = stepVoiceDropdownExpanded,
                                        onDismissRequest = { stepVoiceDropdownExpanded = false }
                                    ) {
                                        stepVoices.forEach { voice ->
                                            DropdownMenuItem(
                                                text = { Text("${voice.name} (${voice.id})") },
                                                onClick = {
                                                    ttsVoiceIdInput = voice.id
                                                    stepVoiceDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    isError = stepVoiceUnsupported,
                                    label = { Text(stringResource(R.string.speech_services_step_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_step_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(
                                                if (stepVoiceUnsupported) R.string.speech_services_step_voice_unsupported
                                                else R.string.speech_services_step_voice_id_hint
                                            ),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                // 音频输出格式下拉
                                var stepFormatDropdownExpanded by remember { mutableStateOf(false) }
                                val stepFormats = remember { StepTtsVoiceProvider.RESPONSE_FORMATS }

                                ExposedDropdownMenuBox(
                                    expanded = stepFormatDropdownExpanded,
                                    onExpandedChange = { stepFormatDropdownExpanded = it }
                                ) {
                                    OutlinedTextField(
                                        value = stepOptions.getOrDefault(
                                            StepTtsVoiceProvider.OPTION_RESPONSE_FORMAT, StepTtsVoiceProvider.DEFAULT_RESPONSE_FORMAT
                                        ),
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.speech_services_step_response_format)) },
                                        supportingText = {
                                            Text(
                                                text = stringResource(R.string.speech_services_step_response_format_hint),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        },
                                        trailingIcon = {
                                            Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_step_response_format_icon))
                                        },
                                        modifier = Modifier.menuAnchor().fillMaxWidth()
                                    )
                                    ExposedDropdownMenu(
                                        expanded = stepFormatDropdownExpanded,
                                        onDismissRequest = { stepFormatDropdownExpanded = false }
                                    ) {
                                        stepFormats.forEach { format ->
                                            DropdownMenuItem(
                                                text = { Text(format) },
                                                onClick = {
                                                    stepOptions = stepOptions + (StepTtsVoiceProvider.OPTION_RESPONSE_FORMAT to format)
                                                    stepFormatDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                val stepVolumeInput = stepOptions.getOrDefault(
                                    StepTtsVoiceProvider.OPTION_VOLUME, StepTtsVoiceProvider.DEFAULT_VOLUME
                                ).toFloat()
                                Text(
                                    text = stringResource(R.string.speech_services_step_volume_value, stepVolumeInput),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Slider(
                                    value = stepVolumeInput,
                                    onValueChange = {
                                        val volume = "%.1f".format(java.util.Locale.US, it)
                                        stepOptions = stepOptions + (StepTtsVoiceProvider.OPTION_VOLUME to volume)
                                    },
                                    valueRange = 0.1f..2.0f,
                                    steps = 18
                                )
                                Text(
                                    text = stringResource(R.string.speech_services_step_volume_hint),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                if (stepLabels.isNotEmpty()) {
                                    var stepVoiceLabelDropdownExpanded by remember { mutableStateOf(false) }
                                    val stepVoiceLabelInput = stepOptions[StepTtsVoiceProvider.OPTION_VOICE_LABEL]
                                        ?.takeIf { it in stepLabels }.orEmpty()
                                    ExposedDropdownMenuBox(
                                        expanded = stepVoiceLabelDropdownExpanded,
                                        onExpandedChange = { stepVoiceLabelDropdownExpanded = it }
                                    ) {
                                        OutlinedTextField(
                                            value = stepVoiceLabelInput.ifBlank {
                                                stringResource(R.string.speech_services_step_voice_label_none)
                                            },
                                            onValueChange = {},
                                            readOnly = true,
                                            label = { Text(stringResource(R.string.speech_services_step_voice_label)) },
                                            supportingText = {
                                                Text(
                                                    text = stringResource(R.string.speech_services_step_voice_label_hint),
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                            },
                                            trailingIcon = {
                                                Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_step_voice_label_icon))
                                            },
                                            modifier = Modifier.menuAnchor().fillMaxWidth()
                                        )
                                        ExposedDropdownMenu(
                                            expanded = stepVoiceLabelDropdownExpanded,
                                            onDismissRequest = { stepVoiceLabelDropdownExpanded = false }
                                        ) {
                                            DropdownMenuItem(
                                                text = { Text(stringResource(R.string.speech_services_step_voice_label_none)) },
                                                onClick = {
                                                    stepOptions = stepOptions - StepTtsVoiceProvider.OPTION_VOICE_LABEL
                                                    stepVoiceLabelDropdownExpanded = false
                                                }
                                            )
                                            stepLabels.forEach { label ->
                                                DropdownMenuItem(
                                                    text = {
                                                        Text(
                                                            label + if (label in StepTtsVoiceProvider.EMOTION_LABELS) {
                                                                stringResource(R.string.speech_services_step_voice_label_emotion_suffix)
                                                            } else {
                                                                stringResource(R.string.speech_services_step_voice_label_style_suffix)
                                                            }
                                                        )
                                                    },
                                                    onClick = {
                                                        stepOptions = stepOptions + (StepTtsVoiceProvider.OPTION_VOICE_LABEL to label)
                                                        stepVoiceLabelDropdownExpanded = false
                                                    }
                                                )
                                            }
                                        }
                                    }
                                }
                                if (stepInstructionLimit > 0) {
                                    OutlinedTextField(
                                        value = stepInstructionInput,
                                        onValueChange = {
                                            val key = StepTtsVoiceProvider.OPTION_INSTRUCTION
                                            stepOptions = if (it.isEmpty()) stepOptions - key else stepOptions + (key to it)
                                        },
                                        isError = stepInstructionTooLong,
                                        label = { Text(stringResource(R.string.speech_services_step_instruction)) },
                                        placeholder = { Text(stringResource(R.string.speech_services_step_instruction_placeholder)) },
                                        modifier = Modifier.fillMaxWidth(),
                                        minLines = 2,
                                        maxLines = 4,
                                        supportingText = {
                                            Text(
                                                text = stringResource(R.string.speech_services_step_instruction_hint),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.OPENAI_WS_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_openai_ws_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_ws_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_ws_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_openai_ws_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_model)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_ws_model_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_openai_ws_model_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(16.dp))

                                Text(
                                    text = stringResource(R.string.speech_services_openai_voice_settings),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                val builtinRealtimeVoices = remember { OpenAIRealtimeVoiceProvider.AVAILABLE_VOICES }
                                var openAiRealtimeShowVoicesDialog by remember { mutableStateOf(false) }
                                var openAiRealtimeVoiceSearchQuery by remember { mutableStateOf("") }

                                val filteredRealtimeVoices = remember(builtinRealtimeVoices, openAiRealtimeVoiceSearchQuery) {
                                    val q = openAiRealtimeVoiceSearchQuery.trim().lowercase()
                                    if (q.isBlank()) {
                                        builtinRealtimeVoices
                                    } else {
                                        builtinRealtimeVoices.filter { v ->
                                            v.id.lowercase().contains(q) || v.name.lowercase().contains(q)
                                        }
                                    }
                                }

                                LaunchedEffect(openAiRealtimeShowVoicesDialog) {
                                    if (openAiRealtimeShowVoicesDialog) {
                                        openAiRealtimeVoiceSearchQuery = ""
                                    }
                                }

                                if (openAiRealtimeShowVoicesDialog) {
                                    AlertDialog(
                                        onDismissRequest = { openAiRealtimeShowVoicesDialog = false },
                                        title = { Text(stringResource(R.string.speech_services_openai_voice_select)) },
                                        text = {
                                            Column {
                                                OutlinedTextField(
                                                    value = openAiRealtimeVoiceSearchQuery,
                                                    onValueChange = { openAiRealtimeVoiceSearchQuery = it },
                                                    label = { Text(stringResource(R.string.search)) },
                                                    leadingIcon = {
                                                        Icon(
                                                            imageVector = Icons.Default.Search,
                                                            contentDescription = stringResource(R.string.search),
                                                            modifier = Modifier.size(18.dp)
                                                        )
                                                    },
                                                    trailingIcon = {
                                                        if (openAiRealtimeVoiceSearchQuery.isNotBlank()) {
                                                            IconButton(onClick = { openAiRealtimeVoiceSearchQuery = "" }) {
                                                                Icon(
                                                                    imageVector = Icons.Default.Clear,
                                                                    contentDescription = stringResource(R.string.clear)
                                                                )
                                                            }
                                                        }
                                                    },
                                                    modifier = Modifier.fillMaxWidth(),
                                                    singleLine = true
                                                )

                                                Spacer(modifier = Modifier.height(8.dp))

                                                if (filteredRealtimeVoices.isEmpty()) {
                                                    Text(
                                                        text = stringResource(R.string.no_models_found),
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                } else {
                                                    LazyColumn(modifier = Modifier.heightIn(max = 360.dp)) {
                                                        items(
                                                            items = filteredRealtimeVoices,
                                                            key = { it.id }
                                                        ) { voice ->
                                                            val displayName = if (voice.name == voice.id) {
                                                                voice.name
                                                            } else {
                                                                "${voice.name} (${voice.id})"
                                                            }
                                                            DropdownMenuItem(
                                                                text = { Text(displayName) },
                                                                onClick = {
                                                                    ttsVoiceIdInput = voice.id
                                                                    openAiRealtimeShowVoicesDialog = false
                                                                }
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        },
                                        confirmButton = {
                                            TextButton(onClick = { openAiRealtimeShowVoicesDialog = false }) {
                                                Text(stringResource(android.R.string.ok))
                                            }
                                        }
                                    )
                                }

                                OutlinedTextField(
                                    value = ttsVoiceIdInput,
                                    onValueChange = { ttsVoiceIdInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_voice_id)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_ws_voice_id_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_openai_ws_voice_id_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    },
                                    trailingIcon = {
                                        IconButton(onClick = { openAiRealtimeShowVoicesDialog = true }) {
                                            Icon(
                                                imageVector = Icons.AutoMirrored.Filled.FormatListBulleted,
                                                contentDescription = stringResource(R.string.speech_services_openai_voice_select_icon)
                                            )
                                        }
                                    }
                                )
                            }
                        }

                        AnimatedVisibility(visible = ttsServiceTypeInput == VoiceServiceFactory.VoiceServiceType.OPENAI_TTS) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_openai_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsUrlTemplateInput,
                                    onValueChange = { ttsUrlTemplateInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_openai_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                OutlinedTextField(
                                    value = ttsApiKeyInput,
                                    onValueChange = { ttsApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                var openAiModels by remember { mutableStateOf<List<ModelOption>>(emptyList()) }
                                var openAiModelsFetchError by remember { mutableStateOf<String?>(null) }
                                var openAiModelsRefreshing by remember { mutableStateOf(false) }
                                var openAiShowModelsDialog by remember { mutableStateOf(false) }
                                var openAiModelSearchQuery by remember { mutableStateOf("") }

                                fun refreshOpenAiModels() {
                                    if (openAiModelsRefreshing) return
                                    openAiModelsRefreshing = true
                                    openAiModelsFetchError = null
                                    scope.launch {
                                        try {
                                            val result = ModelListFetcher.getModelsList(
                                                context = context,
                                                apiKey = ttsApiKeyInput,
                                                apiEndpoint = ttsUrlTemplateInput,
                                                apiProviderType = ApiProviderType.OPENAI_GENERIC
                                            )
                                            result.fold(
                                                onSuccess = { models ->
                                                    openAiModels = models
                                                },
                                                onFailure = { e ->
                                                    openAiModelsFetchError =
                                                        context.getString(
                                                            R.string.speech_services_openai_models_fetch_failed,
                                                            e.message ?: "Unknown error"
                                                        )
                                                }
                                            )
                                        } finally {
                                            openAiModelsRefreshing = false
                                        }
                                    }
                                }

                                val filteredOpenAiModels = remember(openAiModels, openAiModelSearchQuery) {
                                    val q = openAiModelSearchQuery.trim().lowercase()
                                    if (q.isBlank()) {
                                        openAiModels
                                    } else {
                                        openAiModels.filter { m ->
                                            m.id.lowercase().contains(q) || m.name.lowercase().contains(q)
                                        }
                                    }
                                }

                                LaunchedEffect(openAiShowModelsDialog) {
                                    if (openAiShowModelsDialog) {
                                        openAiModelSearchQuery = ""
                                    }
                                }

                                if (openAiShowModelsDialog) {
                                    AlertDialog(
                                        onDismissRequest = { openAiShowModelsDialog = false },
                                        title = { Text(stringResource(R.string.speech_services_openai_model_select)) },
                                        text = {
                                            Column {
                                                OutlinedTextField(
                                                    value = openAiModelSearchQuery,
                                                    onValueChange = { openAiModelSearchQuery = it },
                                                    label = { Text(stringResource(R.string.search_models)) },
                                                    leadingIcon = {
                                                        Icon(
                                                            imageVector = Icons.Default.Search,
                                                            contentDescription = stringResource(R.string.search),
                                                            modifier = Modifier.size(18.dp)
                                                        )
                                                    },
                                                    trailingIcon = {
                                                        if (openAiModelSearchQuery.isNotBlank()) {
                                                            IconButton(onClick = { openAiModelSearchQuery = "" }) {
                                                                Icon(
                                                                    imageVector = Icons.Default.Clear,
                                                                    contentDescription = stringResource(R.string.clear)
                                                                )
                                                            }
                                                        }
                                                    },
                                                    modifier = Modifier.fillMaxWidth(),
                                                    singleLine = true
                                                )

                                                Spacer(modifier = Modifier.height(8.dp))

                                                if (filteredOpenAiModels.isEmpty()) {
                                                    Text(
                                                        text = stringResource(R.string.no_models_found),
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                } else {
                                                    LazyColumn(
                                                        modifier = Modifier.heightIn(max = 360.dp)
                                                    ) {
                                                        items(
                                                            items = filteredOpenAiModels,
                                                            key = { it.id }
                                                        ) { model ->
                                                            val displayName = if (model.name == model.id) {
                                                                model.name
                                                            } else {
                                                                "${model.name} (${model.id})"
                                                            }
                                                            DropdownMenuItem(
                                                                text = { Text(displayName) },
                                                                onClick = {
                                                                    ttsModelNameInput = model.id
                                                                    openAiShowModelsDialog = false
                                                                }
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        },
                                        confirmButton = {
                                            TextButton(
                                                onClick = { openAiShowModelsDialog = false }
                                            ) {
                                                Text(stringResource(android.R.string.ok))
                                            }
                                        }
                                    )
                                }

                                OutlinedTextField(
                                    value = ttsModelNameInput,
                                    onValueChange = { ttsModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_model)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_model_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    trailingIcon = {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            IconButton(
                                                onClick = { refreshOpenAiModels() },
                                                enabled =
                                                    !openAiModelsRefreshing &&
                                                        ttsUrlTemplateInput.isNotBlank() &&
                                                        ttsApiKeyInput.isNotBlank()
                                            ) {
                                                if (openAiModelsRefreshing) {
                                                    CircularProgressIndicator(
                                                        modifier = Modifier.size(18.dp),
                                                        strokeWidth = 2.dp
                                                    )
                                                } else {
                                                    Icon(
                                                        imageVector = Icons.Default.Refresh,
                                                        contentDescription = stringResource(R.string.speech_services_openai_models_refresh)
                                                    )
                                                }
                                            }

                                            IconButton(
                                                onClick = { openAiShowModelsDialog = true },
                                                enabled = openAiModels.isNotEmpty()
                                            ) {
                                                Icon(
                                                    imageVector = Icons.AutoMirrored.Filled.FormatListBulleted,
                                                    contentDescription = stringResource(R.string.available_models_list)
                                                )
                                            }
                                        }
                                    }
                                )

                                openAiModelsFetchError?.let { msg ->
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = msg,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }

                                Spacer(modifier = Modifier.height(16.dp))

                                Text(
                                    text = stringResource(R.string.speech_services_openai_voice_settings),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                key(currentTtsProfileId, ttsUrlTemplateInput, ttsApiKeyInput) {
                                    RemoteTtsVoiceField(
                                        endpointUrl = ttsUrlTemplateInput,
                                        apiKey = ttsApiKeyInput,
                                        voiceId = ttsVoiceIdInput,
                                        isHttp = false,
                                        onVoiceSelected = { ttsVoiceIdInput = it },
                                    )
                                }
                            }
                        }
                    }
                }
                }

                if (selectedTabIndex == 0) item(key = "saved-tts-voices") {
                    SavedTtsVoices(
                        profiles = ttsProfiles.map { SpeechProfileOption(it.id, it.name) },
                        activeId = currentTtsProfileId,
                        onSave = { showSaveVoiceDialog = true },
                        onSelect = ::selectTtsProfile,
                        onRename = { renameTtsProfileId = it },
                        onDelete = { ttsProfilePendingDeletionId = it },
                        onMove = { from, to ->
                            scope.launch {
                                try {
                                    profilePrefs.moveTtsProfile(from, to)
                                    ttsProfileError = null
                                } catch (error: Exception) {
                                    AppLogger.e("SpeechServicesSettings", "Failed to reorder TTS profiles", error)
                                    ttsProfileError = error.message
                                }
                            }
                        },
                    )
                }

                if (selectedTabIndex == 1) item(key = "stt-settings") {
                // --- STT Section ---
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    border = BorderStroke(0.7.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {

                        Text(
                            text = stringResource(R.string.speech_services_service_type),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(bottom = 4.dp)
                        )

                        var sttDropdownExpanded by remember { mutableStateOf(false) }

                        ExposedDropdownMenuBox(
                            expanded = sttDropdownExpanded,
                            onExpandedChange = { sttDropdownExpanded = it }
                        ) {
                            OutlinedTextField(
                                value = when(sttServiceTypeInput) {
                                    SpeechServiceFactory.SpeechServiceType.SHERPA_NCNN -> stringResource(R.string.speech_services_stt_type_sherpa)
                                    SpeechServiceFactory.SpeechServiceType.OPENAI_STT -> stringResource(R.string.speech_services_stt_type_openai)
                                    SpeechServiceFactory.SpeechServiceType.DEEPGRAM_STT -> stringResource(R.string.speech_services_stt_type_deepgram)
                                },
                                onValueChange = {},
                                readOnly = true,
                                label = { Text(stringResource(R.string.speech_services_stt_engine)) },
                                trailingIcon = { 
                                    Icon(Icons.Default.ArrowDropDown, stringResource(R.string.speech_services_dropdown_expand))
                                },
                                modifier = Modifier.menuAnchor().fillMaxWidth()
                            )
                            ExposedDropdownMenu(
                                expanded = sttDropdownExpanded,
                                onDismissRequest = { sttDropdownExpanded = false }
                            ) {
                                SpeechServiceFactory.SpeechServiceType.values().forEach { type ->
                                    DropdownMenuItem(
                                        text = { 
                                            Text(
                                                text = when(type) {
                                                    SpeechServiceFactory.SpeechServiceType.SHERPA_NCNN -> stringResource(R.string.speech_services_stt_type_sherpa)
                                                    SpeechServiceFactory.SpeechServiceType.OPENAI_STT -> stringResource(R.string.speech_services_stt_type_openai)
                                                    SpeechServiceFactory.SpeechServiceType.DEEPGRAM_STT -> stringResource(R.string.speech_services_stt_type_deepgram)
                                                },
                                                fontWeight = if (sttServiceTypeInput == type) FontWeight.Medium else FontWeight.Normal
                                            ) 
                                        },
                                        onClick = {
                                            sttServiceTypeInput = type
                                            sttDropdownExpanded = false
                                        },
                                        enabled = true
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(visible = sttServiceTypeInput == SpeechServiceFactory.SpeechServiceType.OPENAI_STT) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_openai_stt_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttEndpointUrlInput,
                                    onValueChange = { sttEndpointUrlInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_stt_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_stt_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_openai_stt_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttApiKeyInput,
                                    onValueChange = { sttApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_stt_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_stt_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttModelNameInput,
                                    onValueChange = { sttModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_openai_stt_model)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_openai_stt_model_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )
                                if (AudioTranscriptionProtocol.isSiliconFlowEndpoint(sttEndpointUrlInput)) {
                                    Text(
                                        text = stringResource(R.string.speech_services_openai_stt_siliconflow_models_hint),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(visible = sttServiceTypeInput == SpeechServiceFactory.SpeechServiceType.DEEPGRAM_STT) {
                            Column(modifier = Modifier.padding(top = 16.dp)) {
                                Text(
                                    text = stringResource(R.string.speech_services_deepgram_stt_config),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Medium
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttEndpointUrlInput,
                                    onValueChange = { sttEndpointUrlInput = it },
                                    label = { Text(stringResource(R.string.speech_services_deepgram_stt_url)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_deepgram_stt_url_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true,
                                    supportingText = {
                                        Text(
                                            text = stringResource(R.string.speech_services_deepgram_stt_url_hint),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttApiKeyInput,
                                    onValueChange = { sttApiKeyInput = it },
                                    label = { Text(stringResource(R.string.speech_services_deepgram_stt_api_key)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_deepgram_stt_api_key_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                OutlinedTextField(
                                    value = sttModelNameInput,
                                    onValueChange = { sttModelNameInput = it },
                                    label = { Text(stringResource(R.string.speech_services_deepgram_stt_model)) },
                                    placeholder = { Text(stringResource(R.string.speech_services_deepgram_stt_model_placeholder)) },
                                    modifier = Modifier.fillMaxWidth(),
                                    singleLine = true
                                )
                            }
                        }
                        
                    }
                }
                }

                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(
                            imageVector = Icons.Default.Info,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (selectedTabIndex == 0) {
                                stringResource(R.string.speech_services_info_tts_desc)
                            } else {
                                stringResource(R.string.speech_services_info_stt_desc)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                if (selectedTabIndex == 0) item {
                    OutlinedButton(
                        onClick = onNavigateToTextToSpeech,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = Icons.Default.VolumeUp,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(stringResource(R.string.speech_services_test_tts))
                    }
                }

                item {
                    Spacer(modifier = Modifier.height(16.dp))
                }
            }
        }
    }

    if (simpleTtsShowVoiceDialog) {
        AlertDialog(
            onDismissRequest = { simpleTtsShowVoiceDialog = false },
            title = { Text(stringResource(R.string.speech_services_simple_tts_voice_select)) },
            text = {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                ) {
                    item {
                        TextButton(
                            onClick = {
                                ttsVoiceIdInput = ""
                                simpleTtsShowVoiceDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(stringResource(R.string.speech_services_simple_tts_voice_default))
                        }
                    }
                    items(simpleTtsFilteredVoices) { voice ->
                        TextButton(
                            onClick = {
                                ttsVoiceIdInput = voice.id
                                if (ttsLocaleTagInput.isBlank()) {
                                    ttsLocaleTagInput = voice.locale
                                }
                                simpleTtsShowVoiceDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("${voice.name} (${voice.locale})")
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { simpleTtsShowVoiceDialog = false }) {
                    Text(stringResource(android.R.string.cancel))
                }
            }
        )
    }

    if (showCreateTtsProfileDialog || showSaveVoiceDialog) {
        val template = editedTtsProfile()
        val makeActive = showCreateTtsProfileDialog
        SpeechProfileNameDialog(
            title = stringResource(
                if (makeActive) R.string.speech_services_profile_create else R.string.speech_services_save_voice
            ),
            confirmEnabled = template != null,
            onDismiss = {
                showCreateTtsProfileDialog = false
                showSaveVoiceDialog = false
            },
            onConfirm = { name ->
                scope.launch {
                    try {
                        profilePrefs.createTtsProfile(name, checkNotNull(template), makeActive = makeActive)
                        if (makeActive) VoiceServiceFactory.resetInstance()
                        ttsProfileError = null
                        showCreateTtsProfileDialog = false
                        showSaveVoiceDialog = false
                        snackbarHostState.showSnackbar(context.getString(R.string.speech_services_profile_created))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to create TTS profile", error)
                        ttsProfileError = error.message
                    }
                }
            },
        )
    }

    if (showCreateSttProfileDialog) {
        SpeechProfileNameDialog(
            title = stringResource(R.string.speech_services_profile_create),
            onDismiss = { showCreateSttProfileDialog = false },
            onConfirm = { name ->
                scope.launch {
                    try {
                        profilePrefs.createSttProfile(name, activeSttProfile)
                        SpeechServiceFactory.resetInstance()
                        sttProfileError = null
                        showCreateSttProfileDialog = false
                        snackbarHostState.showSnackbar(context.getString(R.string.speech_services_profile_created))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to create STT profile", error)
                        sttProfileError = error.message
                    }
                }
            },
        )
    }

    val renameTtsProfile = ttsProfiles.firstOrNull { it.id == renameTtsProfileId }
    if (renameTtsProfile != null) {
        SpeechProfileNameDialog(
            title = stringResource(R.string.rename_action),
            initialName = renameTtsProfile.name,
            onDismiss = { renameTtsProfileId = null },
            onConfirm = { name ->
                scope.launch {
                    try {
                        profilePrefs.updateTtsProfile(renameTtsProfile.copy(name = name))
                        ttsProfileError = null
                        renameTtsProfileId = null
                        snackbarHostState.showSnackbar(context.getString(R.string.config_renamed))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to rename TTS profile", error)
                        ttsProfileError = error.message
                    }
                }
            },
        )
    }

    if (showRenameSttProfileDialog) {
        SpeechProfileNameDialog(
            title = stringResource(R.string.rename_action),
            initialName = renameSttProfileName,
            onDismiss = {
                showRenameSttProfileDialog = false
                renameSttProfileName = ""
            },
            onConfirm = { name ->
                scope.launch {
                    try {
                        profilePrefs.updateSttProfile(activeSttProfile.copy(name = name))
                        sttProfileError = null
                        showRenameSttProfileDialog = false
                        renameSttProfileName = ""
                        snackbarHostState.showSnackbar(context.getString(R.string.config_renamed))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to rename STT profile", error)
                        sttProfileError = error.message
                    }
                }
            },
        )
    }

    val ttsProfilePendingDeletion = ttsProfiles.firstOrNull { it.id == ttsProfilePendingDeletionId }
    if (ttsProfilePendingDeletion != null) {
        SpeechProfileDeleteDialog(
            profileName = ttsProfilePendingDeletion.name,
            onDismiss = { ttsProfilePendingDeletionId = null },
            onConfirm = {
                scope.launch {
                    try {
                        profilePrefs.deleteTtsProfile(ttsProfilePendingDeletion.id)
                        ttsProfileError = null
                        ttsProfilePendingDeletionId = null
                        snackbarHostState.showSnackbar(context.getString(R.string.config_deleted))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to delete TTS profile", error)
                        ttsProfileError = error.message
                    }
                }
            },
        )
    }

    val sttProfilePendingDeletion = sttProfiles.firstOrNull { it.id == sttProfilePendingDeletionId }
    if (sttProfilePendingDeletion != null) {
        SpeechProfileDeleteDialog(
            profileName = sttProfilePendingDeletion.name,
            onDismiss = { sttProfilePendingDeletionId = null },
            onConfirm = {
                scope.launch {
                    try {
                        profilePrefs.deleteSttProfile(sttProfilePendingDeletion.id)
                        sttProfileError = null
                        sttProfilePendingDeletionId = null
                        snackbarHostState.showSnackbar(context.getString(R.string.config_deleted))
                    } catch (error: Exception) {
                        AppLogger.e("SpeechServicesSettings", "Failed to delete STT profile", error)
                        sttProfileError = error.message
                    }
                }
            },
        )
    }
}

@Composable
private fun SpeechServicesModeTabs(
    selectedTabIndex: Int,
    onTabSelected: (Int) -> Unit,
) {
    TabRow(selectedTabIndex = selectedTabIndex) {
        Tab(
            selected = selectedTabIndex == 0,
            onClick = { onTabSelected(0) },
            text = { Text(stringResource(R.string.speech_services_info_tts_title)) },
        )
        Tab(
            selected = selectedTabIndex == 1,
            onClick = { onTabSelected(1) },
            text = { Text(stringResource(R.string.speech_services_info_stt_title)) },
        )
    }
}

private data class SpeechProfileOption(
    val id: String,
    val name: String,
)

@Composable
private fun SpeechProfileManagementBar(
    selectedTabIndex: Int,
    ttsProfiles: List<SpeechProfileOption>,
    sttProfiles: List<SpeechProfileOption>,
    currentTtsProfileId: String,
    currentSttProfileId: String,
    ttsProfileError: String?,
    sttProfileError: String?,
    onCreateTts: () -> Unit,
    onCreateStt: () -> Unit,
    onRenameTts: () -> Unit,
    onRenameStt: () -> Unit,
    onSelectTts: (String) -> Unit,
    onSelectStt: (String) -> Unit,
    onDeleteTts: (String) -> Unit,
    onDeleteStt: (String) -> Unit,
) {
    if (selectedTabIndex == 0) {
        SpeechProfileSelector(
            title = stringResource(R.string.speech_services_tts_profiles),
            profiles = ttsProfiles,
            activeProfileId = currentTtsProfileId,
            errorMessage = ttsProfileError,
            onCreate = onCreateTts,
            onRename = onRenameTts,
            onSelect = onSelectTts,
            onDelete = onDeleteTts,
        )
    } else {
        SpeechProfileSelector(
            title = stringResource(R.string.speech_services_stt_profiles),
            profiles = sttProfiles,
            activeProfileId = currentSttProfileId,
            errorMessage = sttProfileError,
            onCreate = onCreateStt,
            onRename = onRenameStt,
            onSelect = onSelectStt,
            onDelete = onDeleteStt,
        )
    }
}

/** Renders the active speech profile and the independent profile actions. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SpeechProfileSelector(
    title: String,
    profiles: List<SpeechProfileOption>,
    activeProfileId: String,
    errorMessage: String?,
    onCreate: () -> Unit,
    onRename: () -> Unit,
    onSelect: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val activeProfileName = profiles.first { it.id == activeProfileId }.name

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onCreate) {
            Icon(
                imageVector = Icons.Default.Add,
                contentDescription = stringResource(R.string.new_action),
            )
        }
        IconButton(
            onClick = onRename,
            enabled = profiles.any { it.id == activeProfileId },
        ) {
            Icon(
                imageVector = Icons.Default.Edit,
                contentDescription = stringResource(R.string.rename_action),
            )
        }
    }
    Box(modifier = Modifier.fillMaxWidth()) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { expanded = true },
            shape = RoundedCornerShape(8.dp),
            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
            tonalElevation = 0.5.dp,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.speech_services_profile_current),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = activeProfileName,
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.Medium,
                    )
                }
                Icon(
                    imageVector = if (expanded) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                    contentDescription = stringResource(R.string.speech_services_dropdown_expand),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            profiles.forEach { profile ->
                DropdownMenuItem(
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(profile.name, modifier = Modifier.weight(1f))
                            if (profile.id != activeProfileId) {
                                IconButton(onClick = {
                                    expanded = false
                                    onDelete(profile.id)
                                }) {
                                    Icon(
                                        imageVector = Icons.Default.Delete,
                                        contentDescription = stringResource(R.string.speech_services_profile_delete),
                                    )
                                }
                            }
                        }
                    },
                    onClick = {
                        expanded = false
                        onSelect(profile.id)
                    },
                )
            }
        }
    }
    if (errorMessage != null) {
        Text(
            text = errorMessage,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(top = 4.dp),
        )
    }
}

/** Collects a profile name before creating a copied independent profile. */
@Composable
private fun SpeechProfileNameDialog(
    title: String,
    initialName: String = "",
    confirmEnabled: Boolean = true,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var name by remember(initialName) { mutableStateOf(initialName) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                singleLine = true,
                label = { Text(stringResource(R.string.profile_name)) },
                placeholder = { Text(stringResource(R.string.profile_name_placeholder)) },
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) }
        },
        confirmButton = {
            TextButton(
                onClick = { onConfirm(name) },
                enabled = confirmEnabled && name.isNotBlank(),
            ) { Text(stringResource(android.R.string.ok)) }
        },
    )
}

/** Confirms deletion of an inactive speech profile. */
@Composable
private fun SpeechProfileDeleteDialog(
    profileName: String,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.speech_services_profile_delete)) },
        text = {
            Text(stringResource(R.string.speech_services_profile_delete_message, profileName))
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) }
        },
        confirmButton = {
            TextButton(onClick = onConfirm) { Text(stringResource(android.R.string.ok)) }
        },
    )
}

@Composable
private fun RemoteTtsVoiceField(
    endpointUrl: String,
    apiKey: String,
    voiceId: String,
    isHttp: Boolean,
    onVoiceSelected: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val presets = if (isHttp) emptyList() else OpenAIVoiceProvider.AVAILABLE_VOICES.distinctBy { it.id }
    var voices by remember { mutableStateOf(presets) }
    var fetchError by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var showVoicesDialog by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }

    fun refreshVoices() {
        if (refreshing) return
        refreshing = true
        fetchError = null
        scope.launch {
            try {
                val result = VoiceListFetcher.getVoicesList(
                    apiKey = apiKey,
                    ttsEndpointUrl = endpointUrl
                )
                result.fold(
                    onSuccess = { fetched ->
                        voices = fetched
                        showVoicesDialog = true
                    },
                    onFailure = { e ->
                        fetchError =
                            context.getString(
                                R.string.speech_services_openai_voices_fetch_failed,
                                e.message ?: "Unknown error"
                            )
                    }
                )
            } finally {
                refreshing = false
            }
        }
    }

    val filteredVoices = remember(voices, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isBlank()) {
            voices
        } else {
            voices.filter { v ->
                v.id.lowercase().contains(q) || v.name.lowercase().contains(q)
            }
        }
    }

    LaunchedEffect(showVoicesDialog) {
        if (showVoicesDialog) {
            searchQuery = ""
        }
    }

    if (showVoicesDialog) {
        AlertDialog(
            onDismissRequest = { showVoicesDialog = false },
            title = { Text(stringResource(R.string.speech_services_openai_voice_select_icon)) },
            text = {
                Column {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        label = { Text(stringResource(R.string.search)) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Default.Search,
                                contentDescription = stringResource(R.string.search),
                                modifier = Modifier.size(18.dp)
                            )
                        },
                        trailingIcon = {
                            if (searchQuery.isNotBlank()) {
                                IconButton(onClick = { searchQuery = "" }) {
                                    Icon(
                                        imageVector = Icons.Default.Clear,
                                        contentDescription = stringResource(R.string.clear)
                                    )
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    if (filteredVoices.isEmpty()) {
                        Text(
                            text = stringResource(R.string.no_models_found),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        LazyColumn(modifier = Modifier.heightIn(max = 360.dp)) {
                            items(
                                items = filteredVoices,
                                key = { it.id }
                            ) { voice ->
                                val displayName = if (voice.name == voice.id) {
                                    voice.name
                                } else {
                                    "${voice.name} (${voice.id})"
                                }
                                DropdownMenuItem(
                                    text = { Text(displayName) },
                                    onClick = {
                                        onVoiceSelected(voice.id)
                                        showVoicesDialog = false
                                    }
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showVoicesDialog = false }) {
                    Text(stringResource(android.R.string.ok))
                }
            }
        )
    }

    Spacer(modifier = Modifier.height(8.dp))

    OutlinedTextField(
        value = voiceId,
        onValueChange = onVoiceSelected,
        label = { Text(stringResource(R.string.speech_services_openai_voice_id)) },
        placeholder = if (isHttp) null else {
            { Text(stringResource(R.string.speech_services_openai_voice_id_placeholder)) }
        },
        supportingText = if (isHttp) {
            { Text(stringResource(R.string.speech_services_http_voice_hint)) }
        } else null,
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        trailingIcon = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    onClick = { refreshVoices() },
                    enabled =
                        !refreshing &&
                            endpointUrl.isNotBlank() &&
                            (isHttp || apiKey.isNotBlank())
                ) {
                    if (refreshing) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.speech_services_openai_voices_refresh)
                        )
                    }
                }

                IconButton(onClick = { showVoicesDialog = true }, enabled = voices.isNotEmpty()) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.FormatListBulleted,
                        contentDescription = stringResource(R.string.speech_services_openai_voice_select_icon)
                    )
                }
            }
        }
    )

    fetchError?.let { msg ->
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = msg,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error
        )
    }
}

@Composable
private fun SavedTtsVoices(
    profiles: List<SpeechProfileOption>,
    activeId: String,
    onSave: () -> Unit,
    onSelect: (String) -> Unit,
    onRename: (String) -> Unit,
    onDelete: (String) -> Unit,
    onMove: (String, String) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth().padding(12.dp)) {
        Text(stringResource(R.string.speech_services_my_voices), style = MaterialTheme.typography.titleMedium)
        Text(
            stringResource(R.string.speech_services_my_voices_hint),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedButton(onClick = onSave) { Text(stringResource(R.string.speech_services_save_voice)) }

        val listState = rememberLazyListState()
        var orderedProfiles by remember(profiles) { mutableStateOf(profiles) }
        val reorderState = rememberReorderableLazyListState(listState) { from, to ->
            val movedId = orderedProfiles[from.index].id
            val targetId = orderedProfiles[to.index].id
            orderedProfiles = orderedProfiles.toMutableList().apply {
                add(to.index, removeAt(from.index))
            }
            onMove(movedId, targetId)
        }
        LazyColumn(state = listState, modifier = Modifier.heightIn(max = 320.dp)) {
            items(orderedProfiles, key = { it.id }) { profile ->
                ReorderableItem(reorderState, key = profile.id) {
                    val active = profile.id == activeId
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.DragHandle,
                            contentDescription = stringResource(R.string.drag_item, profile.name),
                            modifier = Modifier.draggableHandle().padding(12.dp),
                        )
                        Column(
                            modifier = Modifier.weight(1f).clickable(enabled = !active) { onSelect(profile.id) }
                                .padding(vertical = 8.dp),
                        ) {
                            Text(profile.name, style = MaterialTheme.typography.bodyLarge)
                            if (active) {
                                Text(
                                    stringResource(R.string.speech_services_profile_current),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }
                        IconButton(onClick = { onRename(profile.id) }) {
                            Icon(Icons.Default.Edit, stringResource(R.string.rename_action))
                        }
                        IconButton(enabled = !active, onClick = { onDelete(profile.id) }) {
                            Icon(Icons.Default.Delete, stringResource(R.string.speech_services_profile_delete))
                        }
                    }
                }
            }
        }
    }
}
