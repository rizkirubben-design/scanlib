import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GET as search } from "@/app/api/slims/search/route";
import { GET as similar } from "@/app/api/similar-books/route";
import { ScanWorkbench } from "@/features/scanner/scan-workbench";
import { createClient } from "@/lib/supabase/server";
import type { Category, RackLocation } from "@/lib/domain";
import { openInventoryTestDb } from "./helpers/inventory-db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getApiAccess: async () => ({ status: 200 }), requirePermission: async () => ({ role: "admin" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

let db: Awaited<ReturnType<typeof openInventoryTestDb>>;
let category: Category, rack: RackLocation;
const earlier = "Arsip kota edisi pertama";

beforeAll(async () => {
  db = await openInventoryTestDb();
  const admin = "60000000-0000-4000-8000-000000000001";
  await db.query("insert into auth.users(id, email) values ($1, 'admin@example.test')", [admin]);
  await db.query("update public.profiles set role = 'admin' where id = $1", [admin]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin]);
  [category] = (await db.query<Category>("select * from public.categories where code = 'UMU'")).rows;
  [rack] = (await db.query<RackLocation>("select * from public.rack_locations where code = 'A1'")).rows;
  await db.query(`select * from public.create_book_with_copies(null, null, $1, null, null, null, null,
    $2, $3, 'baik', 1, true, 'manual')`, [earlier, category.id, rack.id]);

  // Replace only the PostgREST transport; the real Server Action and checked SQL RPC perform the save.
  const rpc = async (name: string, p: Record<string, unknown>) => {
    if (name === "find_similar_books") {
      return { data: (await db.query("select * from public.find_similar_books($1, $2)", [p.p_title, p.p_limit])).rows, error: null };
    }
    if (name !== "create_book_with_copies") throw new Error(`Unexpected test RPC: ${name}`);
    const result = await db.query(`select * from public.create_book_with_copies($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [
      p.p_existing_book_id, p.p_isbn_13, p.p_title, p.p_author, p.p_publisher, p.p_publish_year, p.p_cover_url,
      p.p_category_id, p.p_rack_location_id, p.p_condition, p.p_quantity, p.p_is_manual_entry, p.p_metadata_source,
    ]);
    return { data: result.rows, error: null };
  };
  vi.mocked(createClient).mockResolvedValue({ rpc } as unknown as NonNullable<Awaited<ReturnType<typeof createClient>>>);
}, 60_000);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => { await db?.close(); });

it.each([
  { scenario: "missing ISBN", selected: "Arsip kota 1985", year: 1985, isbn: null },
  { scenario: "multiple ISBNs", selected: "Arsip kota 1992", year: 1992, isbn: "9780306406157 / 9780140327243" },
])("persists the chosen later-page edition without guessing an identifier or merging a similar title ($scenario)", async ({ selected, year, isbn }) => {
  vi.stubEnv("SLIMS_OPAC_URL", "https://primary.example.test/");
  vi.stubEnv("SLIMS_FALLBACK_URLS", "https://empty.example.test/,https://opac.example.test/");
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/slims/search") return search(new NextRequest(url, { signal: init?.signal ?? undefined }));
    if (url.pathname === "/api/similar-books") return similar(new NextRequest(url, { signal: init?.signal ?? undefined }));
    if (url.host === "primary.example.test" || url.host === "empty.example.test") {
      if (url.searchParams.has("page")) throw new Error("Unexpected catalog during pagination");
      return Response.json({ "@graph": [] });
    }
    if (url.host !== "opac.example.test") throw new Error("Unexpected network access");
    const page = Number(url.searchParams.get("page") ?? 1);
    return Response.json({ page, total_rows: 2, records_each_page: 1, "@graph": [page === 1
      ? { name: "Arsip daerah" }
      : { name: selected, isbn, author: "R. Putra", publisher: "Pustaka", datePublished: year }] });
  });

  render(<ScanWorkbench categories={[category]} racks={[rack]} initialManual titleSearchEnabled />);
  fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: "Arsip" } });
  fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
  fireEvent.click(await screen.findByRole("button", { name: "Berikutnya" }));
  fireEvent.click(await screen.findByRole("button", { name: /Arsip kota.*Tanpa ISBN terverifikasi/ }));
  expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue("");
  expect(screen.getByLabelText(/Tahun terbit .*opsional/)).toHaveValue(year);
  expect(await screen.findByRole("button", { name: /Arsip kota edisi pertama.*1 kopi/ })).toBeVisible();
  expect((await db.query("select title from public.books where title in ($1, $2)", [earlier, selected])).rows).toEqual([{ title: earlier }]);

  fireEvent.change(screen.getByLabelText("Jumlah kopi"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
  await screen.findByText("Eksemplar siap dilabeli");
  const saved = await db.query<{ copy_code: string }>(`select b.title, b.isbn_13, b.author, b.publisher, b.publish_year, b.metadata_source,
    b.is_manual_entry, c.copy_code from public.books b join public.book_copies c on c.book_id = b.id
    where b.title in ($1, $2) order by c.copy_code`, [earlier, selected]);
  expect(saved.rows).toHaveLength(3);
  expect(saved.rows[0]).toMatchObject({ title: earlier, metadata_source: "manual" });
  for (const row of saved.rows.slice(1)) {
    expect(row).toMatchObject({ title: selected, isbn_13: null, author: "R. Putra", publisher: "Pustaka", publish_year: year,
      metadata_source: "slims", is_manual_entry: false });
    expect(screen.getByAltText(`QR code ${row.copy_code}`)).toBeVisible();
  }
}, 20_000);

it("selects SIBI from the catalog picker and preserves its source when saving a book without an ISBN", async () => {
  const title = "Bermain Tenda";
  vi.stubEnv("SIBI_TITLE_SEARCH_ENABLED", "true");
  vi.stubEnv("SLIMS_OPAC_URL", "https://primary.example.test/");
  vi.stubEnv("SLIMS_FALLBACK_URLS", "");
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/slims/search") return search(new NextRequest(url, { signal: init?.signal ?? undefined }));
    if (url.pathname === "/api/similar-books") return similar(new NextRequest(url, { signal: init?.signal ?? undefined }));
    if (url.host === "primary.example.test") return Response.json({ "@graph": [{ name: "Edisi lain" }] });
    if (url.host === "api.buku.kemendikdasmen.go.id" && url.pathname.endsWith("/getNonTextBooks")) {
      expect(url.searchParams.get("title")).toBe("Bermain");
      return Response.json({ status: "success", totalSize: 1, results: [{ title, isbn: "", writer: "Enah Suminah" }] });
    }
    throw new Error("Unexpected network access");
  });
  render(<ScanWorkbench categories={[category]} racks={[rack]} initialManual titleSearchEnabled />);
  fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: "Bermain" } });
  fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
  const picker = await screen.findByRole("combobox", { name: "Katalog" });
  expect(screen.getByRole("option", { name: "SIBI Buku Teks SD/MI" })).toBeInTheDocument();
  fireEvent.change(picker, { target: { value: "sibi-nonteks" } });
  fireEvent.click(await screen.findByRole("button", { name: /Bermain Tenda.*Tanpa ISBN terverifikasi/ }));
  expect(screen.getByText("SIBI")).toBeVisible();
  expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue("");
  expect((await db.query("select id from public.books where title = $1", [title])).rows).toHaveLength(0);

  fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
  await screen.findByText("Eksemplar siap dilabeli");
  const saved = await db.query("select isbn_13, metadata_source, is_manual_entry from public.books where title = $1", [title]);
  expect(saved.rows).toEqual([{ isbn_13: null, metadata_source: "sibi", is_manual_entry: false }]);
}, 20_000);
