import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

test("maps data by autocomplete, keyboard and drag", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => entry.type() === "error" && errors.push(entry.text()));

  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Mapping");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Mapping" }).click();

  await page.getByRole("button", { name: "Webhook" }).click();
  await page.getByRole("button", { name: "Email" }).click();
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(2);
  const panel = page.getByRole("complementary", { name: "Node settings" });
  const to = panel.getByRole("textbox", { name: "To" });

  // Not connected yet, so the webhook does not run first.
  await to.fill("{{ nodes.webhook_1.email }}");
  await expect(panel.getByText('does not run before this node')).toBeVisible();
  await to.fill("");

  await nodes.first().locator(".react-flow__handle.source").dragTo(
    nodes.last().locator(".react-flow__handle.target"),
  );
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await nodes.last().click();

  // Autocomplete.
  await to.click();
  await page.keyboard.type("{{ nodes.we");
  await page.getByRole("option", { name: /webhook_1/ }).click();
  await expect(to).toContainText("nodes.webhook_1");

  // Tab leaves the editor.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(to).not.toBeFocused();

  // Keyboard insertion.
  const subject = panel.getByRole("textbox", { name: "Subject" });
  await subject.fill("");
  await panel.getByRole("button", { name: "Insert nodes.webhook_1.email", exact: true }).press("Enter");
  await expect(subject).toContainText("{{ nodes.webhook_1.email }}");
  await expect(subject).toBeFocused();

  // Drag and drop.
  const body = panel.getByRole("textbox", { name: "Message" });
  await body.fill("");
  await panel
    .getByRole("button", { name: "Insert nodes.webhook_1.email", exact: true })
    .dragTo(body);
  await expect(body).toHaveText("{{ nodes.webhook_1.email }}");
  await expect(panel.getByText("Preview (sample data):").first()).toBeVisible();

  // Copying a sensitive header says that it was left out.
  await page.getByRole("button", { name: "HTTP Request" }).click();
  await panel.getByRole("button", { name: "Add header" }).click();
  await panel.getByLabel("Header 1 name").fill("Authorization");
  await panel.getByLabel("Header 1 value", { exact: true }).fill("Bearer topsecret");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await nodes.last().click();
  await page.keyboard.press("Control+c");
  await expect(page.getByText("Copied without 1 sensitive header")).toBeVisible();

  await panel.getByRole("button", { name: "Hide node settings" }).click();
  await expect(panel.getByLabel("Node name")).toHaveCount(0);
  await page.reload();
  await expect(panel.getByRole("button", { name: "Show node settings" })).toBeVisible();

  expect(errors).toEqual([]);
});
