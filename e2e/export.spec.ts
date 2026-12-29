import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("exports sample output only when asked", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Samples");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Samples" }).click();
  await page.getByRole("button", { name: "Webhook" }).click();
  await page.getByText("Sample output", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Sample output (sample data)" })
    .fill('{"note": "pasted-response"}');
  await expect(page.getByRole("status").filter({ hasText: /^Saved in this browser$/ })).toBeVisible();
  await page.getByRole("link", { name: "All workflows" }).click();

  const exported = async (include: boolean) => {
    await page.getByRole("button", { name: "Actions for Samples" }).click();
    await page.getByRole("menuitem", { name: "Export JSON" }).click();
    const box = page.getByRole("checkbox", { name: /Include sample output/ });
    await expect(box).not.toBeChecked();
    if (include) await box.check();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    return readFile(await (await download).path(), "utf8");
  };

  expect(await exported(false)).not.toContain("pasted-response");
  expect(await exported(true)).toContain("pasted-response");
});
