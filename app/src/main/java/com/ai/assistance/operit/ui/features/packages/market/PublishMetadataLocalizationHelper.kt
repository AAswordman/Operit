package com.ai.assistance.operit.ui.features.packages.market

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Undo
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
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
import com.ai.assistance.operit.api.chat.EnhancedAIService
import com.ai.assistance.operit.core.chat.hooks.PromptTurn
import com.ai.assistance.operit.core.chat.hooks.PromptTurnKind
import com.ai.assistance.operit.core.config.FunctionalPrompts
import com.ai.assistance.operit.data.model.FunctionType
import com.ai.assistance.operit.util.AppLogger
import com.ai.assistance.operit.util.ChatUtils
import com.ai.assistance.operit.util.LocaleUtils
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

data class TranslatedPublishMetadata(
    val title: String,
    val description: String,
    val detail: String
)

object PublishMetadataLocalizationService {
    private const val TAG = "PublishMetadataLocalization"

    suspend fun translate(
        context: Context,
        title: String,
        description: String,
        detail: String,
        targetLanguage: String
    ): Result<TranslatedPublishMetadata> {
        val localizedContext = LocaleUtils.getLocalizedContext(context)
        val trimmedTargetLanguage = targetLanguage.trim()
        if (trimmedTargetLanguage.isBlank()) {
            return Result.failure(
                IllegalArgumentException(localizedContext.getString(R.string.publish_localize_invalid_target_language))
            )
        }
        if (title.isBlank() && description.isBlank() && detail.isBlank()) {
            return Result.failure(
                IllegalArgumentException(localizedContext.getString(R.string.publish_localize_empty_fields))
            )
        }

        return try {
            val rawResponse =
                withContext(Dispatchers.IO) {
                    val enhancedAIService = EnhancedAIService.getInstance(context)
                    enhancedAIService.acquireAIServiceForFunction(FunctionType.TRANSLATION).use { lease ->
                        val chatHistory =
                            listOf(
                                PromptTurn(
                                    kind = PromptTurnKind.SYSTEM,
                                    content = FunctionalPrompts.publishMetadataLocalizationSystemPrompt(trimmedTargetLanguage)
                                ),
                                PromptTurn(
                                    kind = PromptTurnKind.USER,
                                    content =
                                        FunctionalPrompts.publishMetadataLocalizationUserPrompt(
                                            targetLanguage = trimmedTargetLanguage,
                                            title = title,
                                            description = description,
                                            detail = detail
                                        )
                                )
                            )
                        val contentBuilder = StringBuilder()
                        var reportedError: String? = null
                        val stream =
                            lease.service.sendMessage(
                                context = context,
                                chatHistory = chatHistory,
                                modelParameters = lease.modelParameters,
                                onNonFatalError = { error ->
                                    if (error.isNotBlank()) {
                                        reportedError = error
                                    }
                                }
                            )
                        stream.collect { chunk ->
                            contentBuilder.append(chunk)
                        }
                        val cleaned = ChatUtils.removeThinkingContent(contentBuilder.toString()).trim()
                        if (cleaned.isBlank()) {
                            val detailMessage = reportedError
                            if (!detailMessage.isNullOrBlank()) {
                                throw IllegalStateException(
                                    localizedContext.getString(R.string.publish_localize_failed_with_reason, detailMessage)
                                )
                            }
                            throw IllegalStateException(
                                localizedContext.getString(R.string.publish_localize_empty_response)
                            )
                        }
                        cleaned
                    }
                }

            val parsed =
                parseTranslatedPublishMetadata(
                    rawResponse = rawResponse,
                    sourceTitle = title,
                    sourceDescription = description,
                    sourceDetail = detail,
                    context = localizedContext
                )
            Result.success(parsed)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLogger.e(TAG, "Failed to translate publish metadata to $trimmedTargetLanguage", e)
            val message =
                e.message?.takeIf { it.isNotBlank() }
                    ?: localizedContext.getString(R.string.publish_localize_failed_generic)
            Result.failure(IllegalStateException(message, e))
        }
    }

