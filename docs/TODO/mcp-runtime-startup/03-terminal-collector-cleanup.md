# 03 — Clean up cancelled terminal command collectors

## Existing behavior

Terminal.executeCommand() launches a command-event collector and cancels it only after deferred.await() returns normally. If the caller is cancelled or a bounded timeout expires, the collector job is left running.

## Change

Place collector startup, command dispatch, and result waiting inside try/finally. Always cancel the collector job in finally.

## Expected behavior

A timed-out pnpm probe does not leave a collector subscribed to the shared command event flow.

## Verification cases

1. Normal command completion returns the accumulated output and cancels the collector.
2. Cancellation while waiting for command completion still cancels the collector.
3. An exception while dispatching the command still cancels the collector.

[DONE]
