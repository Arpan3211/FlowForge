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
