# Performance

All figures: 500 nodes, production build, one 8-core laptop with Intel Xe
graphics, Google Chrome 139. Treat them as indicative.

```bash
npm run build
PERF=1 npm run e2e -- perf --workers=1             # headless
PERF=1 npm run e2e -- perf --workers=1 --headed    # real GPU
TRACE=run.json PERF=1 npm run e2e -- perf -g live  # save a trace for DevTools
```

Keep a headed window visible. A covered window stops drawing, which makes runs
look much faster than they are and can stall the test.

## Current

Ranges over three runs.

| Measure | Headless | Headed |
| --- | --- | --- |
| Open the workflow | 532 to 582 ms | 520 to 610 ms |
| Drag frame, median | 17 ms | 17 ms |
| Undo | 40 to 85 ms | 24 to 62 ms |
| Select all | 118 to 195 ms | 137 to 169 ms |
| Live run (10 s of simulated waiting) | 12.6 to 13.5 s | 13.2 s |
| Longest task during the live run | 202 to 260 ms | 197 to 204 ms |
| Replay, one step (median) | 34 to 58 ms | 44 to 46 ms |
| Replay, jump (median) | 100 to 128 ms | 111 to 121 ms |

## Milestone 8: the live run

Method: a DevTools trace of a headed, focused window, 500 nodes in one chain of
20 ms delays, at 1600 × 900. Self time on the main thread. Each row was
measured the same way.

| Build | Run | Compositing (Layerize) | Layout | GPU thread busy | Task that starts the run |
| --- | --- | --- | --- | --- | --- |
| Before | 24.4 to 25.0 s | 6.9 s | 4.7 s | 20 s | 308 to 314 ms |
| Node list virtualized only | 17.1 to 17.6 s | 7.1 s | 1.5 s | 20 s | not measured |
| Redraw every 100 ms only | 11.3 s | 0.1 s | 0.2 s | 0.5 s | 296 to 301 ms |
| Both (shipped) | 11.1 to 11.2 s | 0.1 to 0.2 s | under 0.1 s | 0.5 s | 214 to 239 ms |

Where the time went: not the simulator or React (about 2 s of script), but the
browser redrawing a large page on every frame while the run changed it.

- **The redraw rate was the main cause.** Events now reach the screen at most
  every 100 ms instead of once a frame.
- **The 500-row node list** added layout work and part of the freeze at the
  start. It now renders only the rows in view.

Still there: starting a run has two tasks of about 200 ms each, the click itself
(validating, snapshotting and masking the graph) and then mounting 500 nodes in
the run view. They happen once per run.

## Corrections to earlier figures

- Figures published at milestones 2 and 5 (undo about 130 ms, select all about
  270 ms) were measured with Playwright tracing on, which snapshots the page
  after every action. Without it they are the figures above.
- The milestone 7 figures (16 s live run, replay jump 150 ms) were headless and
  predate the two fixes. The guess that the unexplained time was painting
  without a GPU was wrong: it was slower still with one.

## Kept from milestone 2

`onlyRenderVisibleElements` stays off: it showed no gain and takes off-screen
nodes out of the keyboard tab order.
