import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CirculationWorkbench } from "@/features/circulation/circulation-workbench";
import { borrowCopyAction, returnCopyAction } from "@/app/actions/circulation";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/circulation", () => ({ borrowCopyAction: vi.fn(), returnCopyAction: vi.fn() }));

const settings = {
  libraryName: "Perpustakaan", labelPrefix: "LIB", codeUsesCategory: true,
  defaultLabelFormat: "qr" as const, defaultLabelLayout: "a4_grid" as const,
  defaultLoanDays: 7, maxBooksPerBorrower: 2, timezone: "Asia/Jakarta",
};
const copy = {
  kind: "copy", source: "local", copyId: "copy-id", bookId: "book-id", copyCode: "UMU-26-0001",
  title: "Buku Uji", rackCode: "A1", condition: "baik", status: "tersedia",
};
const loan = {
  id: "30000000-0000-4000-8000-000000000001", copy_id: "copy-id", copy_code: "UMU-26-0001", book_id: "book-id", title: "Buku Uji",
  borrower_name: "Pembaca", borrower_contact: "reader@example.com", borrowed_at: "2026-11-01T10:00:00Z",
  due_date: "2026-11-08T10:00:00Z", returned_at: null, status: "terlambat",
};

function respond(data: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => data }));
}
async function scan() {
  fireEvent.change(screen.getByLabelText("Kode eksemplar"), { target: { value: copy.copyCode } });
  fireEvent.submit(screen.getByLabelText("Kode eksemplar").closest("form")!);
  await screen.findByRole("heading", { name: "Buku Uji" });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("circulation workbench", () => {
  it("checks the scanned copy then borrows with borrower details", async () => {
    respond({ copy, loan: null });
    vi.mocked(borrowCopyAction).mockResolvedValue({ ok: true });
    render(<CirculationWorkbench settings={settings} initialCode="" />);
    await scan();
    fireEvent.change(screen.getByLabelText("Nama peminjam"), { target: { value: "Pembaca" } });
    fireEvent.change(screen.getByLabelText("Kontak peminjam"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi peminjaman" }));
    await waitFor(() => expect(borrowCopyAction).toHaveBeenCalledWith({ copyCode: copy.copyCode, borrowerName: "Pembaca", borrowerContact: "reader@example.com" }));
    await screen.findByText(/berhasil dipinjam/);
  });

  it("shows an overdue borrower and confirms return with the expected loan ID", async () => {
    respond({ copy: { ...copy, status: "dipinjam" }, loan });
    vi.mocked(returnCopyAction).mockResolvedValue({ ok: true });
    render(<CirculationWorkbench settings={settings} initialCode="" />);
    await scan();
    expect(screen.getByText("Terlambat")).toBeVisible();
    expect(screen.getByText("reader@example.com")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi pengembalian" }));
    await waitFor(() => expect(returnCopyAction).toHaveBeenCalledWith({ loanId: loan.id }));
    await screen.findByText(/berhasil dikembalikan/);
  });

  it("shows policy failures without reporting success", async () => {
    respond({ copy, loan: null });
    vi.mocked(borrowCopyAction).mockResolvedValue({ ok: false, message: "Batas buku aktif sudah tercapai." });
    render(<CirculationWorkbench settings={settings} initialCode="" />);
    await scan();
    fireEvent.submit(screen.getByLabelText("Nama peminjam").closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Batas buku aktif");
    expect(screen.queryByText(/berhasil dipinjam/)).not.toBeInTheDocument();
  });

  it("rejects ISBN input locally and explains missing internal labels", async () => {
    respond({ message: "Kode eksemplar belum terdaftar." }, 404);
    render(<CirculationWorkbench settings={settings} initialCode="9780306406157" />);
    fireEvent.submit(screen.getByLabelText("Kode eksemplar").closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("bukan ISBN");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Kode eksemplar"), { target: { value: copy.copyCode } });
    fireEvent.submit(screen.getByLabelText("Kode eksemplar").closest("form")!);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("belum terdaftar"));
  });

  it("does not offer loans for lost or heavily damaged copies", async () => {
    respond({ copy: { ...copy, status: "hilang" }, loan: null });
    render(<CirculationWorkbench settings={settings} initialCode="" />);
    await scan();
    expect(screen.queryByRole("button", { name: "Konfirmasi peminjaman" })).not.toBeInTheDocument();
    expect(screen.getByText(/ditandai hilang/)).toBeVisible();
  });
});
