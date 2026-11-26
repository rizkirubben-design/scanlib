import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Supabase build-time key safety", () => {
  it.each([undefined, "", "sb_publishable_test_only"])("loads Next.js config with a missing or publishable key %#", async (key) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
    vi.resetModules();
    const { default: config } = await import("../next.config");
    expect(config.poweredByHeader).toBe(false);
  });

  it.each([
    "sb_secret_test_only",
    "service_role",
    "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test",
    "arbitrary-key",
  ])("blocks non-publishable key %# before Next.js compiles public variables", async (key) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
    vi.resetModules();
    await expect(import("../next.config")).rejects.toThrow(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key",
    );
  });

  it("never includes the rejected key in the error message", async () => {
    const key = "sb_secret_test_only_do_not_log";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
    vi.resetModules();
    await expect(import("../next.config")).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(key) }),
    );
  });
});
