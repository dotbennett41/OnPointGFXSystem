# @extra-point/messaging

One protocol between the control app and the output page. The same messages run over
BroadcastChannel (same browser) and over a WebSocket to the bridge (output in OBS).

## Messages

Every message is JSON in an envelope: `{ v: 1, id, role, sentAt, msg }`. `role` is `control`, `output` or `bridge`.

| `msg.type`      | From            | Meaning                                                     |
| --------------- | --------------- | ----------------------------------------------------------- |
| `take`          | control         | Put `graphic` (`id`, `template`, bound `data`) on a `layer` |
| `update`        | control         | Change the data of what is on a layer, in place             |
| `clear`         | control         | Exit a layer                                                |
| `panic`         | control         | Cut every layer at once, no transition                      |
| `state-request` | output, control | "What is on air?" Sent on load and on every reconnect       |
| `state-reply`   | control, bridge | What is on air: `seq` and the three layers                  |
| `log`           | output          | A problem, shown in the control app. Never drawn on screen  |

Layers are `bug`, `lower` and `full`. A full-screen take clears the lower layer. A lower take leaves the full layer up.

## Ordering and timing

- **`seq`** orders changes and only goes up. It starts from the clock, so a control app that reloads carries on above anything already seen. An output ignores a change older than one it already played on that layer, so a delayed message can never undo a newer one.
- **`at`** is when a change should start, on the control app's clock. Receivers wait `at - sentAt`, never comparing it to their own clock, so two PCs with different clocks still agree. Pass `delayMs` to `take`, `update` or `clear` to use it.

## Recovery

When an output loads or reconnects it asks for the state, asks again every 2 seconds until someone answers, and redraws what it is told with no animation. It touches only what differs, so a second reply changes nothing. Both the control app and the bridge answer. The bridge remembers the program, so a reload works even with the control app closed.

## Using it

```ts
// Control app
const control = createControlLink({ transport: new WebSocketTransport(url) });
control.take('full', { id: 'final-1', template: 'final-score', data: {/* bound values */} });
control.onLog((level, message) => showInLogPanel(level, message));

// Output page
createOutputLink({
  transport: new WebSocketTransport(url),
  handlers: { take, update, clear, panic },
});
```

Swap `WebSocketTransport` for `BroadcastTransport` when both pages are in one browser. Nothing else changes.

## Notes

- Ids use `crypto.getRandomValues`, not `randomUUID`, because `randomUUID` is missing on a page served over plain http from another PC.
- A message that cannot be sent (the socket is down) is dropped, not queued. The output asks for the state when it reconnects, so a queue would only replay old takes.
- `createMemoryHub()` is an in-memory relay for tests.
