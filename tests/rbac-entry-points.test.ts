import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { GET as lookup } from "@/app/api/lookup/route";
import { GET as similar } from "@/app/api/similar-books/route";
import { GET as barcode } from "@/app/api/barcode/route";
import { GET as circulation } from "@/app/api/circulation/route";
import { POST as pdf } from "@/app/api/labels/pdf/route";
import { GET as callback } from "@/app/auth/callback/route";
import { createInventoryAction, updateCopyAction, markLabelsPrintedAction, updateSettingsAction, addCategoryAction, addRackAction, toggleReferenceAction } from "@/app/actions/inventory";
import { borrowCopyAction, returnCopyAction } from "@/app/actions/circulation";
import { updateUserAccessAction } from "@/app/actions/accounts";
import { loginAction } from "@/app/(auth)/login/actions";
import { updatePassword } from "@/app/(app)/reset-password/actions";
import { getCirculationCopy } from "@/lib/data/circulation";
import { findLocalBookByIsbn } from "@/lib/data/inventory";
import { lookupExternalBook } from "@/lib/books/providers";
import type { BookLookup, UserRole } from "@/lib/domain";

vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/data/inventory", () => ({
  findLocalBookByIsbn: vi.fn(), findLocalCopyByCode: vi.fn(), findSimilarBooks: vi.fn(),
  getLabelsByIds: vi.fn(), getLibrarySettings: vi.fn(),
}));
vi.mock("@/lib/data/circulation", () => ({ getCirculationCopy: vi.fn() }));
vi.mock("@/lib/books/providers", () => ({ lookupExternalBook: vi.fn() }));
vi.mock("@/lib/labels/pdf", () => ({ createLabelPdf: vi.fn() }));
vi.mock("@/lib/labels/barcode", () => ({ renderBarcodePng: vi.fn() }));

function session(role: UserRole | null, isActive = true) {
  const client = {
    auth: {
      getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: role ? "40000000-0000-4000-8000-000000000001" : "", email: "user@example.com" } }, error: null }),
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      updateUser: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: { id: "40000000-0000-4000-8000-000000000001", full_name: "User", role, is_active: isActive }, error: null }) }) }) }),
    rpc: vi.fn().mockResolvedValue({ error: null }),
  };
  vi.mocked(createClient).mockResolvedValue(client as unknown as NonNullable<Awaited<ReturnType<typeof createClient>>>);
  return client;
}

const inventoryApis = [
  { name: "lookup", call: () => lookup(new NextRequest("http://localhost/api/lookup?code=9780306406157")) },
  { name: "similar", call: () => similar(new NextRequest("http://localhost/api/similar-books?title=Book")) },
  { name: "barcode", call: () => barcode(new NextRequest("http://localhost/api/barcode?value=UMU-26-0001")) },
  { name: "pdf", call: () => pdf(new NextRequest("http://localhost/api/labels/pdf", { method: "POST", body: "{}" })) },
];
const adminActions = [
  { name: "create", call: () => createInventoryAction({}) },
  { name: "copy", call: () => updateCopyAction({}) },
  { name: "labels", call: () => markLabelsPrintedAction({}) },
  { name: "settings", call: () => updateSettingsAction({}) },
  { name: "category", call: () => addCategoryAction({}) },
  { name: "rack", call: () => addRackAction({}) },
  { name: "reference", call: () => toggleReferenceAction({ type: "rack", id: "invalid", active: true }) },
  { name: "accounts", call: () => updateUserAccessAction({}) },
];

beforeEach(() => vi.clearAllMocks());

