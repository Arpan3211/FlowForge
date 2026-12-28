import { expect, test } from "@playwright/test";

test("a damaged workflow can be downloaded and deleted", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New workflow" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Broken");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Broken" })).toBeVisible();

  // Damage the stored draft behind the app's back.
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("flowforge");
      request.onsuccess = () => resolve(request.result);
    });
    const transaction = database.transaction("drafts", "readwrite");
    const store = transaction.objectStore("drafts");
    store.openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      cursor?.update({ ...cursor.value, graph: "garbage" });
    };
    await new Promise((resolve) => (transaction.oncomplete = resolve));
    database.close();
  });

  await page.getByRole("link", { name: "Broken" }).click();
  await expect(page.getByRole("heading", { name: "This workflow cannot be read" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download raw data" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.raw\.json$/);

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No workflows yet")).toBeVisible();
});
