---
title: Turkish Locale
repo: https://github.com/AAswordman/Operit
base: main (values/strings.xml, 7773 string resources)
status: ready-for-review
---
# Turkish Locale
## Original State
The application registers nine locales (`zh`, `en`, `ja`, `ko`, `es`, `ms`, `id`, `pt-BR`, `ro`) and has
no Turkish resource directory or in-app Turkish option. On a `tr-TR` device the app therefore falls back
to English, and the 353 source keys that have no `values-en` translation are rendered from the Chinese
default resources.
## Intent
Add Turkish as a complete application locale from the upstream Chinese resource source, following the
same integration shape as the Romanian locale (`docs/TODO/romanian_locale`).
## Scope
- `app/src/main/res/values-tr/strings.xml`
- `app/src/main/res/xml/locales_config.xml`
- `app/src/main/java/com/ai/assistance/operit/util/LocaleUtils.kt`
- `app/src/main/java/com/ai/assistance/operit/api/chat/enhance/ConversationService.kt`
- This TODO directory
No existing locale is removed or renamed.
## Expected Result
Turkish appears in the in-app language picker and in the Android locale configuration. The resource file
covers every source resource, preserves XML structure and formatting tokens, and contains no Han residue.
## Steps
1. [Resource Translation](./1_ResourceTranslation.md)
2. [Integration And Validation](./2_IntegrationAndValidation.md)
## Completion
- Added 7,773 Turkish resources with the same key set as the Chinese source
- Registered `tr` without changing existing locale-config entries
- Added Turkish to the in-app selector and translation target mapping
- Key set equality, placeholder multiset equality and XML validity verified; `aapt2 compile` returns 0

## Known Limitation
About 4,700 unique Chinese literals are hardcoded in Kotlin/DEX (tool descriptions, logs, some labels).
They are outside the resource system and cannot be localized by any resource pack. Moving the user-visible
ones to `stringResource`/`getString` is a separate refactor and should be tracked independently.