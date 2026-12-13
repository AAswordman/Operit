---
title: Resource Translation
status: completed
---
# Resource Translation
## Baseline
`app/src/main/res/values/strings.xml` is the only source of resource names, values and escaping rules.
It currently holds 7,773 named string resources. `values-en/strings.xml` covers 7,766 of them.
## Implementation
Create `values-tr/strings.xml` with a Turkish translation for every source resource.
- Source text priority: `values-en` value when present, otherwise the Chinese default value.
- Preserve every printf-style placeholder (`%1$s`, `%d`, `%%`) and brace token (`{text}`) exactly.
- Format tokens are validated as a multiset after translation; a mismatch rejects the candidate and keeps
  the source string, so ARG_MISMATCH crashes cannot be introduced.
- Turkish terminology glossary applied for consistency: Sandbox, Ajan, Yetenek, Hafıza, İstem.
- XML escaping: `&`, `<`, `>` entity-escaped, `'` and `"` backslash-escaped, leading `@`/`?` escaped,
  strings with leading/trailing whitespace quoted.
## Acceptance
- Turkish resource key set equals the Chinese source key set (verified: 0 missing, 0 extra, 0 duplicate)
- XML parses and compiles (`aapt2 compile` returns 0)
- Placeholder multisets match the source for every resource (verified: 0 mismatch)
- No Han characters, except four documented keys whose content is language-independent
  (`graph_char_for_measurement`, two MIMO voice-id examples, and the Chinese regulation name quoted
  inside `agreement_serious_content`)
[DONE]