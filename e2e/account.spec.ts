import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("creates an account, signs out and signs in again", async ({ page }) => {
  const email = `e2e-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.com`;
  await page.goto("/");
  await expect(page.getByText("Guest mode.")).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a long test password");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("These workflows are saved to your account")).toBeVisible();
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("main").getByText(email)).toBeVisible();

  // The session cookie is out of reach of page scripts.
  expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");
  await page.reload();
  await expect(page.getByRole("main").getByText(email)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  // Leaving an account goes home, with nothing of it left on screen.
  await expect(page.getByText("Guest mode.")).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Invalid email or password");
  await page.getByLabel("Password").fill("a long test password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
});

test("refuses a sign-in posted from another site", async ({ request }) => {
  const response = await request.post("/api/auth/sign-in/email", {
    headers: { origin: "https://evil.example.test" },
    data: { email: "ada@example.com", password: "a long test password" },
  });
  expect(response.status()).toBe(403);
});

test("lets a guest clear the data in this browser", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByLabel("Name").fill("Throwaway");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("link", { name: "Throwaway" })).toBeVisible();

  await page.getByRole("button", { name: "Clear local data" }).click();
  expect((await new AxeBuilder({ page }).include('[role="alertdialog"]').analyze()).violations)
    .toEqual([]);
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("No workflows yet")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No workflows yet")).toBeVisible();
});

test("answers the workflow API only with a session", async ({ request }) => {
  expect((await request.get("/api/workflows")).status()).toBe(401);
});

test("answers the run history API only with a session", async ({ request }) => {
  expect((await request.get("/api/workflows/some-id/runs")).status()).toBe(401);
});
