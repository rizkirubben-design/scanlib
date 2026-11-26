import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getRoleHome, ROLE_LABELS } from "@/lib/permissions";
import { signOutAction } from "@/app/actions/auth";
import { getPublicLibraryName, searchPublicCatalog } from "@/lib/data/opac";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Katalog publik",
  description: "Cari buku dan periksa ketersediaan serta lokasi rak tanpa login.",
  robots: { index: true, follow: true },
};

export default async function OpacPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === "string" ? String(params[key]) : "";
  const query = value("q").slice(0, 300);
  const availableOnly = value("available") === "1";
  const page = Math.min(Math.max(Number.parseInt(value("page"), 10) || 1, 1), 100_000);
  const [libraryName, result, user] = await Promise.all([
    getPublicLibraryName(), searchPublicCatalog({ query, availableOnly, page }), getCurrentUser(),
  ]);
  function pageHref(target: number) {
    const next = new URLSearchParams({ page: String(target) });
    if (query) next.set("q", query);
    if (availableOnly) next.set("available", "1");
    return `/opac?${next}`;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati ke konten</a>
      <header className="app-header">
        <div className="container opac-header">
          <Link className="wordmark" href="/opac"><span className="wordmark__mark"><BookOpen aria-hidden="true" size={20} /></span>Scanlib</Link>
          <span className="muted">Katalog publik</span>
          {user ? (
            <div className="header-account">
              <span className="header-account__text"><span>{user.name}</span><span className="header-account__role">{ROLE_LABELS[user.role]}</span></span>
              {user.role !== "member" && <Link className="button button--quiet" href={getRoleHome(user.role)}>Meja kerja</Link>}
              <form action={signOutAction}><button className="button button--quiet" type="submit">Keluar</button></form>
            </div>
          ) : <Link className="button button--quiet" href="/login">Masuk petugas</Link>}
        </div>
      </header>
      <main id="main-content" className="container page-shell">
        <header className="page-heading">
          <div className="page-heading__copy"><h1>{libraryName}</h1><p>Temukan buku, periksa ketersediaan, dan lihat lokasi rak. Tidak perlu login.</p></div>
        </header>
        {value("access") === "denied" && (
          <p className="inline-notice" role="status">Akun anggota hanya dapat mengakses katalog publik. Hubungi petugas untuk peminjaman.</p>
        )}
        <form className="opac-filters" action="/opac">
          <div className="field">
            <label htmlFor="opac-query">Cari buku</label>
            <input id="opac-query" name="q" defaultValue={query} maxLength={300} placeholder="Judul, penulis, atau ISBN" />
          </div>
          <label className="opac-availability"><input type="checkbox" name="available" value="1" defaultChecked={availableOnly} />Hanya yang tersedia</label>
          <button className="button button--primary" type="submit">Cari</button>
          {(query || availableOnly) && <Link className="button button--quiet" href="/opac">Reset</Link>}
        </form>
        <section className="catalog-results" aria-labelledby="opac-results-title">
          <div className="catalog-results__heading"><h2 id="opac-results-title">Koleksi perpustakaan</h2><p>{result.total} judul ditemukan</p></div>
          {result.items.length === 0 ? (
            <div className="empty-state"><BookOpen aria-hidden="true" size={28} /><h3>Belum ada judul yang cocok</h3><p>Coba kata pencarian lain atau tanyakan kepada petugas perpustakaan.</p></div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Buku</th><th>Kategori</th><th>ISBN</th><th>Ketersediaan</th><th>Rak tersedia</th></tr></thead>
                <tbody>{result.items.map((book) => (
                  <tr key={book.book_id}>
                    <td data-label="Buku"><span className="table-title"><strong>{book.title}</strong><span className="muted">{book.author || "Penulis tidak tercatat"}</span><span className="muted">{[book.publisher, book.publish_year].filter(Boolean).join(" · ")}</span></span></td>
                    <td data-label="Kategori">{book.category_name} ({book.category_code})</td>
                    <td data-label="ISBN" className="code">{book.isbn_13 || "Tanpa ISBN"}</td>
                    <td data-label="Ketersediaan"><span className={`status-chip${book.available_copies > 0 ? " status-chip--accent" : ""}`}>{book.available_copies > 0 ? `${book.available_copies} dari ${book.total_copies} tersedia` : "Belum tersedia"}</span></td>
                    <td data-label="Rak tersedia">{book.rack_codes.join(", ") || "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {result.total > result.pageSize && (
            <nav className="pagination" aria-label="Halaman katalog publik">
              <Link className="button" href={pageHref(Math.max(page - 1, 1))} aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined}>Sebelumnya</Link>
              <span className="num">Halaman {page} dari {Math.ceil(result.total / result.pageSize)}</span>
              <Link className="button" href={pageHref(page + 1)} aria-disabled={page * result.pageSize >= result.total} tabIndex={page * result.pageSize >= result.total ? -1 : undefined}>Berikutnya</Link>
            </nav>
          )}
        </section>
        <p className="opac-note muted">Ketersediaan diperbarui saat halaman dimuat. Hubungi petugas untuk peminjaman; katalog ini hanya untuk pencarian.</p>
      </main>
    </div>
  );
}
