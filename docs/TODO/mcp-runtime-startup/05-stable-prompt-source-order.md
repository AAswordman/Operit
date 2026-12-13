# 05 — Stabilize prompt source ordering

## Existing behavior

MCP server configurations and discovered skills are held in concurrent map-backed registries. Copying or filtering those maps preserves the current iteration order, but that order is not a stable contract. The system prompt appends MCP servers and AI-visible skills to the available-packages section, so a registry reload can change the prompt prefix without changing any user-visible configuration.

That changes the serialized request prefix and defeats provider-side prompt caching.

## Change

- Add one shared ordering helper that sorts names case-insensitively and uses the original name as a tie-breaker.
- Return registered MCP servers in this stable order from MCPManager.
- Return AI-visible skills in the same stable order from SkillRepository.
- Preserve the user-configured order of enabled JavaScript packages and built-in tools.

## Verification cases

1. Two MCP registries populated in different insertion orders expose the same server-name sequence.
2. Names differing only by case remain distinct and have deterministic ordering.
3. Maps with different insertion sequences produce the same ordered keys.

[DONE]
