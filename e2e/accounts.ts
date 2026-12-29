import { expect, type Page } from "@playwright/test";

export const PASSWORD = "a long test password";
const ORIGIN = "http://localhost:3100";

export const freshEmail = (name: string) =>
  `${name}-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.com`;

/** Creates an account and signs this browser context in to it, without the UI. */
export async function signUp(page: Page, email: string) {
  const response = await page.request.post("/api/auth/sign-up/email", {
    headers: { origin: ORIGIN },
    data: { email, password: PASSWORD, name: email },
  });
  expect(response.ok()).toBe(true);
}

export async function createAndOpen(page: Page, name: string) {
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

export const addNode = (page: Page, type = "Delay") =>
  page.getByRole("button", { name: type, exact: true }).click();

export const nodes = (page: Page) => page.locator(".react-flow__node");
export const saveStatus = (page: Page) => page.locator("main > header").getByRole("status");