    internal fun parseTranslatedPublishMetadata(
        rawResponse: String,
        sourceTitle: String,
        sourceDescription: String,
        sourceDetail: String,
        context: Context
    ): TranslatedPublishMetadata {
        val candidate = stripOptionalMarkdownCodeFence(rawResponse)
        val jsonElement =
            try {
                Json.parseToJsonElement(candidate)
            } catch (e: SerializationException) {
                throw IllegalStateException(
                    context.getString(R.string.publish_localize_invalid_json, e.message ?: "malformed JSON"),
                    e
                )
            } catch (e: IllegalArgumentException) {
                throw IllegalStateException(
                    context.getString(R.string.publish_localize_invalid_json, e.message ?: "malformed JSON"),
                    e
                )
            }

        val jsonObject =
            jsonElement as? JsonObject
                ?: throw IllegalStateException(
                    context.getString(R.string.publish_localize_invalid_json, "root element must be a JSON object")
                )

        val translatedTitle = requireJsonStringField(jsonObject, "title", context)
        val translatedDescription = requireJsonStringField(jsonObject, "description", context)
        val translatedDetail = requireJsonStringField(jsonObject, "detail", context)

        if (sourceTitle.isNotBlank() && translatedTitle.isBlank()) {
            throw IllegalStateException(
                context.getString(R.string.publish_localize_missing_translated_field, "title")
            )
        }
        if (sourceDescription.isNotBlank() && translatedDescription.isBlank()) {
            throw IllegalStateException(
                context.getString(R.string.publish_localize_missing_translated_field, "description")
            )
        }
        if (sourceDetail.isNotBlank() && translatedDetail.isBlank()) {
            throw IllegalStateException(
                context.getString(R.string.publish_localize_missing_translated_field, "detail")
            )
        }

        return TranslatedPublishMetadata(
            title = translatedTitle,
            description = translatedDescription,
            detail = translatedDetail
        )
    }

    private fun requireJsonStringField(
        jsonObject: JsonObject,
        key: String,
        context: Context
    ): String {
        val element =
            jsonObject[key]
                ?: throw IllegalStateException(
                    context.getString(R.string.publish_localize_invalid_json, "missing required key \"$key\"")
                )
        val primitive =
            element as? JsonPrimitive
                ?: throw IllegalStateException(
                    context.getString(R.string.publish_localize_invalid_json, "key \"$key\" must be a string")
                )
        if (!primitive.isString) {
            throw IllegalStateException(
                context.getString(R.string.publish_localize_invalid_json, "key \"$key\" must be a string")
            )
        }
        return primitive.content
    }

    private fun stripOptionalMarkdownCodeFence(text: String): String {
        val trimmed = text.trim()
        if (!trimmed.startsWith("```") || !trimmed.endsWith("```")) {
            return trimmed
        }
        val firstNewline = trimmed.indexOf('\n')
        if (firstNewline == -1) {
            return trimmed
        }
        val openingHeader = trimmed.substring(3, firstNewline).trim()
        if (openingHeader.isNotEmpty() && !openingHeader.equals("json", ignoreCase = true)) {
            return trimmed
        }
        return trimmed.substring(firstNewline + 1, trimmed.length - 3).trim()
    }
}

private data class PendingPublishLocalizationPreview(
    val targetLanguageLabel: String,
    val translated: TranslatedPublishMetadata
)

