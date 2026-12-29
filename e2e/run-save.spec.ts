import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

test("shows a run that could not be saved, and saves it on retry", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(8);

  // Make this browser's storage refuse run records.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "runs") throw new Error("Refused by the test");
      return put.apply(this, args);
    };
    Object.assign(window, { restoreStorage: () => (IDBObjectStore.prototype.put = put) });
  });
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Start run" }).click();

  // The run and its live view carry on regardless.
  await expect(page.getByRole("status", { name: "Run status" })).toContainText(
    "Draft run succeeded",
    { timeout: 15_000 },
  );
  const warning = page.getByRole("alert").filter({ hasText: "not saved to history" });
  await expect(warning).toBeVisible();
  const history = page.getByRole("navigation", { name: "Run history" });
  await expect(history.getByRole("listitem")).toHaveCount(3);
  expect((await new AxeBuilder({ page }).include('[role="alert"]').analyze()).violations).toEqual(
    [],
  );

  await page.evaluate(() => (window as unknown as { restoreStorage(): void }).restoreStorage());
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect(warning).toBeHidden();
  await expect(history.getByRole("listitem")).toHaveCount(4);
  await page.reload();
  await page.getByRole("button", { name: "Runs" }).click();
  await expect(history.getByRole("listitem")).toHaveCount(4);
});
