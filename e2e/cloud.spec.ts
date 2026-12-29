import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  addNode,
  createAndOpen,
  freshEmail,
  nodes,
  PASSWORD,
  saveStatus,
  signUp,
} from "./accounts";

test.use({ viewport: { width: 1600, height: 900 } });

test("keeps edits made offline, and sends them on reconnecting", async ({ page, context }) => {
  await signUp(page, freshEmail("offline"));
  await page.goto("/");
  await createAndOpen(page, "Offline");
  await expect(page.locator("main > header")).toContainText("Account workflow");
  await addNode(page, "Manual Trigger");
  await expect(saveStatus(page)).toHaveText("Saved in your account");

  await context.setOffline(true);
  await addNode(page);
  await expect(saveStatus(page)).toContainText("Offline: kept in this browser");

  await context.setOffline(false);
  await expect(saveStatus(page)).toHaveText("Saved in your account");
  await page.reload();
  await expect(nodes(page)).toHaveCount(2);
});

test("sends edits left by a tab that was closed offline", async ({ page, context }) => {
  await signUp(page, freshEmail("closed"));
  await page.goto("/");
  await createAndOpen(page, "Closed offline");
  const url = page.url();

  await context.setOffline(true);
  await addNode(page);
  await expect(saveStatus(page)).toContainText("Offline");
  await page.close();
  await context.setOffline(false);

  const next = await context.newPage();
  await next.goto(url);
  await expect(nodes(next)).toHaveCount(1);
  await expect(saveStatus(next)).toHaveText("Saved in your account");
});

test("never overwrites another tab, and keeps the loser as a copy", async ({ page, context }) => {
  await signUp(page, freshEmail("tabs"));
  await page.goto("/");
  await createAndOpen(page, "Shared");
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByRole("heading", { name: "Shared" })).toBeVisible();

  await addNode(page, "Manual Trigger");
  await expect(saveStatus(page)).toHaveText("Saved in your account");
  await addNode(second);
  await addNode(second);
  await expect(saveStatus(second)).toHaveText("Changed somewhere else");

  await second.getByRole("button", { name: "Keep mine as a copy" }).click();
  await expect(second.getByRole("heading", { name: "Shared (copy)" })).toBeVisible();
  await expect(nodes(second)).toHaveCount(2);
  await page.reload();
  await expect(nodes(page)).toHaveCount(1);
});

test("never sends one account's edit under another", async ({ page }) => {
  const ada = freshEmail("ada");
  const bob = freshEmail("bob");
  await signUp(page, ada);
  await page.goto("/");
  await createAndOpen(page, "Ada only");

  // Bob signs in elsewhere in this browser; this tab has not noticed.
  await signUp(page, bob);
  await addNode(page);

  await expect(page).toHaveURL("/");
  await expect(page.getByText(`Signed in as ${bob}`)).toBeVisible();
  await expect(page.getByText("No workflows yet")).toBeVisible();
  await expect(page.getByText("Ada only")).toHaveCount(0);
  const mine = await page.request.get("/api/workflows");
  expect((await mine.json()).items).toEqual([]);

  // Ada's edit waited, and is sent when she is back.
  await page.request.post("/api/auth/sign-in/email", {
    headers: { origin: "http://localhost:3100" },
    data: { email: ada, password: PASSWORD },
  });
  await page.reload();
  await page.getByRole("link", { name: "Ada only" }).click();
  await expect(nodes(page)).toHaveCount(1);
});

