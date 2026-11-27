import { expect, test } from "@playwright/test";

test("shows the real empty inventory state", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveTitle(/Ringkasan inventaris/);
  await expect(page.getByRole("heading", { name: "Inventaris masih kosong" })).toBeVisible();
  await expect(page.getByLabel("Angka inventaris")).toContainText("Label belum dicetak");
});

test("accepts USB-style input and explains invalid codes", async ({ page }) => {
  await page.goto("/scan");
  const input = page.getByRole("textbox", { name: "ISBN atau kode eksemplar" });
  await expect(input).toBeFocused();
  await input.fill("123");
  await input.press("Enter");
  const result = page.getByRole("region", { name: "Hasil dan konfirmasi" });
  await expect(result.getByRole("heading", { name: "Proses belum selesai" })).toBeVisible();
  await expect(result.getByText(/bukan ISBN-10/)).toBeVisible();
});

test("keeps catalog filters in the URL", async ({ page }) => {
  await page.goto("/catalog");
  await page.getByLabel("Kondisi").selectOption("rusak_ringan");
  await expect(page).toHaveURL(/condition=rusak_ringan/);
  await expect(page.getByRole("heading", { name: "Belum ada judul yang cocok" })).toBeVisible();
});

test("opens no-ISBN intake directly from the dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Catat buku tanpa ISBN" }).click();
  await expect(page.getByLabel(/ISBN-13 .*opsional/)).toHaveValue("");
  await expect(page.getByRole("button", { name: "Simpan buku" })).toBeVisible();
});

for (const enter of [false, true]) {
  test(`keeps the ISBN on a metadata miss after USB keystrokes (Enter: ${enter})`, async ({ page }) => {
    const isbn = "9780306406157";
    const lookups: string[] = [];
    await page.route("**/api/lookup?**", (route) => {
      lookups.push(new URL(route.request().url()).searchParams.get("code") ?? "");
      return route.fulfill({ status: 404, json: { isbn13: isbn, message: "Metadata tidak ditemukan." } });
    });
    await page.goto("/scan");
    const input = page.getByLabel("ISBN atau kode eksemplar");
    await input.pressSequentially(isbn, { delay: 10 });
    if (enter) await input.press("Enter");
    await expect(page.getByLabel(/ISBN-13 .*opsional/)).toHaveValue(isbn);
    await expect(page.getByLabel(/Judul .*wajib/)).toBeEditable();
    expect(lookups).toEqual([isbn]);
  });
}

test("opens mobile navigation without horizontal overflow", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes("mobile"), "Mobile-only assertion");
  await page.goto("/scan");
  await page.getByRole("button", { name: "Buka menu" }).click();
  await expect(page.getByRole("link", { name: "Katalog" })).toBeVisible();
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(widths.content).toBeLessThanOrEqual(widths.viewport);
});
