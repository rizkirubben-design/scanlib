// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const adminId = "30000000-0000-4000-8000-000000000003";
const staffId = "30000000-0000-4000-8000-000000000001";
const inactiveId = "30000000-0000-4000-8000-000000000002";
let db: PGlite;
let codes: Array<{ copy_id: string; copy_code: string }>;

async function asRole<T>(role: "anon" | "authenticated", userId: string | null, run: () => Promise<T>) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  try { return await run(); } finally { await db.exec("reset role"); }
}

async function borrow(code: string, contact = "0812-345-678", name = "Pembaca Satu") {
  return asRole("authenticated", staffId, async () => {
    const result = await db.query<{ id: string }>("select public.borrow_copy($1, $2, $3) as id", [code, name, contact]);
    return result.rows[0].id;
  });
}

async function returnLoan(id: string) {
  return asRole("authenticated", staffId, () => db.query("select public.return_copy($1)", [id]));
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pg_trgm, pgcrypto } });
  await db.exec(`
    create schema extensions;
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  for (const file of ["202611250001_initial_inventory.sql", "202611250002_circulation_and_opac.sql", "202611250003_add_member_role.sql", "202611250004_role_based_access.sql"]) {
    await db.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into auth.users(id, email) values ($1, 'staff@example.com'), ($2, 'inactive@example.com'), ($3, 'admin@example.com')", [staffId, inactiveId, adminId]);
  await db.query("update public.profiles set role = 'staff' where id = any($1::uuid[])", [[staffId, inactiveId]]);
  await db.query("update public.profiles set role = 'admin' where id = $1", [adminId]);
  await db.query("update public.profiles set is_active = false where id = $1", [inactiveId]);
  codes = await asRole("authenticated", adminId, async () => {
    const result = await db.query<{ copy_id: string; copy_code: string }>(`
      select * from public.create_book_with_copies(
        null, null, 'Buku Uji Sirkulasi', 'Penulis Uji', 'Penerbit Uji', 2026::smallint, null,
        (select id from public.categories where code = 'UMU'),
        (select id from public.rack_locations where code = 'A1'),
        'baik', 5, true, 'manual'
      )
    `);
    return result.rows;
  });
}, 60_000);

afterAll(async () => { await db?.close(); });

describe("circulation database invariants and public permissions", () => {
  it("applies all migrations and borrows atomically using configured duration", async () => {
    const id = await borrow(codes[0].copy_code.toLowerCase());
    const result = await db.query<{ status: string; days: number }>(`
      select copy.status, extract(epoch from (loan.due_date - loan.borrowed_at))/86400 as days
      from public.loans loan join public.book_copies copy on copy.id = loan.copy_id where loan.id = $1
    `, [id]);
    expect(result.rows[0].status).toBe("dipinjam");
    expect(Number(result.rows[0].days)).toBe(7);
  });

  it("rejects double checkout and counts different names with the same normalized contact together", async () => {
    await expect(borrow(codes[0].copy_code)).rejects.toThrow(/tidak tersedia/);
    await borrow(codes[1].copy_code, "0812 345 678", "Nama Berbeda");
    await expect(borrow(codes[2].copy_code, "0812345678")).rejects.toThrow(/Batas buku aktif/);
    const result = await db.query<{ status: string }>("select status from public.book_copies where id = $1", [codes[2].copy_id]);
    expect(result.rows[0].status).toBe("tersedia");
  });

  it("prevents inventory RPC and direct updates from bypassing circulation", async () => {
    await expect(asRole("authenticated", adminId, () => db.query(`
      select public.update_book_copy($1, (select id from public.rack_locations where code = 'A1'), 'baik', 'tersedia')
    `, [codes[0].copy_id]))).rejects.toThrow(/masih dipinjam/);
    await expect(asRole("authenticated", staffId, () => db.query("update public.book_copies set status = 'tersedia' where id = $1", [codes[0].copy_id]))).rejects.toThrow(/permission denied/);
    await expect(asRole("authenticated", adminId, () => db.query(`
      select public.update_book_copy($1, (select id from public.rack_locations where code = 'A1'), 'baik', 'dipinjam')
    `, [codes[2].copy_id]))).rejects.toThrow(/Gunakan peminjaman/);
  });

  it("derives overdue status at read time and includes it in active loans", async () => {
    await db.query("update public.loans set borrowed_at = now() - interval '10 days', due_date = now() - interval '1 day' where copy_id = $1", [codes[0].copy_id]);
    const result = await asRole("authenticated", staffId, () => db.query<{ result: { items: Array<{ status: string }>; total: number } }>("select public.search_loans(null, 'terlambat', 20, 0) as result"));
    expect(result.rows[0].result.total).toBe(1);
    expect(result.rows[0].result.items[0].status).toBe("terlambat");
    const active = await asRole("authenticated", staffId, () => db.query<{ result: { total: number } }>("select public.search_loans(null, 'aktif', 20, 0) as result"));
    expect(active.rows[0].result.total).toBe(2);
  });

  it("returns atomically and repeat/stale returns never close a new loan", async () => {
    const result = await db.query<{ id: string }>("select id from public.loans where copy_id = $1 and returned_at is null", [codes[0].copy_id]);
    const oldId = result.rows[0].id;
    await returnLoan(oldId);
    const returned = await db.query<{ status: string; returned_at: string }>("select status, returned_at from public.loans where id = $1", [oldId]);
    expect(returned.rows[0].status).toBe("selesai");
    expect(returned.rows[0].returned_at).toBeTruthy();
    const newId = await borrow(codes[0].copy_code, "reader@example.com");
    await returnLoan(oldId);
    const open = await db.query<{ id: string; status: string }>(`
      select loan.id, copy.status from public.loans loan join public.book_copies copy on copy.id = loan.copy_id
      where loan.copy_id = $1 and loan.returned_at is null
    `, [codes[0].copy_id]);
    expect(open.rows[0]).toMatchObject({ id: newId, status: "dipinjam" });
  });

  it("rejects missing, lost, heavily damaged copies and invalid borrowers", async () => {
    await expect(borrow("UMU-26-9999")).rejects.toThrow(/belum terdaftar/);
    await expect(borrow(codes[2].copy_code, "---")).rejects.toThrow(/tidak valid/);
    await db.query("update public.book_copies set status = 'hilang' where id = $1", [codes[3].copy_id]);
    await db.query("update public.book_copies set condition = 'rusak_berat' where id = $1", [codes[4].copy_id]);
    await expect(borrow(codes[3].copy_code, "another@example.com")).rejects.toThrow(/tidak tersedia/);
    await expect(borrow(codes[4].copy_code, "another@example.com")).rejects.toThrow(/rusak berat/);
  });

  it("publishes a narrow anonymous catalog without exposing tables or borrower fields", async () => {
    const result = await asRole("anon", null, () => db.query<{ result: { items: Array<Record<string, unknown>>; total: number } }>("select public.search_public_catalog('Penulis Uji', true, 20, 0) as result"));
    expect(result.rows[0].result.total).toBe(1);
    const book = result.rows[0].result.items[0];
    expect(book.available_copies).toBe(2);
    expect(book.rack_codes).toEqual(["A1"]);
    expect(Object.keys(book).sort()).toEqual([
      "book_id", "title", "author", "isbn_13", "publisher", "publish_year", "category_code", "category_name", "total_copies", "available_copies", "rack_codes",
    ].sort());
    for (const table of ["books", "book_copies", "loans", "loan_records", "profiles", "library_settings"]) {
      await expect(asRole("anon", null, () => db.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
    }
    await expect(asRole("anon", null, () => db.query("select public.borrow_copy($1, 'Visitor', 'visitor@example.com')", [codes[2].copy_code]))).rejects.toThrow(/permission denied/);
  });

  it("denies inactive staff access and returns stable totals on empty pages", async () => {
    await expect(asRole("authenticated", inactiveId, () => db.query("select public.borrow_copy($1, 'Visitor', 'visitor@example.com')", [codes[2].copy_code]))).rejects.toThrow(/tidak aktif/);
    const hidden = await asRole("authenticated", inactiveId, () => db.query("select * from public.loans"));
    expect(hidden.rows).toHaveLength(0);
    const history = await asRole("authenticated", inactiveId, () => db.query<{ result: { total: number } }>("select public.search_loans(null, 'semua') as result"));
    expect(history.rows[0].result.total).toBe(0);
    const page = await asRole("anon", null, () => db.query<{ result: { items: unknown[]; total: number } }>("select public.search_public_catalog(null, false, 20, 1000) as result"));
    expect(page.rows[0].result).toMatchObject({ items: [], total: 1 });
  });

  it("keeps existing deadlines and applies updated settings only to new transactions", async () => {
    await db.exec("update public.library_settings set default_loan_days = 14, max_books_per_borrower = 3 where id = 1");
    const id = await borrow(codes[2].copy_code, "Reader@Example.com");
    const result = await db.query<{ days: number }>("select extract(epoch from (due_date - borrowed_at))/86400 as days from public.loans where id = $1", [id]);
    expect(Number(result.rows[0].days)).toBe(14);
    const previous = await db.query<{ days: number }>("select extract(epoch from (due_date - borrowed_at))/86400 as days from public.loans where copy_id = $1 and returned_at is null", [codes[0].copy_id]);
    expect(Number(previous.rows[0].days)).toBe(7);
  });
});
