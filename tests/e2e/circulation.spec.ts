import { expect, test } from "@playwright/test";

test("opens the public catalog without management navigation and preserves search filters", async ({ page }) => {
  await page.context().addCookies([{ name: "scanlib-demo-role", value: "anonymous", url: "http://localhost:3100" }]);
  await page.goto("/opac");
  await expect(page).toHaveTitle(/Katalog publik/);
  await expect(page.getByRole("link", { name: "Masuk petugas" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigasi utama" })).toHaveCount(0);
  await page.getByLabel("Cari buku").fill("Sastra");
  await page.getByLabel("Hanya yang tersedia").check();
  await page.getByRole("button", { name: "Cari", exact: true }).click();
  await expect(page).toHaveURL(/q=Sastra/);
  await expect(page).toHaveURL(/available=1/);
  await expect(page.getByRole("heading", { name: "Belum ada judul yang cocok" })).toBeVisible();
});

test("accepts a USB scan in circulation and explains unknown labels", async ({ page }) => {
  await page.goto("/circulation");
  await expect(page.getByLabel("Angka sirkulasi")).toContainText("Terlambat");
  const input = page.getByLabel("Kode eksemplar", { exact: true });
  await expect(input).toBeFocused();
  await input.fill("UMU-26-0001");
  await input.press("Enter");
  await expect(page.getByRole("region", { name: "Transaksi eksemplar" }).getByRole("alert")).toContainText("belum terdaftar");
  await page.getByLabel("Status peminjaman").selectOption("terlambat");
  await page.getByRole("button", { name: "Terapkan", exact: true }).click();
  await expect(page).toHaveURL(/status=terlambat/);
  await expect(page.getByRole("heading", { name: "Belum ada transaksi yang cocok" })).toBeVisible();
});

test("loads an internal label linked from inventory and rejects publisher ISBN", async ({ page }) => {
  await page.goto("/circulation?code=UMU-26-0001");
  const input = page.getByLabel("Kode eksemplar", { exact: true });
  await expect(input).toHaveValue("UMU-26-0001");
  await input.fill("9780306406157");
  await input.press("Enter");
  await expect(page.getByRole("region", { name: "Transaksi eksemplar" }).getByRole("alert")).toContainText("bukan ISBN");
});

test("phase 2 pages fit the mobile viewport", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes("mobile"), "Mobile-only assertion");
  for (const route of ["/circulation", "/opac"]) {
    await page.goto(route);
    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth,
    }));
    expect(widths.content).toBeLessThanOrEqual(widths.viewport);
  }
});
