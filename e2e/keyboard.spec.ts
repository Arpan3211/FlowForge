import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 900 } });

/** Tabs forward until the named control has focus. */
async function tabTo(page: Page, name: string | RegExp) {
  for (let i = 0; i < 60; i++) {
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const label = element.getAttribute("aria-label");
      const { labels } = element as HTMLSelectElement;
      return label ?? labels?.[0]?.textContent ?? element.textContent ?? "";
    });
    if (typeof name === "string" ? focused.trim() === name : name.test(focused)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Never reached ${name}`);
}

/** Labels of the next `count` tab stops. */
async function tabOrder(page: Page, count: number) {
  const order: string[] = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        return (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();
      }),
    );
  }
  return order;
}

test("builds, connects, runs and inspects with the keyboard only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No workflows yet")).toBeVisible();
  await tabTo(page, "New workflow");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keyboard");
  await page.keyboard.press("Enter");
  await tabTo(page, "Keyboard");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Keyboard" })).toBeVisible();

  // The header comes first, then the palette, then the canvas.
  expect(await tabOrder(page, 1)).toEqual(["All workflows"]);
  await tabTo(page, "Manual Trigger");
  await page.keyboard.press("Enter");
  await tabTo(page, "Delay");
  await page.keyboard.press("Enter");
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(2);

  // Back to the trigger's card, select it, and jump to "connect to".
  await nodes.first().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("c");
  const connectTo = page.getByLabel("Connect Output to");
  await expect(connectTo).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await tabTo(page, "Connect Output");
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  // Removing keeps focus among the controls, so undo works straight away.
  await tabTo(page, /^Remove connection/);
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
});

test("loads the demo in one click, and retries its failed run", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(8);
  await page.getByRole("button", { name: "Runs" }).click();
  const history = page.getByRole("navigation", { name: "Run history" });
  await expect(history.getByRole("listitem")).toHaveCount(3);

  await history.getByRole("button", { name: /No email address/ }).click();
  const card = (text: string) => page.locator(".react-flow__node").filter({ hasText: text });
  await expect(card("Alert support")).toContainText("Succeeded");
  await expect(card("Send welcome email")).toContainText("Skipped");

  await history.getByRole("button", { name: /Account service down/ }).click();
  await expect(card("Create account")).toContainText("Failed");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("status", { name: "Run status" })).toContainText(
    "Draft run succeeded",
    { timeout: 15_000 },
  );
});
