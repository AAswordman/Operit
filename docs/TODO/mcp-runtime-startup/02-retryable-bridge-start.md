# 02 — Keep bridge startup retryable

## Existing behavior

MCPBridge.startBridge() kills the listener on the target port before checking a four-second start-command throttle. If a prior attempt was recent, the method skips sending the replacement start command after killing the listener. The existing in-flight deferred already coalesces concurrent calls, so the sequential throttle is not needed for duplicate-call protection.

## Change

- Remove the sequential start-command throttle and its timestamp state.
- Keep the existing in-flight deferred so concurrent callers share one startup attempt.
- Keep listener cleanup for a genuinely unresponsive bridge; the caller checks bridge status before invoking this method.

## Expected behavior

A subsequent attempt after a failed startup sends a new start command instead of being suppressed by the previous attempt's timestamp.

## Verification cases

1. Two concurrent calls share one in-flight startup.
2. A failed startup followed by an immediate retry sends a new start command.
3. A healthy bridge is detected by MCPStarter.initBridge() before startBridge() is called, so the normal startup path does not restart it.

[DONE]
