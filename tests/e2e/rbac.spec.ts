import { expect, test, type BrowserContext } from "@playwright/test";

async function previewRole(context: BrowserContext, role: "admin" | "staff" | "member" | "anonymous") {
  await context.addCookies([{ name: "scanlib-demo-role", value: role, url: "http://localhost:3100" }]);
}

test("admin sees inventory, labels and role management", async ({ page, context }) => {
  await previewRole(context, "admin");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Akun dan peran" })).toBeVisible();
  const addAccount = page.getByRole("form", { name: "Tambah akun" });
  await expect(addAccount.getByLabel("Email akun")).toBeVisible();
  await expect(addAccount.getByRole("button", { name: "Tambah akun" })).toBeDisabled();
  await expect(addAccount.getByRole("status")).toHaveText("Mode pratinjau tidak dapat menambahkan akun.");
  await expect(page.getByRole("definition").filter({ hasText: "Melayani peminjaman" })).toBeVisible();
  await page.goto("/scan");
  await expect(page.getByRole("textbox", { name: "ISBN atau kode eksemplar" })).toBeVisible();
  await page.goto("/labels");
  await expect(page.getByRole("heading", { name: "Antrean label", exact: true })).toBeVisible();
});

test("staff has read-only inventory and circulation, without admin navigation or calls to action", async ({ page, context }) => {
  await previewRole(context, "staff");
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: "Katalog dan stok" })).toBeVisible();
  await expect(page.locator('a[href="/scan"], a[href="/labels"], a[href="/settings"]')).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Inventaris masih kosong" })).toBeVisible();
  await expect(page.locator('a[href="/scan"], a[href="/labels"], a[href="/settings"]')).toHaveCount(0);
  for (const route of ["/scan", "/labels", "/settings"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/circulation\?access=denied/);
    await expect(page.getByRole("heading", { name: "Sirkulasi", exact: true })).toBeVisible();
  }
});

test("member cannot browse management routes and still has password recovery", async ({ page, context }) => {
  await previewRole(context, "member");
  for (const route of ["/dashboard", "/catalog", "/catalog/40000000-0000-4000-8000-000000000001", "/circulation", "/scan", "/labels", "/settings"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/opac\?access=denied/);
    await expect(page.getByRole("navigation", { name: "Navigasi utama" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Koleksi perpustakaan" })).toBeVisible();
  }
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Atur kata sandi baru" })).toBeVisible();
});

test("home and login route to the role landing page without redirect loops", async ({ page, context }) => {
  for (const [role, home] of [["admin", "/dashboard"], ["staff", "/circulation"], ["member", "/opac"]] as const) {
    await previewRole(context, role);
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await page.goto("/login?next=/settings");
    await expect(page).toHaveURL(new RegExp(`${role === "admin" ? "/settings" : home}$`));
  }
  await previewRole(context, "anonymous");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle("Masuk | Scanlib");
  await expect(page.getByRole("heading", { name: "Masuk ke meja inventaris" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/opac");
  await expect(page.getByRole("link", { name: "Masuk petugas" })).toBeVisible();
});

test("direct protected APIs distinguish forbidden roles from anonymous sessions", async ({ context }) => {
  for (const role of ["staff", "member", "anonymous"] as const) {
    await previewRole(context, role);
    for (const route of ["/api/lookup?code=9780306406157", "/api/similar-books?title=Book", "/api/barcode?value=UMU-26-0001"]) {
      const response = await context.request.get(route);
      expect(response.status()).toBe(role === "anonymous" ? 401 : 403);
    }
    const labels = await context.request.post("/api/labels/pdf", { data: {} });
    expect(labels.status()).toBe(role === "anonymous" ? 401 : 403);
    const circulation = await context.request.get("/api/circulation?code=UMU-26-0001");
    expect(circulation.status()).toBe(role === "staff" ? 404 : role === "anonymous" ? 401 : 403);
  }
});
