import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ScanLine } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { CatalogFilters } from "@/features/catalog/catalog-filters";
import {
  getCategories,
  getRackLocations,
  searchCatalog,
} from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Katalog dan stok",
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const conditions = ["baik", "rusak_ringan", "rusak_berat"] as const;
const statuses = ["tersedia", "dipinjam", "hilang"] as const;

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("catalog:read");
  const canManageInventory = hasPermission(user.role, "inventory:write");
  const params = await searchParams;
  const value = (key: string) =>
    typeof params[key] === "string" ? String(params[key]) : "";
  const query = value("q").slice(0, 300);
  const category = uuidPattern.test(value("category")) ? value("category") : "";
  const rack = uuidPattern.test(value("rack")) ? value("rack") : "";
  const conditionValue = value("condition");
  const condition = conditions.find((item) => item === conditionValue);
  const statusValue = value("status");
  const status = statuses.find((item) => item === statusValue);
  const page = Math.max(Number.parseInt(value("page"), 10) || 1, 1);

  const [result, categories, racks] = await Promise.all([
    searchCatalog({
      query,
      categoryId: category || undefined,
      rackId: rack || undefined,
      condition,
      status,
      page,
    }),
    getCategories(),
    getRackLocations(),
  ]);

  const pageCount = Math.max(Math.ceil(result.total / result.pageSize), 1);
  const persistentParams = new URLSearchParams();
  if (query) persistentParams.set("q", query);
  if (category) persistentParams.set("category", category);
  if (rack) persistentParams.set("rack", rack);
  if (condition) persistentParams.set("condition", condition);
  if (status) persistentParams.set("status", status);

  function pageHref(target: number) {
    const next = new URLSearchParams(persistentParams);
    if (target > 1) next.set("page", String(target));
    const suffix = next.toString();
    return suffix ? `/catalog?${suffix}` : "/catalog";
  }

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Katalog dan stok</h1>
          <p>Cari judul dan periksa status setiap eksemplar fisik.</p>
        </div>
        {canManageInventory && (
          <Button asChild><Link href="/scan"><ScanLine aria-hidden="true" />Tambah buku</Link></Button>
        )}
      </header>

      {canManageInventory && value("deleted") === "book" && <p className="inline-notice" role="status">Judul telah dihapus dari katalog.</p>}
      <CatalogFilters
        key={[query, category, rack, condition, status].join("|")}
        categories={categories}
        racks={racks}
        initial={{
          query,
          category,
          rack,
          condition: condition ?? "",
          status: status ?? "",
        }}
      />

      <section className="catalog-results" aria-labelledby="catalog-results-title">
        <div className="catalog-results__heading">
          <h2 id="catalog-results-title">Daftar judul</h2>
          <p className="num">{result.total} judul ditemukan</p>
        </div>

        {result.items.length === 0 ? (
          <div className="empty-state">
            <BookOpen aria-hidden="true" size={28} />
            <h3>Belum ada judul yang cocok</h3>
            <p>{canManageInventory
              ? "Ubah kata pencarian atau tambahkan buku melalui halaman pindai."
              : "Ubah kata pencarian atau hubungi admin untuk menambahkan buku."}</p>
            {canManageInventory && (
              <Link className="button button--primary" href="/scan">
                Pindai buku
              </Link>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table catalog-table">
              <thead>
                <tr>
                  <th>Judul</th>
                  <th>Kategori</th>
                  <th>ISBN</th>
                  <th>Total</th>
                  <th>Tersedia</th>
                  <th>Label</th>
                  <th><span className="visually-hidden">Tindakan</span></th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((book) => (
                  <tr key={book.bookId}>
                    <td data-label="Judul">
                      <span className="table-title">
                        <Link href={`/catalog/${book.bookId}`}>{book.title}</Link>
                        <span className="muted">{book.author || "Penulis tidak tercatat"}</span>
                      </span>
                    </td>
                    <td data-label="Kategori">{book.categoryCode}</td>
                    <td data-label="ISBN" className="code">{book.isbn13 || "Tanpa ISBN"}</td>
                    <td data-label="Total" className="num">{book.totalCopies}</td>
                    <td data-label="Tersedia" className="num">{book.availableCopies}</td>
                    <td data-label="Label">
                      {book.unprintedCopies > 0 ? (
                        <span className="status-chip">{book.unprintedCopies} belum</span>
                      ) : (
                        <span className="status-chip status-chip--accent">Lengkap</span>
                      )}
                    </td>
                    <td data-label="Tindakan">
                      <Link className="button button--quiet" href={`/catalog/${book.bookId}`}>
                        Buka
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.total > result.pageSize && (
          <nav className="pagination" aria-label="Halaman katalog">
            <Link
              className="button"
              href={pageHref(page - 1)}
              aria-disabled={page <= 1}
              tabIndex={page <= 1 ? -1 : undefined}
            >
              Sebelumnya
            </Link>
            <span className="num">Halaman {page} dari {pageCount}</span>
            <Link
              className="button"
              href={pageHref(page + 1)}
              aria-disabled={page >= pageCount}
              tabIndex={page >= pageCount ? -1 : undefined}
            >
              Berikutnya
            </Link>
          </nav>
        )}
      </section>
    </div>
  );
}
