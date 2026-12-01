import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/auth";
import { getAccountCreationDisabledReason } from "@/lib/supabase/admin";
import { createAccountAction } from "@/app/actions/accounts";

const mocks = vi.hoisted(() => ({ createUser: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({ auth: { admin: { createUser: mocks.createUser } } })),
}));
vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/env")>(),
  getSupabaseEnv: () => ({ url: "https://example.supabase.co", publishableKey: "sb_publishable_test_only" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const secretKey = "sb_secret_test_only";
const input = {
  fullName: "  Anggota Baru  ",
  email: "  New.Member@EXAMPLE.COM  ",
  password: " local-pass123 ",
  confirmation: " local-pass123 ",
};

function accountForm(overrides: Record<string, string | undefined> = {}) {
  const fields = new FormData();
  for (const [key, value] of Object.entries({ ...input, ...overrides })) {
    if (value !== undefined) fields.set(key, value);
  }
  return fields;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createUser.mockReset();
  vi.stubEnv("SCANLIB_DEMO_MODE", "false");
  vi.stubEnv("SUPABASE_SECRET_KEY", secretKey);
});
afterEach(() => vi.unstubAllEnvs());

describe("account creation", () => {
  it("uses only the validated fields with a separate, stateless Auth Admin client", async () => {
    mocks.createUser.mockResolvedValue({ data: { user: { id: "new-user" } }, error: null });
    expect(await createAccountAction(accountForm({ role: "admin", isActive: "false" }))).toEqual({ ok: true });
    expect(requirePermission).toHaveBeenCalledWith("accounts:manage");
    expect(createClient).toHaveBeenCalledWith("https://example.supabase.co", secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    expect(mocks.createUser).toHaveBeenCalledWith({
      email: "new.member@example.com",
      password: input.password,
      email_confirm: true,
      user_metadata: { full_name: "Anggota Baru" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it.each([
    { fullName: "   " }, { fullName: "x".repeat(101) }, { email: "not-an-email" },
    { password: "short", confirmation: "short" }, { password: "        ", confirmation: "        " },
    { password: "é".repeat(37), confirmation: "é".repeat(37) }, { confirmation: "different" },
  ])("rejects invalid input before creating the privileged client (%#)", async (invalid) => {
    expect(await createAccountAction(accountForm(invalid))).toMatchObject({ ok: false, message: expect.any(String) });
    expect(createClient).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects calls without form data", async () => {
    expect(await createAccountAction(input as unknown as FormData)).toEqual({ ok: false, message: "Data akun tidak valid." });
    expect(createClient).not.toHaveBeenCalled();
  });

  it.each([undefined, "sb_publishable_test_only", "sb_secret_"])("does not enable account creation with a missing or invalid secret (%#)", async (key) => {
    vi.stubEnv("SUPABASE_SECRET_KEY", key);
    expect(await createAccountAction(accountForm())).toEqual({ ok: false, message: getAccountCreationDisabledReason() });
    expect(getAccountCreationDisabledReason()).toContain("SUPABASE_SECRET_KEY");
    expect(createClient).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("does not create accounts in demo mode even if the project and secret are configured", async () => {
    vi.stubEnv("SCANLIB_DEMO_MODE", "true");
    expect(await createAccountAction(accountForm())).toEqual({ ok: false, message: "Mode pratinjau tidak dapat menambahkan akun." });
    expect(createClient).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["email_exists", "user_already_exists"])("returns an actionable duplicate-email error (%s)", async (code) => {
    mocks.createUser.mockResolvedValue({ error: { code } });
    expect(await createAccountAction(accountForm())).toEqual({ ok: false, message: "Email ini sudah terdaftar." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("explains a password rejected by the Supabase project policy", async () => {
    mocks.createUser.mockResolvedValue({ error: { code: "weak_password" } });
    expect(await createAccountAction(accountForm())).toMatchObject({ ok: false, message: expect.stringContaining("Gunakan kata sandi yang lebih kuat.") });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("handles backend failures without returning Auth error details", async () => {
    const error = new Error("raw upstream details");
    mocks.createUser.mockRejectedValueOnce(error).mockResolvedValueOnce({ error }).mockResolvedValueOnce({ data: { user: null } });
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(await createAccountAction(accountForm())).toEqual({ ok: false, message: "Akun belum dapat ditambahkan. Coba lagi nanti." });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