describe("direct API and Server Action access", () => {
  it.each(inventoryApis)("$name returns 403 for staff/member and 401 for anonymous without reading data", async ({ call }) => {
    for (const role of ["staff", "member", null] as const) {
      session(role);
      const response = await call();
      expect(response.status).toBe(role ? 403 : 401);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(findLocalBookByIsbn).not.toHaveBeenCalled();
      expect(lookupExternalBook).not.toHaveBeenCalled();
    }
  });

  it("uses the local record before looking up an ISBN externally", async () => {
    session("admin");
    const existing = {
      kind: "book", source: "local", metadataSource: "slims", localBookId: "existing", categoryId: "category",
      isbn13: "9780306406157", title: "Existing title", authors: [], publisher: null, publishYear: null, coverUrl: null,
    } satisfies BookLookup;
    vi.mocked(findLocalBookByIsbn).mockResolvedValueOnce(existing);
    const response = await lookup(new NextRequest("http://localhost/api/lookup?code=0-306-40615-2"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(existing);
    expect(lookupExternalBook).not.toHaveBeenCalled();
  });

  it("accepts SLiMS metadata and passes the source to the inventory RPC", async () => {
    const client = session("admin");
    client.rpc.mockResolvedValueOnce({ error: null, data: [{ book_id: "book", copy_id: "copy", copy_code: "UMU-26-0001" }] });
    const result = await createInventoryAction({
      existingBookId: null, isbn13: "9780306406157", title: "SLiMS title", author: null,
      publisher: null, publishYear: null, coverUrl: "https://library.example.org/slims/images/docs/book.jpg",
      categoryId: "40000000-0000-4000-8000-000000000001", rackLocationId: "40000000-0000-4000-8000-000000000002",
      condition: "baik", quantity: 1, isManualEntry: false, metadataSource: "slims",
    });
    expect(result).toMatchObject({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith("create_book_with_copies", expect.objectContaining({
      p_metadata_source: "slims", p_is_manual_entry: false,
    }));
  });

  it("circulation returns 403 for member and only looks up copies for admin/staff", async () => {
    session("member");
    expect((await circulation(new NextRequest("http://localhost/api/circulation?code=UMU-26-0001"))).status).toBe(403);
    expect(getCirculationCopy).not.toHaveBeenCalled();
    for (const role of ["staff", "admin"] as const) {
      session(role);
      vi.mocked(getCirculationCopy).mockResolvedValue(null);
      expect((await circulation(new NextRequest("http://localhost/api/circulation?code=UMU-26-0001"))).status).toBe(404);
      expect(getCirculationCopy).toHaveBeenCalledWith("UMU-26-0001");
    }
  });

  it.each(adminActions)("$name checks permission before validation or mutation", async ({ call }) => {
    for (const role of ["staff", "member", null] as const) {
      const client = session(role);
      await expect(call()).rejects.toThrow(`redirect:${role === "staff" ? "/circulation?access=denied" : role === "member" ? "/opac?access=denied" : "/login"}`);
      expect(client.rpc).not.toHaveBeenCalled();
    }
  });

  it("members cannot directly borrow or return even with a valid payload", async () => {
    const client = session("member");
    await expect(borrowCopyAction({ copyCode: "UMU-26-0001", borrowerName: "Reader", borrowerContact: "reader@example.com" })).rejects.toThrow("redirect:/opac?access=denied");
    await expect(returnCopyAction({ loanId: "40000000-0000-4000-8000-000000000001" })).rejects.toThrow("redirect:/opac?access=denied");
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("admin role updates validate input, reject self-lockout and use the checked RPC", async () => {
    const client = session("admin");
    expect(await updateUserAccessAction({ role: "owner" })).toMatchObject({ ok: false });
    expect(await updateUserAccessAction({ userId: "40000000-0000-4000-8000-000000000001", role: "staff", isActive: true })).toMatchObject({ ok: false });
    expect(client.rpc).not.toHaveBeenCalled();
    expect(await updateUserAccessAction({ userId: "40000000-0000-4000-8000-000000000002", role: "member", isActive: false })).toEqual({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith("update_user_access", { p_user_id: "40000000-0000-4000-8000-000000000002", p_role: "member", p_is_active: false });
  });
});

describe("role-aware auth entry points", () => {
  it.each(["admin", "staff", "member"] as const)("logs in %s to the role home while preserving authorized password recovery", async (role) => {
    session(role);
    const form = new FormData();
    form.set("email", "user@example.com"); form.set("password", "password123"); form.set("next", "/settings");
    await expect(loginAction({ message: "" }, form)).rejects.toThrow(`redirect:${role === "admin" ? "/settings" : role === "staff" ? "/circulation" : "/opac"}`);
    const response = await callback(new NextRequest("http://localhost/auth/callback?code=valid&next=/reset-password"));
    expect(response.headers.get("location")).toBe("http://localhost/reset-password");
  });

  it("signs out inactive users on login/callback rather than creating redirect loops", async () => {
    const client = session("admin", false);
    const form = new FormData(); form.set("email", "user@example.com"); form.set("password", "password123");
    expect(await loginAction({ message: "" }, form)).toMatchObject({ message: expect.stringContaining("belum aktif") });
    expect(client.auth.signOut).toHaveBeenCalled();
    const response = await callback(new NextRequest("http://localhost/auth/callback?code=valid"));
    expect(response.headers.get("location")).toBe("http://localhost/login?auth=inactive");
  });

  it("lets members reset their own password without granting staff access", async () => {
    const client = session("member");
    const form = new FormData(); form.set("password", "newpassword123"); form.set("confirmation", "newpassword123");
    await expect(updatePassword({ message: "" }, form)).rejects.toThrow("redirect:/login?reset=success");
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password: "newpassword123" });
    expect(client.auth.signOut).toHaveBeenCalled();
  });
});
