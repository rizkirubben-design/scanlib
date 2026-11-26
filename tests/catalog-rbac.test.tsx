import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookDetailPage from "@/app/(app)/catalog/[id]/page";
import { requirePermission } from "@/lib/auth";
import type { BookDetail } from "@/lib/domain";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/features/catalog/add-copies-form", () => ({ AddCopiesForm: () => <button>Tambah eksemplar</button> }));
vi.mock("@/features/catalog/copy-controls", () => ({ CopyControls: () => <button>Simpan perubahan eksemplar</button> }));
vi.mock("@/lib/data/inventory", () => ({ getBookDetail: vi.fn(async () => book), getRackLocations: vi.fn(async () => []) }));

const book: BookDetail = {
  id: "book-id", isbn13: null, title: "Buku Uji", author: "Penulis", publisher: null,
  publishYear: null, coverUrl: null, categoryId: "category-id", categoryCode: "UMU", categoryName: "Umum",
  isManualEntry: true, metadataSource: "manual", createdAt: "2026-11-25T10:00:00Z",
  copies: [{ id: "copy-id", copyCode: "UMU-26-0001", rackId: "rack-id", rackCode: "A1", condition: "rusak_ringan",
    status: "tersedia", isLabelPrinted: false, labelPrintCount: 0, createdAt: "2026-11-25T10:00:00Z" }],
};

afterEach(cleanup);

describe("catalog detail permissions", () => {
  it("renders stock read-only for circulation staff and links to circulation", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ id: "staff-id", name: "Petugas", email: null, role: "staff" });
    render(await BookDetailPage({ params: Promise.resolve({ id: book.id }) }));
    expect(screen.getByText("A1 · rusak ringan · tersedia")).toBeVisible();
    expect(screen.getByRole("link", { name: "Peminjaman / pengembalian" })).toHaveAttribute("href", "/circulation?code=UMU-26-0001");
    expect(screen.queryByRole("button", { name: "Tambah eksemplar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simpan perubahan eksemplar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cetak label baru" })).not.toBeInTheDocument();
  });

  it("renders inventory and print controls for admin", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ id: "admin-id", name: "Admin", email: null, role: "admin" });
    render(await BookDetailPage({ params: Promise.resolve({ id: book.id }) }));
    expect(screen.getByRole("button", { name: "Tambah eksemplar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Simpan perubahan eksemplar" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Cetak label baru" })).toHaveAttribute("href", "/labels");
  });
});
