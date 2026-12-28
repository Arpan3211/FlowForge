# Execution semantics

Binding design for the simulator (milestone 6) and replay (milestone 7). None of
it is built yet. Each rule below needs a test when it is.

## Node outcomes

Every node in a run ends in exactly one of: `succeeded`, `failed`, `skipped`,
`cancelled`.

A node starts once all of its incoming edges are resolved.

| Incoming edges | The node |
| --- | --- |
| any from a failed node, or one skipped because of a failure | is skipped (`upstreamFailed`) |
| otherwise, at least one active | runs |
| otherwise (all on branches not taken) | is skipped (`branchNotTaken`) |

A node the trigger cannot reach is skipped (`unreachable`).

## Failure

- An attempt that throws, or exceeds the node's `timeoutMs`, has failed. It is
  retried up to `maxAttempts`, waiting `backoffMs` between attempts.
- A node fails only when its last attempt fails.
- Everything downstream of it is skipped, including a join that also has a
  healthy branch: running it would silently use partial input.
- Independent branches keep running to completion. A failure does not cancel
  them.

## Run status

| Status | When |
| --- | --- |
| `cancelled` | the user cancelled |
| `timedOut` | the run's own time limit passed |
| `failed` | the run finished and at least one node failed |
| `succeeded` | the run finished and no node failed |

Whichever of cancel and run timeout happens first decides.

## Cancel and timeout

Every node that has started but not finished gets `nodeCancelled` with reason
`cancelled` or `runTimedOut`. That includes a node inside a delay, waiting for a
retry, or mid-attempt. Nodes not yet started get `nodeSkipped` (`runStopped`).
Then `runFinished`. No event follows it.

A node's own `timeoutMs` is different: it fails that attempt (`TIMEOUT`), so
retry applies.

## Input of a node

The input is always an object keyed by the `key` of each source node on an
active edge, with keys in sorted order:

```json
{ "http_request_1": { "status": 200 }, "transform_1": { "name": "Ada" } }
```

It has this shape even with one source, so it does not change when a second
branch becomes active, and it never depends on which branch finished first.
A trigger's input is `{}`.

## Replay

- The reducer returns the same object for every node an event does not touch.
- State is checkpointed every N events. Scrubbing to position `i` starts from the
  nearest checkpoint at or before `i`, never from the beginning.
- Stepping forward applies only the new events to the current state.

## Sensitive headers

Run events must store headers through `maskHeaders`
(`src/domain/workflow/headers.ts`), so secrets never reach the run history.
