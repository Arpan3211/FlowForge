import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("configures a node, and keeps secrets out of the export", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => entry.type() === "error" && errors.push(entry.text()));
  const saved = () =>
    expect(page.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Secrets");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Secrets" }).click();
  await page.getByRole("button", { name: "HTTP Request" }).click();

  const panel = page.getByRole("complementary", { name: "Node settings" });
  await panel.getByLabel("Node name").fill("Fetch customer");
  await expect(page.locator(".react-flow__node")).toContainText("Fetch customer");

  await panel.getByLabel("URL").fill("example.com");
  await expect(panel.getByText("Start the URL with http:// or https://")).toBeVisible();
  await panel.getByLabel("URL").fill("https://example.com/customers");
  await expect(panel.getByText("Start the URL with")).toHaveCount(0);

  await expect(panel.getByLabel("Request body")).toHaveCount(0);
  await panel.getByLabel("Method").selectOption("POST");
  await expect(panel.getByLabel("Request body")).toBeVisible();

  await panel.getByRole("button", { name: "Add header" }).click();
  await panel.getByLabel("Header 1 name").fill("Authorization");
  await panel.getByLabel("Header 1 value", { exact: true }).fill("Bearer topsecret");
  await expect(panel.getByLabel("Header 1 value", { exact: true })).toHaveAttribute("type", "password");

  // Undo from a panel button reaches the form; Delete there spares the node.
  await panel.getByRole("button", { name: "Add header" }).focus();
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(panel.getByLabel("Header 1 value", { exact: true })).toHaveValue("");
  await page.keyboard.press("Control+Shift+z");
  await expect(panel.getByLabel("Header 1 value", { exact: true })).toHaveValue("Bearer topsecret");

  await saved();
  await page.reload();
  await page.locator(".react-flow__node").click();
  await expect(panel.getByLabel("Node name")).toHaveValue("Fetch customer");
  await expect(panel.getByLabel("Header 1 value", { exact: true })).toHaveValue("Bearer topsecret");

  await page.getByRole("link", { name: "All workflows" }).click();
  await page.getByRole("button", { name: "Actions for Secrets" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export JSON" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  expect(text).toContain("https://example.com/customers");
  expect(text).not.toContain("topsecret");
  await expect(page.getByText("without 1 sensitive header")).toBeVisible();

  expect(errors).toEqual([]);
});
