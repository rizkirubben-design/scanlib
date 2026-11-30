// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ids = {
  admin: "40000000-0000-4000-8000-000000000001",
  staff: "40000000-0000-4000-8000-000000000002",
  member: "40000000-0000-4000-8000-000000000003",
  inactive: "40000000-0000-4000-8000-000000000004",
  secondAdmin: "40000000-0000-4000-8000-000000000005",
  missing: "40000000-0000-4000-8000-000000000099",
};
let db: PGlite;
let bookId: string;
let copyId: string;
let copyCode: string;
let rackId: string;
let loanId: string;

async function asUser<T>(id: string | null, run: () => Promise<T>) {
  await db.exec(`set role ${id ? "authenticated" : "anon"}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? ""]);
  try { return await run(); } finally { await db.exec("reset role"); }
}

async function createBook(id: string) {
  return asUser(id, () => db.query<{ book_id: string; copy_id: string; copy_code: string }>(`
    select * from public.create_book_with_copies(
      null, null, 'RBAC Test Book', 'Author', null, null, null,
      (select id from public.categories where code = 'UMU'),
      (select id from public.rack_locations where code = 'A1'),
      'baik', 1, true, 'manual'
    )
  `));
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
  const migrate = async (file: string) => db.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  await migrate("202611250001_initial_inventory.sql");
  await migrate("202611250002_circulation_and_opac.sql");
  // Existing staff assignments must survive the upgrade.
  await db.query("insert into auth.users(id, email) values ($1, 'admin@example.com'), ($2, 'staff@example.com')", [ids.admin, ids.staff]);
  await db.query("update public.profiles set role = 'admin' where id = $1", [ids.admin]);
  await migrate("202611250003_add_member_role.sql");
  await migrate("202611250004_role_based_access.sql");
  await migrate("202611250005_add_slims_metadata_source.sql");
  // Metadata must not be able to grant roles or disable the default profile.
  await db.query("insert into auth.users(id, email, raw_user_meta_data) values ($1, 'member@example.com', '{\"role\":\"admin\",\"is_active\":false}'::jsonb), ($2, 'inactive@example.com', '{}'::jsonb), ($3, 'second@example.com', '{}'::jsonb)", [ids.member, ids.inactive, ids.secondAdmin]);
  await db.query("update public.profiles set role = 'staff', is_active = false where id = $1", [ids.inactive]);
  const created = await createBook(ids.admin);
  ({ book_id: bookId, copy_id: copyId, copy_code: copyCode } = created.rows[0]);
  const rack = await db.query<{ id: string }>("select id from public.rack_locations where code = 'A1'");
  rackId = rack.rows[0].id;
}, 60_000);

afterAll(async () => { await db?.close(); });

describe("three-role database authorization", () => {
  it("preserves existing staff/admin and defaults new users to member regardless of Auth metadata", async () => {
    const rows = await db.query<{ id: string; role: string; is_active: boolean }>("select id, role, is_active from public.profiles");
    expect(rows.rows.find((row) => row.id === ids.admin)?.role).toBe("admin");
    expect(rows.rows.find((row) => row.id === ids.staff)?.role).toBe("staff");
    expect(rows.rows.find((row) => row.id === ids.member)).toMatchObject({ role: "member", is_active: true });
  });

  it.each([ids.staff, ids.member, ids.inactive, ids.missing])("denies inventory RPCs for non-admin %s", async (id) => {
    await expect(createBook(id)).rejects.toThrow(/admin/);
    await expect(asUser(id, () => db.query("select public.update_book_copy($1, $2, 'baik', 'tersedia')", [copyId, rackId]))).rejects.toThrow(/admin/);
    await expect(asUser(id, () => db.query("select public.mark_labels_printed($1::uuid[])", [[copyId]]))).rejects.toThrow(/admin/);
  });

  it("allows admin inventory edits and label confirmation", async () => {
    await asUser(ids.admin, () => db.query("select public.update_book_copy($1, $2, 'rusak_ringan', 'tersedia')", [copyId, rackId]));
    const printed = await asUser(ids.admin, () => db.query<{ count: number }>("select public.mark_labels_printed($1::uuid[]) as count", [[copyId]]));
    expect(printed.rows[0].count).toBe(1);
    const direct = await asUser(ids.admin, () => db.query("update public.books set title = 'RBAC Updated' where id = $1 returning id", [bookId]));
    expect(direct.rows).toHaveLength(1);
  });

  it.each([ids.staff, ids.member, ids.inactive])("blocks direct table writes for non-admin %s", async (id) => {
    for (const query of [
      "update public.books set title = 'Unauthorized' where id = $1 returning id",
      "update public.book_copies set condition = 'rusak_berat' where id = $1 returning id",
      "update public.library_settings set library_name = 'Unauthorized' returning id",
      "update public.categories set name = 'Unauthorized' returning id",
      "update public.rack_locations set name = 'Unauthorized' returning id",
    ]) {
      const result = await asUser(id, () => db.query(query, query.includes("$1") ? [query.includes("public.books") ? bookId : copyId] : []));
      expect(result.rows).toHaveLength(0);
    }
    await expect(asUser(id, () => db.query("insert into public.categories(code, name) values ('NO', 'Denied')"))).rejects.toThrow(/row-level security/);
  });

  it("allows staff to read inventory but hides internal data from members, disabled and missing profiles", async () => {
    expect((await asUser(ids.staff, () => db.query("select * from public.books"))).rows).toHaveLength(1);
    expect((await asUser(ids.staff, () => db.query("select * from public.search_catalog()"))).rows).toHaveLength(1);
    for (const id of [ids.member, ids.inactive, ids.missing]) {
      for (const table of ["books", "book_copies", "categories", "rack_locations", "library_settings", "loans", "loan_records"]) {
        expect((await asUser(id, () => db.query(`select * from public.${table}`))).rows).toHaveLength(0);
      }
      expect((await asUser(id, () => db.query("select * from public.search_catalog()"))).rows).toHaveLength(0);
      const loans = await asUser(id, () => db.query<{ result: { total: number } }>("select public.search_loans() as result"));
      expect(loans.rows[0].result.total).toBe(0);
    }
  });

  it("allows circulation staff to borrow and read private loan records", async () => {
    const result = await asUser(ids.staff, () => db.query<{ id: string }>("select public.borrow_copy($1, 'Reader', 'reader@example.com') as id", [copyCode]));
    loanId = result.rows[0].id;
    const loans = await asUser(ids.staff, () => db.query("select * from public.loan_records"));
    expect(loans.rows).toHaveLength(1);
  });

  it.each([ids.member, ids.inactive, ids.missing])("blocks circulation and borrower data for %s", async (id) => {
    await expect(asUser(id, () => db.query("select public.borrow_copy($1, 'Reader', 'reader@example.com')", [copyCode]))).rejects.toThrow(/tidak aktif/);
    await expect(asUser(id, () => db.query("select public.return_copy($1)", [loanId]))).rejects.toThrow(/tidak aktif/);
    expect((await asUser(id, () => db.query("select * from public.loan_records"))).rows).toHaveLength(0);
  });

  it("allows admin returns and keeps the public catalog narrow for all roles and anonymous visitors", async () => {
    await asUser(ids.admin, () => db.query("select public.return_copy($1)", [loanId]));
    for (const id of [null, ids.admin, ids.staff, ids.member, ids.inactive]) {
      const result = await asUser(id, () => db.query<{ result: { items: Array<Record<string, unknown>> } }>("select public.search_public_catalog() as result"));
      expect(result.rows[0].result.items).toHaveLength(1);
      expect(result.rows[0].result.items[0]).toMatchObject({ title: "RBAC Updated", available_copies: 1 });
      for (const field of ["borrower_name", "borrower_contact", "borrowed_by", "created_by", "is_label_printed"]) {
        expect(result.rows[0].result.items[0]).not.toHaveProperty(field);
      }
    }
    await expect(asUser(null, () => db.query("select public.update_user_access($1, 'admin', true)", [ids.member]))).rejects.toThrow(/permission denied/);
  });

  it("limits profile visibility and prevents direct role escalation including self-editing", async () => {
    expect((await asUser(ids.admin, () => db.query("select * from public.profiles"))).rows).toHaveLength(5);
    for (const id of [ids.staff, ids.member]) {
      const profiles = await asUser(id, () => db.query<{ id: string }>("select * from public.profiles"));
      expect(profiles.rows.map((row) => row.id)).toEqual([id]);
      await expect(asUser(id, () => db.query("update public.profiles set role = 'admin' where id = $1", [id]))).rejects.toThrow(/permission denied/);
      await expect(asUser(id, () => db.query("select public.update_user_access($1, 'admin', true)", [id]))).rejects.toThrow(/admin/);
    }
    await expect(asUser(ids.admin, () => db.query("update public.profiles set role = 'admin' where id = $1", [ids.member]))).rejects.toThrow(/permission denied/);
  });

  it("protects private implementations even if schema usage is accidentally granted", async () => {
    await db.exec("grant usage on schema private to authenticated");
    try {
      for (const id of [ids.admin, ids.staff, ids.member]) {
        await expect(asUser(id, () => db.query("select private.mark_labels_printed_impl($1::uuid[])", [[copyId]]))).rejects.toThrow(/permission denied/);
        await expect(asUser(id, () => db.query("select private.update_book_copy_impl($1, $2, 'baik', 'tersedia')", [copyId, rackId]))).rejects.toThrow(/permission denied/);
      }
    } finally { await db.exec("revoke usage on schema private from authenticated"); }
  });

  it("changes roles through an admin-only RPC and immediately respects revocation", async () => {
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'staff', true)", [ids.member]));
    expect((await asUser(ids.member, () => db.query("select * from public.books"))).rows).toHaveLength(1);
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'member', true)", [ids.member]));
    expect((await asUser(ids.member, () => db.query("select * from public.books"))).rows).toHaveLength(0);
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'staff', false)", [ids.staff]));
    await expect(asUser(ids.staff, () => db.query("select public.return_copy($1)", [loanId]))).rejects.toThrow(/tidak aktif/);
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'staff', true)", [ids.staff]));
  });

  it("rejects self-lockout, null inputs, missing accounts and invalid roles", async () => {
    for (const [role, active] of [["staff", true], ["admin", false]]) {
      await expect(asUser(ids.admin, () => db.query("select public.update_user_access($1, $2::public.staff_role, $3)", [ids.admin, role, active]))).rejects.toThrow(/akun sendiri/);
    }
    await expect(asUser(ids.admin, () => db.query("select public.update_user_access($1, null, true)", [ids.member]))).rejects.toThrow(/tidak valid/);
    await expect(asUser(ids.admin, () => db.query("select public.update_user_access($1, 'member', true)", [ids.missing]))).rejects.toThrow(/tidak ditemukan/);
    await expect(asUser(ids.admin, () => db.query("select public.update_user_access($1, 'owner', true)", [ids.member]))).rejects.toThrow(/invalid input/);
  });

  it("allows managing another administrator without removing the caller's access", async () => {
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'admin', true)", [ids.secondAdmin]));
    await asUser(ids.admin, () => db.query("select public.update_user_access($1, 'member', false)", [ids.secondAdmin]));
    const count = await db.query<{ total: number }>("select count(*)::integer as total from public.profiles where role = 'admin' and is_active");
    expect(count.rows[0].total).toBe(1);
  });

  it("persists SLiMS provenance through the inventory RPC", async () => {
    const created = await asUser(ids.admin, () => db.query<{ book_id: string }>(
      `select * from public.create_book_with_copies(
        null, '9780306406157', 'SLiMS test title', null, null, null, null,
        (select id from public.categories where code = 'UMU'), $1, 'baik', 1, false, 'slims'
      )`, [rackId],
    ));
    const result = await asUser(ids.admin, () => db.query(
      "select metadata_source, is_manual_entry from public.books where id = $1", [created.rows[0].book_id],
    ));
    expect(result.rows).toEqual([{ metadata_source: "slims", is_manual_entry: false }]);
  });
});
