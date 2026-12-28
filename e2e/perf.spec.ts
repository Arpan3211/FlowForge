import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Opt in with `PERF=1 npm run e2e -- perf`. Prints timings; see docs/performance.md. */
test.skip(!process.env.PERF, "performance check");
// Tracing snapshots the whole page after every action, which swamps the timings.
test.use({ trace: "off" });

function workflowFile(count: number, durationMs = 1) {
  const columns = 25;
  const nodes: Record<string, object> = {};
  const edges: Record<string, object> = {};
  for (let i = 0; i < count; i++) {
    const id = `n${i}`;
    nodes[id] = {
      id,
      type: "delay",
      key: id,
      name: `Delay ${i}`,
      position: { x: (i % columns) * 280, y: Math.floor(i / columns) * 120 },
      config: { durationMs },
      policy: { timeoutMs: 1000, maxAttempts: 1, backoffMs: 0 },
    };
    if (i % columns) {
      edges[`e${i}`] = { id: `e${i}`, source: `n${i - 1}`, sourcePort: "out", target: id };
    }
  }
  const graph = { nodes, edges };
  return JSON.stringify({ format: "flowforge.workflow", schemaVersion: 1, name: "Big", graph });
}

/** Frame times while the pointer drags from the given point. */
async function dragFrames(page: Page, x: number, y: number) {
  await page.evaluate(() => {
    const frames: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      (window as unknown as { raf: number }).raf = requestAnimationFrame(tick);
    };
    Object.assign(window, { frames, raf: requestAnimationFrame(tick) });
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 60; step++) await page.mouse.move(x + step * 2, y + step);
  await page.mouse.up();
  return page.evaluate(() => {
    const { frames, raf } = window as unknown as { frames: number[]; raf: number };
    cancelAnimationFrame(raf);
    const sorted = [...frames].sort((a, b) => a - b);
    const at = (q: number) => Math.round(sorted[Math.floor(q * (sorted.length - 1))] ?? 0);
    return { median: at(0.5), p95: at(0.95), worst: at(1) };
  });
}

const timed = async (action: () => Promise<unknown>) => {
  const start = Date.now();
  await action();
  return Date.now() - start;
};

test("500 nodes", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Workflow file to import").setInputFiles({
    name: "big.json",
    mimeType: "application/json",
    buffer: Buffer.from(workflowFile(500)),
  });
  const nodes = page.locator(".react-flow__node");
  const results: Record<string, unknown> = {};

  results.openMs = await timed(async () => {
    await page.getByRole("link", { name: "Big" }).click();
    await expect(nodes.first()).toBeVisible();
  });
  await page.waitForTimeout(1000);
  results.renderedFitted = await nodes.count();

  const box = (await nodes.nth(30).boundingBox())!;
  results.dragOverview = await dragFrames(page, box.x + box.width / 2, box.y + box.height / 2);
  results.undoMs = await timed(async () => {
    await page.keyboard.press("Control+z");
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
  });
  results.selectAllMs = await timed(async () => {
    await page.keyboard.press("Control+a");
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(await nodes.count());
  });
  await page.keyboard.press("Escape");

  // Zoom in to a normal working scale.
  const pane = (await page.locator(".react-flow__pane").boundingBox())!;
  await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height / 2);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -200);
  await page.waitForTimeout(500);
  results.renderedZoomed = await nodes.count();
  const near = (await nodes.first().boundingBox())!;
  results.dragZoomed = await dragFrames(page, near.x + near.width / 2, near.y + near.height / 2);

  console.log(JSON.stringify(results));
});

/** One chain from a trigger, so every node runs. */
function runnableFile(count: number, durationMs: number) {
  const file = JSON.parse(workflowFile(count, durationMs));
  Object.assign(file.graph.nodes.n0, { type: "manual_trigger", config: {} });
  for (let i = 1; i < count; i++) {
    file.graph.edges[`e${i}`] = { id: `e${i}`, source: `n${i - 1}`, sourcePort: "out", target: `n${i}` };
  }
  return JSON.stringify(file);
}

test("500 nodes, live run and replay", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/");
  await page.getByLabel("Workflow file to import").setInputFiles({
    name: "big.json",
    mimeType: "application/json",
    buffer: Buffer.from(runnableFile(500, 20)),
  });
  await page.getByRole("link", { name: "Big" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  // Long tasks are what make the page feel stuck.
  await page.evaluate(() => {
    const long: number[] = [];
    Object.assign(window, { long });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) long.push(Math.round(entry.duration));
    }).observe({ type: "longtask" });
  });
  const longTasks = () =>
    page.evaluate(() => {
      const { long } = window as unknown as { long: number[] };
      const all = long.splice(0);
      return { count: all.length, worst: Math.max(0, ...all), total: all.reduce((a, b) => a + b, 0) };
    });

  await page.getByRole("button", { name: "Run", exact: true }).click();
  await longTasks();
  // TRACE=file.json saves a trace to open in the DevTools performance panel.
  const trace = process.env.TRACE;
  if (trace) await browser.startTracing(page, { categories: ["devtools.timeline", "toplevel"] });
  const results: Record<string, unknown> = {};
  results.liveRunMs = await timed(async () => {
    await page.getByRole("button", { name: "Start run" }).click();
    await expect(page.getByRole("status", { name: "Run status" })).toContainText("500 succeeded", {
      timeout: 60_000,
    });
  });
  results.liveLongTasks = await longTasks();
  if (trace) writeFileSync(trace, await browser.stopTracing());

  // Jumps across the whole run, and single steps, each timed to the next frame.
  const slider = page.getByRole("slider", { name: "Replay position" });
  await slider.focus();
  for (const [name, keys] of [
    ["jump", ["Home", "End", "PageDown", "PageDown", "PageDown", "PageUp", "Home", "End"]],
    ["step", ["ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight"]],
  ] as const) {
    const times: number[] = [];
    for (const key of keys) {
      times.push(
        await timed(async () => {
          await page.keyboard.press(key); // No locator lookup in the timing.
          await page.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
          );
        }),
      );
    }
    times.sort((a, b) => a - b);
    results[`${name}Ms`] = { median: times[Math.floor(times.length / 2)], worst: times.at(-1) };
  }
  results.replayLongTasks = await longTasks();
  console.log(JSON.stringify(results));
});
