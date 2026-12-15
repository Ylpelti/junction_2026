import type { Page } from "@playwright/test";

export async function openBackend(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Backend data", exact: true }).click();
  await page.keyboard.press("Escape");
}
