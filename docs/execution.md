# Execution semantics

Binding design for the simulator and for replay, history and retry
(`src/domain/simulator/`). All of it is built and tested.

## Events

A run is only its event log: `runStarted` (source and graph snapshot),
`nodeStarted`, `attemptStarted`, `attemptFailed`, `nodeSucceeded`, `nodeFailed`,
`nodeReused`, `nodeSkipped`, `nodeCancelled`, `runFinished`. Each has a sequence number and a
time from the injected clock.

## Source

A run uses either the draft as on screen or one published version, and records
which. The snapshot in `runStarted` has secrets masked and no sample output.
Both must pass validation first.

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
- An HTTP node whose mock status is 400 or more fails, so failure handling can be
  tried without forcing it.
- Forced failures (first attempt, every attempt, or a timeout) are options of one
  run. They are never saved with a workflow.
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

Finishing exactly on a limit does not exceed it.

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

Live view, history and replay all read one run log (`run-log.ts`).

- Each event is reduced once, when it arrives. A node an event does not touch
  keeps the same state object, however a position was reached.
- State is checkpointed every 100 events. Moving to position `i` starts from the
  nearest checkpoint at or before `i`, or from the last position if closer.

## History

- Runs are stored in IndexedDB: 20 per workflow and about 5 MB. The oldest are
  removed first; a running one never is. A run larger than the limit is not kept.
- A run is written when it starts, about once a second, and when it ends.
- The tab making a run holds a Web Lock. A stored `running` run whose lock is
  free is marked `interrupted`; unfinished nodes show as interrupted.

## Retry

Offered for a run that ended without succeeding.

- It uses the same graph snapshot. Nodes that succeeded keep their output
  (`nodeReused`) and do not run again; the rest run with the same input.
- While the tab is open, the real values are kept in memory. They are never
  stored. After a reload only the masked log is left, so a retry that would need
  a masked value is refused and says why. The mask is never used as data.
- Forced failures are not repeated.

## Sensitive headers

The engine masks before an event is emitted, so secrets never reach a log.

- Any field whose name looks secret (token, password, secret, apiKey,
  authorization, cookie and similar) is masked at any depth, in objects, header
  rows and JSON text.
- Masking is applied to the copy that is logged. The running workflow keeps the
  real values.
- Their values are masked wherever else they appear, including inside longer
  text and error messages.
- Before the run, expressions in sensitive headers are traced back through the
  graph, so a value is masked from the node that first produces it.

Limits: values shorter than 4 characters are not searched for. A value that some
other node transforms (upper-cased, say) on a path that does not feed the header
is not recognised. A secret under an ordinary name that never reaches a sensitive
header is not masked. Masking is best-effort, and the UI says so.
