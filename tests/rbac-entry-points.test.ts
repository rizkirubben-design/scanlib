import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { GET as lookup } from "@/app/api/lookup/route";
import { GET as slimsSearch } from "@/app/api/slims/search/route";
import { GET as similar } from "@/app/api/similar-books/route";
import { GET as barcode } from "@/app/api/barcode/route";
import { GET as circulation } from "@/app/api/circulation/route";
import { POST as pdf } from "@/app/api/labels/pdf/route";
import { GET as callback } from "@/app/auth/callback/route";
import { revalidatePath } from "next/cache";
import { createInventoryAction, updateBookAction, deleteBookAction, deleteCopyAction, updateCopyAction, markLabelsPrintedAction, updateSettingsAction, addCategoryAction, addRackAction, toggleReferenceAction } from "@/app/actions/inventory";
import { borrowCopyAction, returnCopyAction } from "@/app/actions/circulation";
import { createAccountAction, updateUserAccessAction } from "@/app/actions/accounts";
import { createAuthAdminClient } from "@/lib/supabase/admin";
import { loginAction } from "@/app/(auth)/login/actions";
import { updatePassword } from "@/app/(app)/reset-password/actions";
import { getCirculationCopy } from "@/lib/data/circulation";
import { findLocalBookByIsbn, findLocalBooksByIsbn } from "@/lib/data/inventory";
import { searchByTitle } from "@/lib/books/title-search";
import { lookupExternalBook } from "@/lib/books/providers";
import type { BookLookup, UserRole } from "@/lib/domain";

vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAuthAdminClient: vi.fn() }));
vi.mock("@/lib/data/inventory", () => ({
  findLocalBookByIsbn: vi.fn(), findLocalBooksByIsbn: vi.fn(), findLocalCopyByCode: vi.fn(), findSimilarBooks: vi.fn(),
  getLabelsByIds: vi.fn(), getLibrarySettings: vi.fn(),
}));
vi.mock("@/lib/data/circulation", () => ({ getCirculationCopy: vi.fn() }));
vi.mock("@/lib/books/providers", () => ({ lookupExternalBook: vi.fn() }));
vi.mock("@/lib/books/title-search", () => ({ searchByTitle: vi.fn() }));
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
  { name: "SLiMS title search", call: () => slimsSearch(new NextRequest("http://localhost/api/slims/search?title=Book")) },
  { name: "lookup", call: () => lookup(new NextRequest("http://localhost/api/lookup?code=9780306406157")) },
  { name: "similar", call: () => similar(new NextRequest("http://localhost/api/similar-books?title=Book")) },
  { name: "barcode", call: () => barcode(new NextRequest("http://localhost/api/barcode?value=UMU-26-0001")) },
  { name: "pdf", call: () => pdf(new NextRequest("http://localhost/api/labels/pdf", { method: "POST", body: "{}" })) },
];
const adminActions = [
  { name: "create", call: () => createInventoryAction({}) },
  { name: "copy", call: () => updateCopyAction({}) },
  { name: "edit book", call: () => updateBookAction({}) },
  { name: "delete book", call: () => deleteBookAction({}) },
  { name: "delete copy", call: () => deleteCopyAction({}) },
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
      expect(searchByTitle).not.toHaveBeenCalled();
      expect(findLocalBooksByIsbn).not.toHaveBeenCalled();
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

  it("does not treat an unavailable inventory database as a missing ISBN", async () => {
    session("admin");
    vi.mocked(findLocalBookByIsbn).mockRejectedValueOnce(new Error("offline"));
    const response = await lookup(new NextRequest("http://localhost/api/lookup?code=0-306-40615-2"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ isbn13: "9780306406157" });
    expect(lookupExternalBook).not.toHaveBeenCalled();
  });

  const slimsCatalog = { id: "fallback-1111111111111111", label: "SLiMS UNIMED (cadangan)" } as const;
  const catalogs = [slimsCatalog];

  it("validates title search before calling SLiMS and distinguishes errors from an empty page", async () => {
    session("admin");
    const request = (params: string) => new NextRequest(`http://localhost/api/slims/search?${params}`);
    for (const params of ["title=x", "title=Fisika&page=-1", "title=Fisika&page=1.5", "title=Fisika&catalog=https%3A%2F%2Fexample.org"]) {
      expect((await slimsSearch(request(params))).status).toBe(400);
    }
    expect(searchByTitle).not.toHaveBeenCalled();
    vi.mocked(searchByTitle).mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(null).mockResolvedValueOnce({ items: [], page: 1, hasNext: false, catalog: slimsCatalog, catalogs });
    expect((await slimsSearch(request("title=Fisika"))).status).toBe(503);
    expect((await slimsSearch(request("title=Fisika"))).status).toBe(503);
    const empty = await slimsSearch(request("title=Fisika"));
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({ items: [] });
    expect(findLocalBooksByIsbn).not.toHaveBeenCalled();
  });

  it("reuses local records on a SLiMS title page without dropping ISBN-less titles", async () => {
    session("admin");
    const remote: BookLookup = { kind: "book", source: "slims", isbn13: "9780306406157", title: "Remote title",
      authors: [], publisher: null, publishYear: null, coverUrl: null, categoryId: null, localBookId: null };
    const noIsbn = { ...remote, title: "Unnumbered title", isbn13: null };
    const local: BookLookup = { ...remote, source: "local", localBookId: "existing", title: "Local title" };
    vi.mocked(searchByTitle).mockResolvedValueOnce({ items: [remote, noIsbn], page: 2, hasNext: false, catalog: slimsCatalog, catalogs });
    vi.mocked(findLocalBooksByIsbn).mockResolvedValueOnce([local]);
    const req = new NextRequest(`http://localhost/api/slims/search?title=title&page=2&catalog=${slimsCatalog.id}`);
    const res = await slimsSearch(req);
    expect(await res.json()).toEqual({ items: [local, noIsbn], page: 2, hasNext: false, catalog: slimsCatalog, catalogs });
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(searchByTitle).toHaveBeenCalledWith("title", 2, req.signal, slimsCatalog.id);
    expect(findLocalBooksByIsbn).toHaveBeenCalledWith([remote.isbn13]);
  });

  it.each(["9780306406157", null])("passes SLiMS metadata to the inventory RPC (ISBN: %s)", async (isbn13) => {
    const client = session("admin");
    client.rpc.mockResolvedValueOnce({ error: null, data: [{ book_id: "book", copy_id: "copy", copy_code: "UMU-26-0001" }] });
    const result = await createInventoryAction({
      existingBookId: null, isbn13, title: "SLiMS title", author: null,
      publisher: null, publishYear: null, coverUrl: "https://library.example.org/slims/images/docs/book.jpg",
      categoryId: "40000000-0000-4000-8000-000000000001", rackLocationId: "40000000-0000-4000-8000-000000000002",
      condition: "baik", quantity: 1, isManualEntry: false, metadataSource: "slims",
    });
    expect(result).toMatchObject({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith("create_book_with_copies", expect.objectContaining({
      p_metadata_source: "slims", p_is_manual_entry: false, p_isbn_13: isbn13,
    }));
  });

  it("normalizes edited ISBNs and sends only editable metadata for the intended book", async () => {
    const client = session("admin");
    const input = {
      bookId: "40000000-0000-4000-8000-000000000001", categoryId: "40000000-0000-4000-8000-000000000002",
      title: "  Reviewed edition  ", isbn13: "0-306-40615-2", author: null, publisher: null, publishYear: 2017,
    };
    for (const invalid of [{ title: "  " }, { isbn13: "9780306406158" }, { publishYear: 99 }, { bookId: "bad" }]) {
      expect(await updateBookAction({ ...input, ...invalid })).toMatchObject({ ok: false });
    }
    expect(client.rpc).not.toHaveBeenCalled();
    expect(await updateBookAction({ ...input, metadataSource: "google_books", copyCode: "irrelevant" })).toMatchObject({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith("update_book_metadata", {
      p_book_id: input.bookId, p_category_id: input.categoryId, p_title: "Reviewed edition", p_isbn_13: "9780306406157",
      p_author: null, p_publisher: null, p_publish_year: 2017,
    });
    for (const path of [`/catalog/${input.bookId}`, "/catalog", "/opac", "/labels", "/circulation"]) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("targets one copy, surfaces deletion refusals and redirects only after deleting an empty title", async () => {
    const client = session("admin");
    const bookId = "40000000-0000-4000-8000-000000000001", copyId = "40000000-0000-4000-8000-000000000002";
    expect(await deleteCopyAction({ bookId })).toMatchObject({ ok: false });
    expect(await deleteBookAction({ bookId: "invalid" })).toMatchObject({ ok: false });
    expect(client.rpc).not.toHaveBeenCalled();
    client.rpc.mockResolvedValueOnce({ error: { message: "Judul masih memiliki eksemplar." } });
    expect(await deleteBookAction({ bookId })).toEqual({ ok: false, message: "Judul masih memiliki eksemplar." });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(await deleteCopyAction({ bookId, copyId })).toMatchObject({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith("delete_book_copy", { p_book_id: bookId, p_copy_id: copyId });
    expect(revalidatePath).toHaveBeenCalledWith(`/catalog/${bookId}`);
    await expect(deleteBookAction({ bookId })).rejects.toThrow("redirect:/catalog?deleted=book");
    expect(client.rpc).toHaveBeenLastCalledWith("delete_empty_book", { p_book_id: bookId });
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

  it("only lets active admins provision accounts, even with a valid payload", async () => {
    const form = new FormData();
    form.set("fullName", "New Member");
    form.set("email", "member@example.com");
    form.set("password", "local-pass123");
    form.set("confirmation", "local-pass123");
    for (const [role, isActive, redirect] of [
      ["staff", true, "/circulation?access=denied"],
      ["member", true, "/opac?access=denied"],
      [null, true, "/login"],
      ["admin", false, "/login"],
    ] as const) {
      session(role, isActive);
      await expect(createAccountAction(form)).rejects.toThrow(`redirect:${redirect}`);
    }
    expect(createAuthAdminClient).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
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
