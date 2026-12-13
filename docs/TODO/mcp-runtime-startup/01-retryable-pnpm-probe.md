# 01 — Make the pnpm probe retryable

## Existing behavior

MCPStarter.isPnpmInstalled() caches both positive and negative results. If shared-session creation or the command probe fails during cold start, false remains cached for the process lifetime. Later MCP starts therefore skip the probe even after the terminal becomes ready.

The shared-session creation call currently occurs outside the method's try block, so a terminal session initialization timeout can escape the intended error handling.

## Change

- Cache only a confirmed positive result.
- Put shared-session acquisition and command execution inside the same bounded operation.
- Use a unique success marker instead of matching the substring pnpm.
- Re-throw coroutine cancellation; log ordinary failures and leave the cache unset.
- Keep the probe bounded so an unresponsive terminal cannot hold MCP startup indefinitely.

## Expected behavior

A failed or timed-out probe returns failure for that attempt but does not poison future attempts. A later user retry performs a fresh terminal/session check.

## Verification cases

1. Shared session creation throws during cold start: no negative cache is written.
2. The terminal becomes ready and the method is called again: pnpm is checked again.
3. pnpm is installed: the unique marker is observed and the positive result is cached.
4. pnpm is absent: the result is false and remains uncached.
5. The caller cancels the coroutine: cancellation propagates and is not converted into a normal missing-pnpm result.

[DONE]
