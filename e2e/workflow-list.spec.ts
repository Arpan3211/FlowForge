import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("manages workflows and keeps them after a reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => entry.type() === "error" && errors.push(entry.text()));

  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const openMenu = async (name: string, item: string) => {
    await page.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };

  await page.goto("/");
  await expect(page.getByText("No workflows yet")).toBeVisible();

  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Orders");
  await page.keyboard.press("Enter");
  await expect(link("Orders")).toBeVisible();

  await openMenu("Orders", "Rename");
  await page.getByRole("textbox", { name: "Name" }).fill("Invoices");
  await page.keyboard.press("Enter");
  // Focus goes back to the control that opened the dialog.
  await expect(page.getByRole("button", { name: "Actions for Invoices" })).toBeFocused();

  await openMenu("Invoices", "Duplicate");
  await expect(link("Invoices (copy)")).toBeVisible();

  const download = page.waitForEvent("download");
  await openMenu("Invoices", "Export JSON");
  const file = await download;
  expect(file.suggestedFilename()).toBe("invoices.flowforge.json");

  await openMenu("Invoices (copy)", "Delete");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(link("Invoices (copy)")).toHaveCount(0);

  await page.getByLabel("Workflow file to import").setInputFiles({
    name: "invoices.flowforge.json",
    mimeType: "application/json",
    buffer: await readFile(await file.path()),
  });
  await expect(link("Invoices")).toHaveCount(2);

  await page.reload();
  await expect(link("Invoices")).toHaveCount(2);

  await link("Invoices").first().click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();

  expect(errors).toEqual([]);
});
