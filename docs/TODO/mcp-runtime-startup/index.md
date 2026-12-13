---
fork: https://github.com/yan580938-cpu/Operit
upstream: https://github.com/AAswordman/Operit
issue: https://github.com/AAswordman/Operit/issues/1433
related_issue: https://github.com/AAswordman/Operit/issues/1537, https://github.com/AAswordman/Operit/issues/1538
status: in-progress
---

# MCP runtime startup reliability

## Background

Issue #1433 documents a cold-start failure in which MCP plugins remain deployed but never start. The current startup path can retain a failed pnpm probe for the lifetime of the process. A separate four-second bridge-start throttle can also suppress a retry after the bridge listener has already been killed.

## Intent

Repair the existing startup path without replacing the MCP architecture or changing user-facing configuration.

## Expected result

- A transient terminal/session failure does not become a permanent negative pnpm cache entry.
- The pnpm probe has a finite wait and does not leave its event collector running after cancellation.
- A failed bridge start can be attempted again immediately; a throttle must not suppress the actual start command.
- Concurrent bridge-start requests remain coalesced by the existing in-flight deferred.
- Numeric-looking MCP argument strings remain strings unless the server schema explicitly declares a numeric type.
- JSON array/object arguments retain their nested JSON types, and remote diagnostics expose argument names and types without logging values.

## Scope

- MCPStarter.kt: positive-only cache, bounded probe, exception and cancellation handling.
- MCPBridge.kt: remove the sequential-start throttle that blocks retries after listener cleanup.
- Terminal.kt: cancel the command-event collector in a finally block when a caller times out or is cancelled.
- MCPToolExecutor.kt: preserve numeric-looking scalar strings, decode JSON containers without guessing their string leaves, and add argument-type regression tests.
- StableNameOrdering.kt, MCPManager, and SkillRepository: stabilize map-backed MCP and AI-visible skill names before they enter the system prompt.
- RemoteMcpRuntimeSession.kt: log outgoing argument names and JSON types without logging values.
- McpArgumentTypePreservationTest.kt: cover scalar conversion and nested JSON type preservation.
- StableNameOrderingTest.kt and McpServerRegistrationTest.kt: cover insertion-order-independent prompt source ordering.
- MCPStarter.kt and PluginLoadingScreen.kt: isolate per-plugin failures, keep remote startup independent of local bridge availability, preserve cancellation, and display partial batch success accurately.
- MCPStarter.kt and MCPConfigScreen.kt: make the management switch start/stop live local and remote runtimes, detach disabled tools, and surface operation failures.
- MCPStarterBatchStatusTest.kt: cover complete, partial, and empty startup batches.
- Regression notes and validation expectations in the step documents.

## Out of scope

- Rewriting MCP transport or tool schemas.
- Changing the TerminalCore submodule.
- Claiming device-level success without an Android build and cold-start reproduction.

## Pull request

Target: upstream dev.

Related issues: https://github.com/AAswordman/Operit/issues/1433, https://github.com/AAswordman/Operit/issues/1537, and https://github.com/AAswordman/Operit/issues/1538

## Validation

Source changes and regression cases have been read back from GitHub. No Gradle build, JVM test, or Android device cold-start verification has been run. The repository AGENTS.md requires an explicit user request before running build or test commands.