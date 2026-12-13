# 06 — Isolate plugin startup failures

## Existing behavior

The batch starter launches each enabled MCP plugin with `async`. An exception from one plugin can escape its child coroutine and cancel the batch, preventing unrelated MCP services from completing startup. The final callback also reports `SUCCESS` after the batch even when only part of the configured plugins responded.

Cancellation is a separate control signal. It must propagate rather than being converted into an ordinary plugin failure.

## Change

- Catch ordinary exceptions inside each plugin task and report that plugin as failed while allowing the remaining tasks to finish.
- Treat a plugin-local timeout as that plugin's failure while propagating cancellation of the whole batch.
- Keep cancellation propagation explicit in registration and single-plugin start paths.
- Derive the final batch status from the number of responding plugins. An empty enabled batch remains a successful no-op.
- Preserve each failed plugin's concrete detail in the existing progress callback and persisted server status.
- Display partial startup success as a percentage rather than a generic error.

## Verification cases

1. A fully responding batch reports `SUCCESS`.
2. A partially responding batch reports `PARTIAL_SUCCESS`.
3. An empty enabled batch reports `SUCCESS`.
4. One plugin exception is recorded as that plugin's failure and does not escape the per-plugin task boundary.

[DONE]
