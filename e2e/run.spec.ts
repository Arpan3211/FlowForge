import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

async function build(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Manual Trigger", exact: true }).click();
  await page.getByRole("button", { name: "Delay" }).click();
  const nodes = page.locator(".react-flow__node");
  await nodes.first().locator(".react-flow__handle.source").dragTo(
    nodes.last().locator(".react-flow__handle.target"),
  );
  await nodes.last().click();
  return page.getByRole("complementary", { name: "Node settings" });
}

async function run(page: Page, choose?: () => Promise<unknown>) {
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await choose?.();
  await page.getByRole("button", { name: "Start run" }).click();
}

/** Starting a run shows it; the settings are in the editor. */
const edit = (page: Page) => page.getByRole("button", { name: "Back to editing" }).click();

test("runs the draft and a published version, and cancels", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://localhost:3100")) external.push(request.url());
  });
  const panel = await build(page, "Running");
  const status = page.getByRole("status", { name: "Run status" });
  await panel.getByLabel("Wait (milliseconds)").fill("10");

  await run(page);
  await expect(status).toContainText("Draft run succeeded: 2 succeeded");

  await edit(page);
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published version 1")).toBeVisible();

  // The draft now waits; version 1 still does not.
  await page.locator(".react-flow__node").last().click();
  await panel.getByLabel("Wait (milliseconds)").fill("20000");
  await run(page);
  await expect(status).toContainText("Draft run in progress");
  await page.getByRole("button", { name: "Cancel run" }).click();
  await expect(status).toContainText("Draft run was cancelled: 1 succeeded, 1 cancelled");

  await run(page, () => page.getByLabel("What to run").selectOption("1"));
  await expect(status).toContainText("Version 1 run succeeded");

  await run(page, async () => {
    await page.getByLabel("What to run").selectOption("1");
    await page.getByText("Force failures").click();
    await page.getByRole("combobox", { name: "Delay" }).selectOption("always");
  });
  await expect(status).toContainText("Version 1 run failed: 1 succeeded, 1 failed (Delay)");

  // Forced failures are options of one run, not part of the workflow.
  await run(page, () => page.getByLabel("What to run").selectOption("1"));
  await expect(status).toContainText("Version 1 run succeeded");
  expect(external).toEqual([]);
});
