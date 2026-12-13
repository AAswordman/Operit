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
- `python3 tools/string/check_strings.py --simple` -> `[OK] tr: 完整` (0 missing, 0 duplicates)
- `aapt2 compile` on `values-tr` -> exit code 0 (XML escaping valid)
- Scripted audit -> key set identical to `values/`; placeholder multiset mismatches: 0;
  Han characters: 4 documented exceptions only
- **Not run in the authoring environment** (no Gradle/Android build tools): full `assembleDebug`
  and an on-device UI check. Please rely on CI or a maintainer build; expected result is that
  Settings -> Language lists "Türkçe", `tr-TR` resolves to `values-tr`, and formatted strings render
  without `MissingFormatArgumentException`.
## Notes
`locales_config.xml` also feeds Android 13+ per-app language settings, so the OS language picker lists
Turkish after installation.
[DONE]