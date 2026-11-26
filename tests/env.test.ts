import { afterEach, describe, expect, it, vi } from "vitest";

const supabaseUrl = "https://example.supabase.co";
const publishableKey = "sb_publishable_test_only";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function readSupabaseEnv(key: string | undefined, url: string | undefined) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
  vi.resetModules();
  const { getSupabaseEnv } = await import("@/lib/env");
  return getSupabaseEnv();
}

describe("public Supabase configuration", () => {
  it("accepts a publishable key for user-scoped clients", async () => {
    expect(await readSupabaseEnv(publishableKey, supabaseUrl)).toEqual({ url: supabaseUrl, publishableKey });
  });

  it.each([
    { key: undefined, url: supabaseUrl },
    { key: "", url: supabaseUrl },
    { key: publishableKey, url: undefined },
    { key: publishableKey, url: "not-a-url" },
  ])("returns null for missing or invalid configuration %#", async ({ key, url }) => {
    expect(await readSupabaseEnv(key, url)).toBeNull();
  });

  it.each([
    "sb_secret_test_only",
    "service_role",
    "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test",
    "arbitrary-key",
  ])("rejects non-publishable key %# instead of creating a privileged client", async (key) => {
    expect(await readSupabaseEnv(key, supabaseUrl)).toBeNull();
  });
});
