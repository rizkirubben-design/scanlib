import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { CirculationWorkbench } from "@/features/circulation/circulation-workbench";
import { getLibrarySettings } from "@/lib/data/inventory";
import { getCirculationMetrics, searchLoans } from "@/lib/data/circulation";
import { formatLoanDate, type LoanFilter } from "@/lib/circulation";
import { copyCodeSchema } from "@/lib/circulation-validation";

export const metadata: Metadata = { title: "Sirkulasi" };

export default async function CirculationPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("circulation:manage");
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === "string" ? String(params[key]) : "";
  const query = value("q").slice(0, 300);
  const status: LoanFilter = (["aktif", "terlambat", "selesai", "semua"] as const).find((item) => item === value("status")) ?? "aktif";
  const page = Math.min(Math.max(Number.parseInt(value("page"), 10) || 1, 1), 100_000);
  const code = copyCodeSchema.safeParse(value("code"));
  const [settings, metrics, loans] = await Promise.all([
    getLibrarySettings(), getCirculationMetrics(), searchLoans({ query, status, page }),
  ]);
  function pageHref(target: number) {
    const next = new URLSearchParams({ status, page: String(target) });
    if (query) next.set("q", query);
    return `/circulation?${next}`;
  }

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Sirkulasi</h1>
          <p>Pindai label untuk meminjamkan dan mengembalikan buku.</p>
        </div>
        <Link className="button" href="/opac">Katalog publik</Link>
      </header>
      {value("access") === "denied" && (
        <p className="inline-notice" role="status">Peran akun Anda tidak memiliki izin untuk halaman atau tindakan tersebut.</p>
      )}
      <section className="metric-ledger metric-ledger--circulation" aria-label="Angka sirkulasi">
        <div><strong className="figure">{metrics.active}</strong><span>Peminjaman aktif</span></div>
        <div><strong className="figure">{metrics.overdue}</strong><span>Terlambat</span></div>
        <div><strong className="figure">{metrics.returned}</strong><span>Sudah dikembalikan</span></div>
      </section>
      <CirculationWorkbench key={code.success ? code.data : ""} settings={settings} initialCode={code.success ? code.data : ""} />
      <section className="catalog-results circulation-history" aria-labelledby="loans-title">
        <div className="catalog-results__heading">
          <h2 id="loans-title">Daftar peminjaman</h2>
          <p>{loans.total} transaksi ditemukan</p>
        </div>
        <form className="circulation-filters" action="/circulation">
          <div className="field">
            <label htmlFor="loan-query">Cari peminjaman</label>
            <input id="loan-query" name="q" defaultValue={query} maxLength={300} placeholder="Nama, kontak, judul, atau copy_code" />
          </div>
          <div className="field">
            <label htmlFor="loan-status">Status peminjaman</label>
            <select id="loan-status" name="status" defaultValue={status}>
              <option value="aktif">Aktif (termasuk terlambat)</option>
              <option value="terlambat">Terlambat</option>
              <option value="selesai">Selesai</option>
              <option value="semua">Semua riwayat</option>
            </select>
          </div>
          <button className="button" type="submit">Terapkan</button>
        </form>
        {loans.items.length === 0 ? (
          <div className="empty-state"><h3>Belum ada transaksi yang cocok</h3><p>Peminjaman yang dicatat akan tampil di sini. Penanda terlambat dihitung otomatis saat halaman dimuat.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Buku</th><th>Peminjam</th><th>Dipinjam</th><th>Jatuh tempo</th><th>Status</th><th>Pengembalian</th></tr></thead>
              <tbody>{loans.items.map((loan) => (
                <tr key={loan.id}>
                  <td data-label="Buku"><span className="table-title"><Link href={`/catalog/${loan.book_id}`}>{loan.title}</Link><span className="code muted">{loan.copy_code}</span></span></td>
                  <td data-label="Peminjam"><span className="table-title">{loan.borrower_name}<span className="muted">{loan.borrower_contact}</span></span></td>
                  <td data-label="Dipinjam">{formatLoanDate(loan.borrowed_at, settings.timezone)}</td>
                  <td data-label="Jatuh tempo">{formatLoanDate(loan.due_date, settings.timezone)}</td>
                  <td data-label="Status"><span className={`status-chip${loan.status === "terlambat" ? " status-chip--overdue" : loan.status === "selesai" ? " status-chip--accent" : ""}`}>{loan.status}</span></td>
                  <td data-label="Pengembalian">{loan.returned_at
                    ? formatLoanDate(loan.returned_at, settings.timezone)
                    : <Link className="button button--quiet" href={`/circulation?code=${encodeURIComponent(loan.copy_code)}`}>Periksa label</Link>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {loans.total > loans.pageSize && (
          <nav className="pagination" aria-label="Halaman peminjaman">
            <Link className="button" href={pageHref(Math.max(page - 1, 1))} aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined}>Sebelumnya</Link>
            <span className="num">Halaman {page} dari {Math.ceil(loans.total / loans.pageSize)}</span>
            <Link className="button" href={pageHref(page + 1)} aria-disabled={page * loans.pageSize >= loans.total} tabIndex={page * loans.pageSize >= loans.total ? -1 : undefined}>Berikutnya</Link>
          </nav>
        )}
      </section>
    </div>
  );
}
