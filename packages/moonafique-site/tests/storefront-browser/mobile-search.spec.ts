import { expect, test } from "playwright/test";

test("search from About, retry the catalog and clear the query", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("button", { name: "Search prints" }).tap();
  const panel = page.getByRole("dialog", { name: "Search prints" });
  await expect(panel.getByRole("heading", { name: "Search prints" })).toBeFocused();
  const search = panel.getByRole("searchbox");
  await search.fill("lyre art");
  await search.press("Enter");

  await expect(page).toHaveURL("/?search=lyre+art#shop");
  const shop = page.locator("#shop");
  const query = shop.getByRole("searchbox", { name: "Search our prints" });
  const status = shop.getByRole("status");
  await expect(query).toHaveValue("lyre art");
  await expect(status).toContainText("We couldn’t load the collection.");

  // Only the recovery response is a fixture. Both navigations use the Next.js app.
  await page.route("**/api/products?search=lyre+art", route => route.fulfill({
    json: {
      data: [{
        id: "lyre-print",
        name: "Moonlit Lyre Art Print",
        price: { id: "lyre-price", amount: 24, display_amount: "$24.00" },
      }],
      has_more: false,
    },
  }));
  await shop.getByRole("button", { name: "Try again" }).tap();
  await expect(status).toHaveText("1 print shown for “lyre art”.");
  const recoveredPrint = shop.getByRole("link", { name: "Moonlit Lyre Art Print" });
  await expect(recoveredPrint).toBeVisible();

  await shop.getByRole("link", { name: "Clear search" }).tap();
  await expect(page).toHaveURL("/#shop");
  await expect(query).toHaveValue("");
  await expect(recoveredPrint).toHaveCount(0);
  await expect(shop.getByRole("link", { name: "Clear search" })).toHaveCount(0);
});
