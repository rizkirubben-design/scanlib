import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentStaff, getCurrentUser, getApiAccess, requirePermission, getUserFromClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/env";
import { redirect } from "next/navigation";

vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("next/headers", () => ({ cookies: vi.fn().mockResolvedValue({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("@/lib/env", () => ({ isDemoMode: vi.fn().mockReturnValue(false) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

function mockSession(role: unknown = "staff", isActive = true, hasProfile = true) {
  const single = vi.fn().mockResolvedValue({
    data: hasProfile ? { id: "user-id", full_name: "Pengguna", role, is_active: isActive } : null,
    error: hasProfile ? null : { message: "missing" },
  });
  const client = {
    auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: "user-id", email: "user@example.com", user_metadata: { role: "admin" } } }, error: null }) },
    from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ single }) }) }),
  };
  vi.mocked(createClient).mockResolvedValue(client as unknown as NonNullable<Awaited<ReturnType<typeof createClient>>>);
  return client;
}

beforeEach(() => { vi.clearAllMocks(); vi.mocked(isDemoMode).mockReturnValue(false); });

describe("database-backed authorization", () => {
  it("ignores editable metadata and reads roles from profiles", async () => {
    const client = mockSession("member");
    expect(await getCurrentUser()).toMatchObject({ role: "member" });
    expect(await getCurrentStaff()).toBeNull();
    expect(await getUserFromClient(client as unknown as NonNullable<Awaited<ReturnType<typeof createClient>>>)).toMatchObject({ role: "member" });
  });

  it.each(["owner", "", null, undefined])("never promotes unknown role %j to staff", async (role) => {
    mockSession(role === undefined ? null : role);
    expect(await getCurrentUser()).toBeNull();
    expect(await getApiAccess("catalog:read")).toMatchObject({ status: 401 });
  });

  it("rejects inactive, missing, and unauthenticated sessions", async () => {
    const client = mockSession("admin", false);
    expect(await getCurrentUser()).toBeNull();
    mockSession("admin", true, false);
    expect(await getCurrentUser()).toBeNull();
    client.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "", email: "", user_metadata: { role: "admin" } } }, error: null });
    vi.mocked(createClient).mockResolvedValue(client as unknown as NonNullable<Awaited<ReturnType<typeof createClient>>>);
    expect(await getCurrentUser()).toBeNull();
    vi.mocked(createClient).mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
  });

  it("returns 403 for authenticated callers without permission and 401 without a session", async () => {
    mockSession("staff");
    expect(await getApiAccess("circulation:manage")).toMatchObject({ status: 200 });
    expect(await getApiAccess("inventory:write")).toEqual({ status: 403, user: null });
    mockSession("member");
    expect(await getApiAccess("circulation:manage")).toEqual({ status: 403, user: null });
    vi.mocked(createClient).mockResolvedValue(null);
    expect(await getApiAccess("labels:manage")).toEqual({ status: 401, user: null });
  });

  it("redirects denied pages to a safe role home and never loops members into management", async () => {
    mockSession("member");
    await expect(requirePermission("catalog:read")).rejects.toThrow("redirect:/opac?access=denied");
    mockSession("staff");
    await expect(requirePermission("settings:manage")).rejects.toThrow("redirect:/circulation?access=denied");
    vi.mocked(createClient).mockResolvedValue(null);
    await expect(requirePermission("dashboard:read")).rejects.toThrow("redirect:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("rechecks changed roles and deactivation on subsequent requests", async () => {
    mockSession("admin");
    expect(await getApiAccess("accounts:manage")).toMatchObject({ status: 200 });
    mockSession("member");
    expect(await getApiAccess("accounts:manage")).toMatchObject({ status: 403 });
    mockSession("admin", false);
    expect(await getApiAccess("accounts:manage")).toMatchObject({ status: 401 });
  });
});
