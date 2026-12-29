import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

test("fixes errors, publishes, and keeps the version unchanged", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => entry.type() === "error" && errors.push(entry.text()));
  const toast = (text: string) => expect(page.getByText(text)).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Publishing");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Publishing" }).click();
  await page.getByRole("button", { name: "Email" }).click();

  const panel = page.getByRole("complementary", { name: "Node settings" });
  const issues = page.getByRole("region", { name: "Issues" });
  const publish = page.getByRole("button", { name: "Publish" });
  const nodes = page.locator(".react-flow__node");

  // No trigger, no recipient, no subject.
  await publish.click();
  await toast("Fix 3 errors before publishing.");
  await expect(nodes.first()).toContainText("2 errors");

  // Picking an issue selects the node and focuses the field.
  await page.locator(".react-flow__pane").click();
  await issues.getByRole("button", { name: /\(subject\)/ }).click();
  await expect(panel.getByRole("textbox", { name: "Subject" })).toBeFocused();
  await page.keyboard.type("Welcome");
  await issues.getByRole("button", { name: /\(to\)/ }).click();
  await page.keyboard.type("ada@example.com");

  await page.getByRole("button", { name: "Manual Trigger", exact: true }).click();
  await nodes.last().locator(".react-flow__handle.source").dragTo(
    nodes.first().locator(".react-flow__handle.target"),
  );
  await expect(issues).toContainText("No issues");

  // Published straight after typing, before the autosave delay has passed.
  await nodes.first().click();
  await panel.getByLabel("Node name").fill("Welcome email");
  await publish.click();
  await toast("Published version 1");

  await panel.getByLabel("Node name").fill("Changed later");
  await expect(page.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("link", { name: "View version 1" }).click();
  await expect(page.getByRole("heading", { name: "Publishing, version 1" })).toBeVisible();
  await expect(nodes.filter({ hasText: "Welcome email" })).toHaveCount(1);
  await expect(nodes.filter({ hasText: "Changed later" })).toHaveCount(0);
  await nodes.filter({ hasText: "Welcome email" }).click();
  const settings = page.getByRole("complementary", { name: "Node settings (read-only)" });
  await expect(settings).toContainText("ada@example.com");
  await expect(settings.locator("input, textarea, [contenteditable=true]")).toHaveCount(0);
  await page.reload();
  await expect(nodes.filter({ hasText: "Welcome email" })).toHaveCount(1);

  // Restoring asks first, because the draft has changes no version holds.
  await page.getByRole("link", { name: "Back to the draft" }).click();
  await expect(nodes.filter({ hasText: "Changed later" })).toHaveCount(1);
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await page.getByRole("button", { name: "Keep draft" }).click();
  await expect(nodes.filter({ hasText: "Changed later" })).toHaveCount(1);
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await page.getByRole("button", { name: "Replace draft" }).click();
  await expect(nodes.filter({ hasText: "Welcome email" })).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(nodes.filter({ hasText: "Changed later" })).toHaveCount(1);

  expect(errors).toEqual([]);
});

test("refuses to publish over a change made in another tab", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Two tabs");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Two tabs" }).click();
  await page.getByRole("button", { name: "Manual Trigger", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Delay" }).click();
  await expect(other.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

  await page.bringToFront();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Not published: the workflow was changed somewhere else")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Changed somewhere else" })).toBeVisible();
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByText("Nothing has been published yet.")).toBeVisible();
});
