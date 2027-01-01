# 04 — Preserve MCP argument JSON types

## Existing behavior

`MCPToolParameter.smartConvert()` guesses a type when a parameter schema is unavailable. A numeric-looking string such as a longitude can therefore become a JSON number before a remote `tools/call` request is sent. The same recursive guessing can also change string leaves inside JSON arrays and objects.

Issue [#1537](https://github.com/AAswordman/Operit/issues/1537) reports that the Didi MCP server requires coordinate values to remain strings.

## Change

- Convert scalar strings only when the MCP input schema explicitly declares a scalar type.
- When no schema type is available, preserve scalar strings instead of guessing numbers or booleans.
- Continue decoding JSON arrays and objects into structured values while preserving the JSON types of their leaves.
- Log outgoing remote MCP argument names and JSON types, never argument values, so type changes can be diagnosed without exposing coordinates, tokens, phone numbers, or other user data.
- Add regression tests for numeric-looking strings, explicitly typed numbers, and nested JSON values.

## Expected behavior

A value such as `"98.25336"` remains a JSON string unless the tool schema explicitly declares a numeric type. JSON arrays and objects remain structured, and string values inside them remain strings.

## Verification cases

1. An untyped numeric-looking scalar remains a string.
2. A schema-declared string remains a string.
3. A schema-declared number is converted to a number.
4. A JSON array preserves string, number, boolean, and null element types.
5. A JSON object preserves string fields and numeric fields.
6. Remote call diagnostics report argument keys and JSON types without logging values.

[DONE]
