import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookDetailPage from "@/app/(app)/catalog/[id]/page";
import { requirePermission } from "@/lib/auth";
import { getBookDetail } from "@/lib/data/inventory";
import type { BookDetail } from "@/lib/domain";
import { BookMetadataControls } from "@/features/catalog/book-metadata-controls";
import { DeleteInventoryButton } from "@/features/catalog/delete-inventory-button";
import { updateBookAction, deleteBookAction, deleteCopyAction } from "@/app/actions/inventory";

vi.mock("@/app/actions/inventory", () => ({ updateBookAction: vi.fn(), deleteBookAction: vi.fn(), deleteCopyAction: vi.fn() }));

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/features/catalog/add-copies-form", () => ({ AddCopiesForm: () => <button>Tambah eksemplar</button> }));
vi.mock("@/features/catalog/copy-controls", () => ({ CopyControls: () => <button>Simpan perubahan eksemplar</button> }));
vi.mock("@/lib/data/inventory", () => ({ getBookDetail: vi.fn(async () => book), getRackLocations: vi.fn(async () => []), getCategories: vi.fn(async () => []) }));

const book: BookDetail = {
  id: "book-id", isbn13: null, title: "Buku Uji", author: "Penulis", publisher: null,
  publishYear: null, coverUrl: null, categoryId: "category-id", categoryCode: "UMU", categoryName: "Umum",
  isManualEntry: true, metadataSource: "manual", createdAt: "2026-11-25T10:00:00Z",
  copies: [{ id: "copy-id", copyCode: "UMU-26-0001", rackId: "rack-id", rackCode: "A1", condition: "rusak_ringan",
    status: "tersedia", hasLoanHistory: false, isLabelPrinted: false, labelPrintCount: 0, createdAt: "2026-11-25T10:00:00Z" }],
};

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe("catalog detail permissions", () => {
  it("renders stock read-only for circulation staff and links to circulation", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ id: "staff-id", name: "Petugas", email: null, role: "staff" });
    render(await BookDetailPage({ params: Promise.resolve({ id: book.id }) }));
    expect(screen.getByText("A1 · rusak ringan · tersedia")).toBeVisible();
    expect(screen.getByRole("link", { name: "Peminjaman / pengembalian" })).toHaveAttribute("href", "/circulation?code=UMU-26-0001");
    expect(screen.queryByRole("button", { name: "Tambah eksemplar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simpan perubahan eksemplar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cetak label baru" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit data judul|Hapus/ })).not.toBeInTheDocument();
  });

  it.each([
    ["dipinjam", "Eksemplar sedang dipinjam."],
    ["tersedia", "Eksemplar memiliki riwayat peminjaman."],
  ] as const)("explains why a %s copy with loans cannot be deleted before confirmation", async (status, reason) => {
    vi.mocked(requirePermission).mockResolvedValue({ id: "admin-id", name: "Admin", email: null, role: "admin" });
    const copy = { ...book.copies[0], status, hasLoanHistory: true };
    vi.mocked(getBookDetail).mockResolvedValueOnce({ ...book, copies: [copy] });
    render(await BookDetailPage({ params: Promise.resolve({ id: book.id }) }));
    const remove = screen.getByRole("button", { name: `Hapus eksemplar ${copy.copyCode}` });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(reason);
  });

  it("renders inventory and print controls for admin", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ id: "admin-id", name: "Admin", email: null, role: "admin" });
    render(await BookDetailPage({ params: Promise.resolve({ id: book.id }) }));
    expect(screen.getByRole("button", { name: "Tambah eksemplar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Simpan perubahan eksemplar" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Cetak label baru" })).toHaveAttribute("href", "/labels");
    expect(screen.getByRole("button", { name: "Edit data judul" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Hapus judul" })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Hapus eksemplar ${book.copies[0].copyCode}` })).toBeEnabled();
  });
});

describe("catalog corrections", () => {
  it("prefills metadata, keeps an inactive category, discards canceled edits and retains failed edits", async () => {
    render(<BookMetadataControls book={book} categories={[]} />);
    const edit = () => fireEvent.click(screen.getByRole("button", { name: "Edit data judul" }));
    const title = () => screen.getByLabelText("Judul (wajib)");
    edit();
    expect(title()).toHaveValue(book.title);
    expect(screen.getByLabelText("Kategori")).toHaveValue(book.categoryId);
    fireEvent.change(title(), { target: { value: "Typo" } });
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(updateBookAction).not.toHaveBeenCalled();
    edit();
    expect(title()).toHaveValue(book.title);
    fireEvent.change(title(), { target: { value: "Judul benar" } });
    fireEvent.change(screen.getByLabelText("Tahun terbit"), { target: { value: "2017" } });
    vi.mocked(updateBookAction).mockResolvedValueOnce({ ok: false, message: "ISBN sudah dipakai judul lain." })
      .mockResolvedValueOnce({ ok: true, data: undefined });
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan perubahan judul" }));
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("ISBN sudah dipakai");
    expect(title()).toHaveValue("Judul benar");
    save();
    expect(await screen.findByText("Perubahan judul tersimpan.")).toBeVisible();
    expect(updateBookAction).toHaveBeenCalledWith({ bookId: book.id, title: "Judul benar", author: book.author,
      categoryId: book.categoryId, publishYear: 2017, publisher: null, isbn13: null });
  });

  it("names the exact copy in confirmation and displays history protection errors", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const target = { kind: "copy", bookId: book.id, copyId: book.copies[0].id, code: book.copies[0].copyCode } as const;
    const { rerender } = render(<DeleteInventoryButton target={target} blocked="Eksemplar sedang dipinjam." />);
    const button = () => screen.getByRole("button", { name: `Hapus eksemplar ${target.code}` });
    expect(button()).toBeDisabled();
    rerender(<DeleteInventoryButton target={target} />);
    fireEvent.click(button());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(target.code));
    expect(deleteCopyAction).not.toHaveBeenCalled();
    vi.mocked(deleteCopyAction).mockResolvedValueOnce({ ok: false, message: "Eksemplar memiliki riwayat peminjaman." });
    fireEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent("riwayat peminjaman");
    expect(deleteCopyAction).toHaveBeenCalledWith({ bookId: book.id, copyId: target.copyId });
    expect(deleteBookAction).not.toHaveBeenCalled();
  });

  it("confirms the named empty title separately from any copy deletion", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<BookMetadataControls book={{ ...book, copies: [] }} categories={[]} />);
    const button = screen.getByRole("button", { name: "Hapus judul" });
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(book.title));
    expect(deleteBookAction).not.toHaveBeenCalled();
    vi.mocked(deleteBookAction).mockResolvedValueOnce({ ok: true, data: undefined });
    await act(async () => fireEvent.click(button));
    expect(deleteBookAction).toHaveBeenCalledExactlyOnceWith({ bookId: book.id });
    expect(deleteCopyAction).not.toHaveBeenCalled();
  });
});
