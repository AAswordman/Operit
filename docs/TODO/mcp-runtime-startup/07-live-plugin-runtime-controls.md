# 07 — Live MCP plugin runtime controls

## Problem

The MCP management switch only changed the persisted `disabled` flag. It did not start or stop the running service, so a user could enable a plugin in the UI while the runtime remained stopped.

## Change

- Enabling a plugin persists the enabled state and immediately calls the single-plugin startup path.
- Successful local and remote starts register the plugin tools with the AI runtime and update the persisted running timestamp.
- Disabling a plugin stops a local bridge service through `unregister`, which terminates the registered child process; remote plugins close their Kotlin MCP session.
- Both stop paths remove the plugin's registered tools and runtime descriptor so disabled tools no longer remain in the system prompt.
- The UI shows an in-progress indicator, prevents duplicate toggles while an operation is running, and surfaces startup/stop errors.
- A local service that is already absent from the bridge is treated as stopped. If the bridge cannot be reached, the app still detaches the runtime tools but reports that process termination could not be confirmed.

## Verification cases

1. Enabling a local plugin starts its bridge service and registers its tools.
2. Enabling a remote plugin connects its SDK session and registers its tools without starting the local bridge.
3. Disabling a local plugin unregisters the bridge service and removes its tools from the AI runtime.
4. Disabling a remote plugin closes its SDK session and removes its tools from the AI runtime.
5. Disabling an already-unregistered local plugin succeeds.
6. If the bridge is unreachable, tool/runtime detachment still occurs and the UI reports that process termination was not confirmed.

## Remaining limitation

This change adds a manual retry path through the management switch. It does not move the Node bridge into a separate foreground-service process; Android process-group lifetime and automatic recovery after OS process reclamation remain separate work tracked by issue #1436.

[DONE]
