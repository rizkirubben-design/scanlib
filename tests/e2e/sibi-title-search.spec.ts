import { expect, test } from "@playwright/test";
import type { BookLookup, TitleCatalogOption } from "../../lib/domain";

const primary = { id: "primary", label: "SLiMS UNEJ" } satisfies TitleCatalogOption;
const nonteks = { id: "sibi-nonteks", label: "SIBI Buku Nonteks" } satisfies TitleCatalogOption;
const sd = { id: "sibi-sd", label: "SIBI Buku Teks SD/MI" } satisfies TitleCatalogOption;
const url = "/api/slims/search";

function book(title: string): BookLookup {
  return {
    kind: "book", source: "sibi", localBookId: null, categoryId: null, isbn13: null,
    title, authors: ["Enah Suminah"], publisher: null, publishYear: null, coverUrl: null,
  };
}

test("switches from an empty SLiMS result to SIBI, pages within SIBI and fills a draft without ISBN", async ({ page }) => {
  const requests: Array<[string | null, string | null, string | null]> = [];
  await page.route("**/api/slims/search?**", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const id = query.get("catalog");
    const resultPage = Number(query.get("page"));
    requests.push([query.get("title"), id, query.get("page")]);

    const catalog = id === nonteks.id ? nonteks : id === sd.id ? sd : primary;
    const items = catalog === nonteks ? [book(resultPage === 1 ? "Teman Bermain Loli" : "Bermain Tenda")] : [];
    await route.fulfill({ json: { catalog, catalogs: [primary, nonteks, sd], page: resultPage,
      items, hasNext: catalog === nonteks && resultPage === 1 } });
  });

  await page.goto("/scan?entry=manual");
  const title = page.getByLabel(/Judul .*wajib/);
  await title.fill("Bermain");
  await page.getByRole("button", { name: "Cari judul di katalog" }).click();
  await expect(page.getByText(/Tidak ada judul yang cocok di SLiMS UNEJ/)).toBeVisible();

  const picker = page.getByRole("combobox", { name: "Katalog" });
  await picker.selectOption(sd.id);
  await expect(page.getByText(/Tidak ada judul yang cocok di SIBI Buku Teks SD\/MI/)).toBeVisible();
  await picker.selectOption(nonteks.id);
  await expect(page.getByRole("button", { name: /Teman Bermain Loli/ })).toBeVisible();
  await page.getByRole("button", { name: "Berikutnya" }).click();
  await expect(page.getByRole("button", { name: "Berikutnya" })).toBeDisabled();
  await page.getByRole("button", { name: /Bermain Tenda.*Tanpa ISBN terverifikasi/ }).click();
  await expect(title).toHaveValue("Bermain Tenda");
  await expect(page.getByLabel(/Penulis .*opsional/)).toHaveValue("Enah Suminah");
  await expect(page.getByLabel(/ISBN-13 .*opsional/)).toHaveValue("");
  await expect(page.getByText("SIBI", { exact: true })).toBeVisible();
  expect(requests).toEqual([
    ["Bermain", null, "1"], ["Bermain", sd.id, "1"], ["Bermain", nonteks.id, "1"], ["Bermain", nonteks.id, "2"],
  ]);
});

test("autofills from the SIBI ISBN snapshot without searching by title", async ({ page }) => {
  const isbn = "9786233881340";
  await page.goto("/scan");
  const lookup = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/lookup");
  const scan = page.getByLabel("ISBN atau kode eksemplar");
  await scan.fill(isbn);
  await scan.press("Enter");
  const response = await lookup;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ source: "sibi", isbn13: isbn });
  await expect(page.getByLabel(/Judul .*wajib/)).toHaveValue("Bahasa Indonesia: Bergerak Bersama untuk SD/MI Kelas V (Edisi Revisi)");
  await expect(page.getByLabel(/ISBN-13 .*opsional/)).toHaveValue(isbn);
  await expect(page.getByLabel(/Tahun terbit .*opsional/)).toHaveValue("2024");
  await expect(page.getByText("SIBI", { exact: true })).toBeVisible();
});

test("restricts the real SIBI search endpoint to admins", async ({ context, baseURL }) => {
  for (const [role, expected] of [["anonymous", 401], ["member", 403], ["staff", 403]] as const) {
    await context.addCookies([{ name: "scanlib-demo-role", value: role, url: baseURL! }]);
    const response = await context.request.get(url, { params: { title: "Bermain", catalog: nonteks.id } });
    expect(response.status(), role).toBe(expected);
  }
});
