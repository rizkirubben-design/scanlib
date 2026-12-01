import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// Only the Supabase Auth schema is simulated. Inventory tables, RLS and RPCs come
// from the same migrations as production. The database is always in memory.
export async function openInventoryTestDb(beforeMigration?: (db: PGlite, file: string) => Promise<void>) {
  const db = new PGlite({ extensions: { pg_trgm, pgcrypto } });
  try {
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
    const dir = join(process.cwd(), "supabase", "migrations");
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
      await beforeMigration?.(db, file);
      await db.exec(readFileSync(join(dir, file), "utf8"));
    }
    return db;
  } catch (err) {
    await db.close();
    throw err;
  }
}
