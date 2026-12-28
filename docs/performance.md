# Performance

Run `npm run build && PERF=1 npm run e2e -- perf`.

## Milestone 2 smoke check (500 nodes, 480 edges)

Headless Google Chrome, 8-core laptop, one run each. Treat as indicative only;
the headless frame clock also hides anything faster than 60 fps.

| Measure | Render only visible | Render all (chosen) |
| --- | --- | --- |
| Open the workflow | 821 ms | 725 ms |
| Drag frame, median / p95 / worst (all in view) | 17 / 17 / 33 ms | 17 / 17 / 33 ms |
| Drag frame, zoomed in | 17 / 17 / 17 ms | 17 / 17 / 17 ms |
| Undo | 126 ms | 133 ms |
| Select all | 335 ms | 267 ms |

`onlyRenderVisibleElements` stays off: it showed no gain here and takes
off-screen nodes out of the keyboard tab order.

Undo and select-all are the slowest actions and the first candidates for
milestone 8.

## Milestone 5, with validation on every edit

One run: open 626 ms, drag 17 ms median, undo 121 ms, select all 240 ms. The
test graph has no expressions, so the cost of checking references in a large
workflow is not measured yet.

## Milestone 7: live runs and replay

500 nodes in one chain, each a 20 ms Delay, three runs. Tracing is now off for
this spec: it snapshots the page after every action and had inflated the
earlier timings (undo and select all are really about 40 ms and 120 ms).

| Measure | Result |
| --- | --- |
| Live run (10 s of simulated waiting) | 16.2 to 16.3 s |
| Long tasks during the run | 3 or 4, worst about 300 ms |
| Replay, one event back or forward | 33 to 35 ms median, 67 ms worst |
| Replay, jump across the run | about 150 ms median, 187 ms worst |

Step and jump times include the key press and two frames (about 33 ms).

In a profiled live run the page was busy for 15.4 s: script 1.6 s, layout
1.4 s, style 0.5 s. The remaining 12 s or so is other browser work, probably
painting in headless Chrome without a GPU; that has not been confirmed. It is
the first thing to look at in milestone 8, along with the longest task.