test("warns about unsent work at sign-out, and shows it to nobody else", async ({
  page,
  context,
}) => {
  const ada = freshEmail("ada");
  await signUp(page, ada);
  await page.goto("/");
  await createAndOpen(page, "Unsent");
  const otherTab = await context.newPage();
  await otherTab.goto("/");
  await expect(otherTab.getByRole("link", { name: "Unsent" })).toBeVisible();

  await page.route("**/draft", (route) => route.abort());
  await addNode(page);
  await expect(saveStatus(page)).toContainText("Offline");
  await page.getByRole("link", { name: "All workflows" }).click();
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();

  const warning = page.getByRole("alertdialog");
  await expect(warning).toContainText("1 change has not reached your account");
  await warning.getByRole("button", { name: "Keep them and sign out" }).click();
  await expect(page.getByText("Guest mode.")).toBeVisible();
  await expect(page.getByText("Unsent", { exact: true })).toHaveCount(0);

  // The other tab left the account too.
  await expect(otherTab.getByText("Guest mode.")).toBeVisible();
  await expect(otherTab.getByText("Unsent")).toHaveCount(0);

  await signUp(page, freshEmail("eve"));
  await page.goto("/");
  await expect(page.getByText("No workflows yet")).toBeVisible();
  await expect(page.getByRole("region", { name: "Unsent changes" })).toHaveCount(0);
});

test("asks to sign in again without losing the screen", async ({ page, context }) => {
  const email = freshEmail("expired");
  await signUp(page, email);
  await page.goto("/");
  await createAndOpen(page, "Expiring");
  await addNode(page, "Manual Trigger");
  await expect(saveStatus(page)).toHaveText("Saved in your account");

  await context.clearCookies();
  await addNode(page);
  const dialog = page.getByRole("dialog", { name: "Sign in again" });
  await expect(dialog).toBeVisible();
  await expect(nodes(page)).toHaveCount(2);
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual(
    [],
  );

  await dialog.getByLabel("Password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(saveStatus(page)).toHaveText("Saved in your account");
  await page.reload();
  await expect(nodes(page)).toHaveCount(2);
});

test("imports local workflows once, keeps them, and reports failures", async ({ page }) => {
  await page.goto("/");
  for (const name of ["First local", "Second local"]) {
    await page.getByRole("button", { name: "New workflow" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name })).toBeVisible();
  }
  await signUp(page, freshEmail("import"));
  await page.reload();
  await expect(page.getByText("No workflows yet")).toBeVisible();

  // The second is refused the first time, as when storage is full.
  await page.route("**/api/workflows/import", async (route) => {
    if (route.request().postDataJSON().name !== "Second local") return route.continue();
    await route.fulfill({ status: 507, json: { code: "quota", message: "Your storage is full." } });
  });
  const importButton = page.getByRole("button", { name: "Import from this browser" });
  const dialog = page.getByRole("dialog", { name: "Import into your account" });
  await importButton.click();
  await expect(dialog).toContainText("versions and run history are not imported");
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("1 of 2 could not be imported.");
  await expect(dialog).toContainText("Second local: Your storage is full.");
  await dialog.getByRole("button", { name: "Close" }).first().click();

  await page.unroute("**/api/workflows/import");
  await importButton.click();
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toContainText("First local: Already in your account");
  await expect(dialog).toContainText("Second local: Imported");
  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByRole("list").getByRole("link")).toHaveCount(2);

  // The copies in this browser are still there for a guest.
  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByText("Guest mode.")).toBeVisible();
  await expect(page.getByRole("link", { name: "First local" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Second local" })).toBeVisible();
});

test("publishes, runs and keeps history in an account", async ({ page }) => {
  await signUp(page, freshEmail("demo"));
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(nodes(page)).toHaveCount(8);
  await expect(page.locator("main > header")).toContainText("Account workflow");

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published version 1")).toBeVisible();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Start run" }).click();
  await expect(page.getByRole("status", { name: "Run status" })).toContainText("succeeded", {
    timeout: 15_000,
  });
  const history = page.getByRole("navigation", { name: "Run history" });
  await expect(history.getByRole("listitem")).toHaveCount(4);
  await expect(history).toContainText("in your account");

  await page.reload();
  await page.getByRole("button", { name: "Runs" }).click();
  await expect(history.getByRole("listitem")).toHaveCount(4);
  await history.getByRole("button", { name: /No email address/ }).click();
  await expect(nodes(page).filter({ hasText: "Alert support" })).toContainText("Succeeded");
});
