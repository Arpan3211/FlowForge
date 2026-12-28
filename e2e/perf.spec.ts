import { expect, test, type Page } from "@playwright/test";

/** Opt in with `PERF=1 npm run e2e -- perf`. Prints timings; see docs/performance.md. */
test.skip(!process.env.PERF, "performance check");

function workflowFile(count: number) {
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
      config: { durationMs: 1 },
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
