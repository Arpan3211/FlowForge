import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1400, height: 900 } });

/** WCAG 2.1 A and AA, on everything currently on screen. */
async function scan(page: Page, where: string) {
  // Toasts fade in, and a half-faded one fails the contrast check.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("[data-sonner-toaster]")
    .analyze();
  const found = violations.map(
    (v) => `${where}: ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`,
  );
  expect.soft(found).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no accessibility violations, ${colorScheme} theme`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByText("No workflows yet")).toBeVisible();
    await scan(page, "empty list");

    await page.getByRole("button", { name: "Paste JSON" }).click();
    await page.getByLabel("Workflow JSON").fill("nope");
    await page.getByRole("button", { name: "Import" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await scan(page, "paste dialog with an error");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(8);
    await scan(page, "editor");
    await page.locator(".react-flow__node").filter({ hasText: "Create account" }).click();
    await expect(page.getByRole("region", { name: "Connections" })).toBeVisible();
    await scan(page, "editor with node settings");

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published version 1")).toBeVisible();
    await page.getByRole("button", { name: "History" }).click();
    await expect(page.getByRole("link", { name: "View version 1" })).toBeVisible();
    await scan(page, "version history");
    await page.getByRole("link", { name: "View version 1" }).click();
    await expect(page.getByText("Read-only")).toBeVisible();
    await expect(page.locator(".react-flow__node")).toHaveCount(8);
    await scan(page, "published version");
    await page.getByRole("link", { name: "Back to the draft" }).click();

    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.getByText("Force failures").click();
    await scan(page, "run dialog");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Runs" }).click();
    await page.getByRole("button", { name: /Welcome path/ }).click();
    const details = page.getByRole("complementary", { name: "Run details" });
    await expect(details).toBeVisible();
    await scan(page, "run view");
    await details.getByRole("button", { name: /Create account/ }).click();
    await scan(page, "run view, node details");

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Customer onboarding" })).toBeVisible();
    await scan(page, "list");
  });
}
