import { expect, test, type Page } from "@playwright/test";

// Wide enough for the palette, the settings panel and three nodes side by side.
test.use({ viewport: { width: 1600, height: 900 } });

const nodes = (page: Page) => page.locator(".react-flow__node");
const edges = (page: Page) => page.locator(".react-flow__edge");
const node = (page: Page, name: string) => nodes(page).filter({ hasText: name }).first();

/** Reload only after the write, or the edits are still pending. */
const expectSaved = (page: Page) =>
  expect(page.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

async function connect(page: Page, from: string, to: string, port?: string) {
  const source = node(page, from).locator(
    port ? `.source[data-handleid="${port}"]` : ".source",
  );
  await source.dragTo(node(page, to).locator(".target"));
}

test("builds, edits and saves a workflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => entry.type() === "error" && errors.push(entry.text()));

  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Flow");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Flow" }).click();

  const palette = page.getByRole("navigation", { name: "Node palette" });
  const canvas = page.locator(".react-flow__pane");
  const drop = (label: string, x: number, y: number) =>
    palette.getByRole("button", { name: label }).dragTo(canvas, { targetPosition: { x, y } });

  await drop("Manual Trigger", 120, 200);
  await drop("Condition", 420, 200);
  await drop("Delay", 720, 120);
  await expect(nodes(page)).toHaveCount(3);

  await connect(page, "Manual Trigger", "Condition");
  await connect(page, "Condition", "Delay", "true");
  await expect(edges(page)).toHaveCount(2);

  // A loop and a repeat are both refused, with a reason.
  await connect(page, "Delay", "Condition");
  await expect(page.getByText("That connection would create a loop.")).toBeVisible();
  await connect(page, "Condition", "Delay", "true");
  await expect(page.getByText("These are already connected.")).toBeVisible();
  await expect(edges(page)).toHaveCount(2);

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect(nodes(page)).toHaveCount(6);
  await expect(edges(page)).toHaveCount(4);
  await page.keyboard.press("Control+z");
  await expect(nodes(page)).toHaveCount(3);
  await page.keyboard.press("Control+Shift+z");
  await expect(nodes(page)).toHaveCount(6);
  await page.getByRole("button", { name: "Undo" }).click();

  // Dragging a node is a single undo step.
  const delay = node(page, "Delay");
  const before = (await delay.boundingBox())!;
  await page.mouse.move(before.x + 100, before.y + 30);
  await page.mouse.down();
  await page.mouse.move(before.x + 100, before.y + 200, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await delay.boundingBox())!.y).toBeGreaterThan(before.y + 100);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await delay.boundingBox())!.y).toBeCloseTo(before.y, 0);

  await page.getByRole("button", { name: "Auto-layout" }).click();

  // Keyboard only: select with Enter, nudge, delete, restore.
  await canvas.click({ position: { x: 20, y: 20 } });
  await node(page, "Delay").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Delete");
  await expect(nodes(page)).toHaveCount(2);
  await expect(edges(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(nodes(page)).toHaveCount(3);

  await palette.getByRole("button", { name: "Email" }).press("Enter");
  await expect(nodes(page)).toHaveCount(4);

  // Area select, Ctrl+click, duplicate and cut.
  const selected = page.locator(".react-flow__node.selected");
  await page.keyboard.press("Escape");
  await page.locator(".react-flow__controls-fitview").click();
  const area = (await canvas.boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.move(area.x + 4, area.y + 4);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width - 4, area.y + area.height - 4, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(selected).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expectSaved(page);
  await page.reload();
  await node(page, "Manual Trigger").click();
  await node(page, "Condition").click({ modifiers: ["Control"] });
  await expect(selected).toHaveCount(2);
  await page.keyboard.press("Control+d");
  await expect(nodes(page)).toHaveCount(6);
  await page.keyboard.press("Control+x");
  await expect(nodes(page)).toHaveCount(4);

  await expectSaved(page);
  await page.reload();
  await expect(nodes(page)).toHaveCount(4);
  await expect(edges(page)).toHaveCount(2);

  expect(errors).toEqual([]);
});

test("does not overwrite changes made in another tab", async ({ context, page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Shared");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Shared" }).click();
  await expect(page.getByRole("navigation", { name: "Node palette" })).toBeVisible();

  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Delay" }).click();
  await expect(other.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

  await page.getByRole("button", { name: "Email" }).click();
  await expect(page.getByText("Changed somewhere else")).toBeVisible();
});
