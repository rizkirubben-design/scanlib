import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Printer, ScanLine } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getCirculationMetrics } from "@/lib/data/circulation";
import {
  getDashboardMetrics,
  getLibrarySettings,
} from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Ringkasan inventaris",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("dashboard:read");
  const canManageInventory = hasPermission(user.role, "inventory:write");
  const canManageLabels = hasPermission(user.role, "labels:manage");
  const [metrics, settings, circulation, params] = await Promise.all([
    getDashboardMetrics(),
    getLibrarySettings(),
    getCirculationMetrics(),
    searchParams,
  ]);
  const isEmpty = metrics.titles === 0 && metrics.copies === 0;

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>{settings.libraryName}</h1>
          <p>Ringkasan judul, eksemplar, ketersediaan, dan antrean label.</p>
        </div>
        {canManageInventory && (
          <Link className={`button${isEmpty ? "" : " button--primary"}`} href="/scan">
            <ScanLine aria-hidden="true" size={18} />
            Pindai buku
          </Link>
        )}
      </header>

      {params.access === "denied" && (
        <div className="inline-notice" role="status">
          Peran akun Anda tidak memiliki izin untuk halaman atau tindakan tersebut.
        </div>
      )}

      <section className="metric-ledger" aria-label="Angka inventaris">
        <div>
          <strong className="figure">{metrics.titles}</strong>
          <span>Judul</span>
        </div>
        <div>
          <strong className="figure">{metrics.copies}</strong>
          <span>Eksemplar</span>
        </div>
        <div>
          <strong className="figure">{metrics.available}</strong>
          <span>Tersedia</span>
        </div>
        <div>
          <strong className="figure">{metrics.borrowed}</strong>
          <span>Dipinjam</span>
        </div>
        <div>
          <strong className="figure">{metrics.unprinted}</strong>
          <span>Label belum dicetak</span>
        </div>
      </section>

      {isEmpty ? (
        <section className="empty-state dashboard-empty">
          <BookOpen aria-hidden="true" size={28} />
          <h2>Inventaris masih kosong</h2>
          <p>
            {canManageInventory
              ? "Pindai ISBN buku pertama atau masukkan buku tanpa ISBN untuk membuat copy_code dan antrean label."
              : "Belum ada buku yang terdaftar. Hubungi admin untuk menambahkan inventaris."}
          </p>
          <Link className="button button--primary" href={canManageInventory ? "/scan" : "/circulation"}>
            {canManageInventory ? "Mulai dari pemindaian" : "Buka sirkulasi"}
          </Link>
        </section>
      ) : (
        <section className="operations-list" aria-labelledby="operations-title">
          <div className="operations-list__heading">
            <h2 id="operations-title">Pekerjaan inventaris</h2>
            <p>Selesaikan antrean yang berasal dari data aktual.</p>
          </div>
          <div className="operation-row">
            <span className="operation-row__icon" aria-hidden="true"><BookOpen size={21} /></span>
            <div><h3>Peminjaman dan keterlambatan</h3><p>{circulation.active} transaksi aktif, {circulation.overdue} melewati jatuh tempo.</p></div>
            <Link className="button" href="/circulation?status=terlambat">Buka sirkulasi</Link>
          </div>
          {canManageLabels && <div className="operation-row">
            <span className="operation-row__icon" aria-hidden="true">
              <Printer size={21} />
            </span>
            <div>
              <h3>Label menunggu cetak</h3>
              <p>{metrics.unprinted} eksemplar belum memiliki label tercetak.</p>
            </div>
            <Link className="button" href="/labels">
              Buka antrean
            </Link>
          </div>}
          <div className="operation-row">
            <span className="operation-row__icon" aria-hidden="true">
              <BookOpen size={21} />
            </span>
            <div>
              <h3>Periksa katalog</h3>
              <p>Cari berdasarkan judul, penulis, ISBN, atau copy_code.</p>
            </div>
            <Link className="button" href="/catalog">
              Buka katalog
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
