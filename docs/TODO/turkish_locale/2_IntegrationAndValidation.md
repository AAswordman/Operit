---
title: Integration And Validation
status: completed
---
# Integration And Validation
## Integration
1. `app/src/main/res/xml/locales_config.xml`: append `<locale android:name="tr"/>` after `ro`.
2. `LocaleUtils.kt`: add `const val TURKISH = "tr"` to `LanguageCodes` and
   `Language(LanguageCodes.TURKISH, "Turkish", "Türkçe")` to `supportedLanguages`.
   `LanguageSettingsScreen` renders `LocaleUtils.getSupportedLanguages()`, so no screen change is needed,
   and `supportedLanguageCodes` picks Turkish up automatically (otherwise `tr-TR` would resolve to English).
3. `ConversationService.translateText`: add `LocaleUtils.LanguageCodes.TURKISH -> "Turkish"` so message
   translation targets Turkish instead of falling back to Chinese.
## Validation
- `python3 tools/string/check_strings.py` -> no errors
- `aapt2 compile --dir app/src/main/res` on `values-tr` -> exit code 0
- Manual device check after build: Settings -> Language shows "Türkçe"; system locale `tr-TR` resolves to
  Turkish resources; no ARG_MISMATCH crash on formatted strings.
## Notes
`sdk` locale config also feeds Android 13+ per-app language settings, so the OS language picker lists
Turkish after installation.
[DONE]