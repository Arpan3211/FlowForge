import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

/** Manual Trigger → HTTP Request → Delay, with the Delay taking `waitMs`. */
async function build(page: Page, name: string, waitMs: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name }).click();
  for (const type of ["Manual Trigger", "HTTP Request", "Delay"]) {
    await page.getByRole("button", { name: type, exact: type !== "Delay" }).click();
  }
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(3);
  for (const i of [0, 1]) {
    await nodes.nth(i).locator(".react-flow__handle.source").dragTo(
      nodes.nth(i + 1).locator(".react-flow__handle.target"),
    );
    await expect(page.locator(".react-flow__edge")).toHaveCount(i + 1);
  }
  const panel = page.getByRole("complementary", { name: "Node settings" });
  await nodes.nth(1).click();
  await panel.getByLabel("URL").fill("https://api.example.com/customers");
  await nodes.nth(2).click();
  await panel.getByLabel("Wait (milliseconds)").fill(waitMs);
}

async function run(page: Page, choose?: () => Promise<unknown>) {
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await choose?.();
  await page.getByRole("button", { name: "Start run" }).click();
}

const status = (page: Page) => page.getByRole("status", { name: "Run status" });
const details = (page: Page) => page.getByRole("complementary", { name: "Run details" });
const history = (page: Page) => page.getByRole("navigation", { name: "Run history" });
const card = (page: Page, text: string) =>
  page.locator(".react-flow__node").filter({ hasText: text });

test("build, publish, run and inspect", async ({ page }) => {
  await build(page, "Inspect", "1500");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published version 1")).toBeVisible();

  await run(page, () => page.getByLabel("What to run").selectOption("1"));
  // Live, while the Delay is still waiting.
  await expect(card(page, "Delay")).toContainText("Running");
  await expect(card(page, "HTTP Request")).toContainText("Succeeded");
  await expect(status(page)).toContainText("Version 1 run succeeded");
  await expect(card(page, "Delay")).toContainText("Succeeded");

  await details(page).getByRole("button", { name: /HTTP Request/ }).click();
  await expect(details(page)).toContainText("Attempt 1: succeeded");
  await expect(details(page).locator("pre[aria-label=Input]")).toBeVisible();
  await expect(details(page).locator("pre[aria-label=Output]")).toContainText("200");
  await expect(details(page).locator("pre[aria-label='Request (not sent)']")).toContainText(
    "api.example.com",
  );

  // The timeline, from the keyboard alone.
  const slider = page.getByRole("slider", { name: "Replay position" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(card(page, "HTTP Request")).toContainText("Not started");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Event 0 of \d+: Before the run/);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Event 2 of/);
  await page.keyboard.press("End");
  await expect(card(page, "Delay")).toContainText("Succeeded");

  // History survives a reload, and runs can be deleted.
  await page.reload();
  await page.getByRole("button", { name: "Runs" }).click();
  await history(page).getByRole("button", { name: /Version 1/ }).first().click();
  await expect(card(page, "Delay")).toContainText("Succeeded");
  await history(page).getByRole("button", { name: /Delete run from/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(history(page).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByText("No run selected")).toBeVisible();
});

test("marks a run interrupted by a reload", async ({ page }) => {
  await build(page, "Interrupted", "60000");
  await run(page);
  await expect(card(page, "Delay")).toContainText("Running");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // The history is written about once a second.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole("button", { name: "Runs" }).click();
  await expect(history(page)).toContainText("was interrupted");
  await history(page).getByRole("button", { name: /Draft/ }).first().click();
  await expect(card(page, "Delay")).toContainText("Interrupted");
  await expect(card(page, "HTTP Request")).toContainText("Succeeded");
});

test("retries on the same snapshot, but not with masked values after a reload", async ({
  page,
}) => {
  await build(page, "Retrying", "5");
  await page.locator(".react-flow__node").nth(1).click();
  const panel = page.getByRole("complementary", { name: "Node settings" });
  await panel.getByRole("button", { name: "Add header" }).click();
  await panel.getByLabel("Header 1 name").fill("Authorization");
  await panel.getByLabel("Header 1 value", { exact: true }).fill("Bearer abc123secret");

  const failHttp = async () => {
    await page.getByText("Force failures").click();
    await page.getByRole("combobox", { name: "HTTP Request" }).selectOption("always");
  };
  await run(page, failHttp);
  await expect(status(page)).toContainText("Draft run failed");
  await expect(details(page)).not.toContainText("abc123secret");

  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await retry.click();
  await expect(status(page)).toContainText("Draft run succeeded");
  await expect(history(page)).toContainText("Draft (retry)");

  await page.reload();
  await page.getByRole("button", { name: "Runs" }).click();
  await history(page).getByRole("button", { name: /^Draft(?! \(retry)/ }).click();
  await expect(page.getByText("Retry is not possible")).toBeVisible();
  await expect(retry).toBeDisabled();
});

test("marks an abandoned run as soon as the app opens", async ({ page }) => {
  await build(page, "Abandoned", "60000");
  await run(page);
  await expect(card(page, "Delay")).toContainText("Running");
  await page.waitForTimeout(1500);
  // Opening the workflow list alone must settle the record.
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            indexedDB.open("flowforge").onsuccess = (event) => {
              const db = (event.target as IDBOpenDBRequest).result;
              const all = db.transaction("runs").objectStore("runs").getAll();
              all.onsuccess = () => resolve((all.result as { status: string }[])[0]!.status);
            };
          }),
      ),
    )
    .toBe("interrupted");
});