@Composable
fun PublishMetadataLocalizationSection(
    title: String,
    description: String,
    detail: String,
    isTranslating: Boolean,
    enabled: Boolean,
    isTitleLocked: Boolean,
    onTranslate: suspend (title: String, description: String, detail: String, targetLanguage: String) -> Result<TranslatedPublishMetadata>,
    onApply: (TranslatedPublishMetadata) -> Unit,
    modifier: Modifier = Modifier,
    resetKey: Any? = null
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val targetLanguages =
        remember {
            val all = LocaleUtils.getSupportedLanguages().filter { it.code != LocaleUtils.LanguageCodes.AUTO }
            val preferredCodes = listOf(LocaleUtils.LanguageCodes.ENGLISH, LocaleUtils.LanguageCodes.CHINESE)
            val preferred = preferredCodes.mapNotNull { code -> all.firstOrNull { it.code == code } }
            val rest = all.filter { it.code !in preferredCodes }
            preferred + rest
        }

    var menuExpanded by remember(resetKey) { mutableStateOf(false) }
    var previousSnapshot by remember(resetKey) { mutableStateOf<TranslatedPublishMetadata?>(null) }
    var pendingPreview by remember(resetKey) { mutableStateOf<PendingPublishLocalizationPreview?>(null) }
    var localizationError by remember(resetKey) { mutableStateOf<String?>(null) }

    val hasTranslatableContent =
        (!isTitleLocked && title.isNotBlank()) || description.isNotBlank() || detail.isNotBlank()

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box {
                OutlinedButton(
                    onClick = { menuExpanded = true },
                    enabled = enabled && !isTranslating && hasTranslatableContent
                ) {
                    if (isTranslating) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(stringResource(R.string.publish_localize_translating))
                    } else {
                        Icon(
                            imageVector = Icons.Default.Translate,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.publish_localize_action))
                        Spacer(modifier = Modifier.width(2.dp))
                        Icon(
                            imageVector = Icons.Default.ArrowDropDown,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }

                DropdownMenu(
                    expanded = menuExpanded,
                    onDismissRequest = { menuExpanded = false }
                ) {
                    targetLanguages.forEach { language ->
                        val label =
                            if (language.nativeName == language.displayName) {
                                language.nativeName
                            } else {
                                "${language.nativeName} (${language.displayName})"
                            }
                        DropdownMenuItem(
                            text = { Text(label) },
                            onClick = {
                                menuExpanded = false
                                localizationError = null
                                scope.launch {
                                    onTranslate(
                                        if (isTitleLocked) "" else title,
                                        description,
                                        detail,
                                        language.displayName
                                    ).fold(
                                        onSuccess = { translated ->
                                            pendingPreview =
                                                PendingPublishLocalizationPreview(
                                                    targetLanguageLabel = label,
                                                    translated = translated
                                                )
                                        },
                                        onFailure = { error ->
                                            localizationError =
                                                error.message?.takeIf { it.isNotBlank() }
                                                    ?: context.getString(R.string.publish_localize_failed_generic)
                                        }
                                    )
                                }
                            }
                        )
                    }
                }
            }

            previousSnapshot?.let { snapshot ->
                TextButton(
                    onClick = {
                        localizationError = null
                        onApply(
                            TranslatedPublishMetadata(
                                title = if (isTitleLocked) title else snapshot.title,
                                description = snapshot.description,
                                detail = snapshot.detail
                            )
                        )
                        previousSnapshot = null
                    },
                    enabled = enabled && !isTranslating
                ) {
                    Icon(
                        imageVector = Icons.Default.Undo,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(stringResource(R.string.publish_localize_restore_original))
                }
            }
        }

        localizationError?.let { error ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 12.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = error,
                        modifier = Modifier.weight(1f),
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        style = MaterialTheme.typography.bodySmall
                    )
                    IconButton(
                        onClick = { localizationError = null },
                        modifier = Modifier.size(32.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = stringResource(R.string.cancel),
                            tint = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }
        }
    }

    pendingPreview?.let { preview ->
        PublishLocalizationPreviewDialog(
            preview = preview,
            showTitle = !isTitleLocked && preview.translated.title.isNotBlank(),
            onDismiss = { pendingPreview = null },
            onApply = {
                previousSnapshot =
                    TranslatedPublishMetadata(
                        title = title,
                        description = description,
                        detail = detail
                    )
                onApply(
                    TranslatedPublishMetadata(
                        title = if (isTitleLocked) title else preview.translated.title,
                        description = preview.translated.description,
                        detail = preview.translated.detail
                    )
                )
                pendingPreview = null
            }
        )
    }
}

@Composable
private fun PublishLocalizationPreviewDialog(
    preview: PendingPublishLocalizationPreview,
    showTitle: Boolean,
    onDismiss: () -> Unit,
    onApply: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(stringResource(R.string.publish_localize_preview_title, preview.targetLanguageLabel))
        },
        text = {
            Column(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                        .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = stringResource(R.string.publish_localize_preview_hint),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                if (showTitle) {
                    PreviewFieldBlock(
                        label = stringResource(R.string.publish_localize_field_title),
                        value = preview.translated.title
                    )
                }

                if (preview.translated.description.isNotBlank()) {
                    if (showTitle) {
                        HorizontalDivider()
                    }
                    PreviewFieldBlock(
                        label = stringResource(R.string.publish_localize_field_description),
                        value = preview.translated.description
                    )
                }

                if (preview.translated.detail.isNotBlank()) {
                    if (showTitle || preview.translated.description.isNotBlank()) {
                        HorizontalDivider()
                    }
                    PreviewFieldBlock(
                        label = stringResource(R.string.publish_localize_field_detail),
                        value = preview.translated.detail
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onApply) {
                Text(stringResource(R.string.publish_localize_apply))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.cancel))
            }
        }
    )
}

@Composable
private fun PreviewFieldBlock(
    label: String,
    value: String
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}
