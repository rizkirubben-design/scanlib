import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookCopy, BookOpen, ClipboardList, History, Library, Printer, QrCode, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getCirculationMetrics } from "@/lib/data/circulation";
import { getDashboardMetrics, getLibrarySettings } from "@/lib/data/inventory";

export const metadata: Metadata = { title: "Ringkasan inventaris" };

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("dashboard:read");
  const canReceive = hasPermission(user.role, "inventory:write");
  const canPrint = hasPermission(user.role, "labels:manage");
  const [metrics, settings, circulation, params] = await Promise.all([
    getDashboardMetrics(), getLibrarySettings(), getCirculationMetrics(), searchParams,
  ]);
  const empty = !metrics.titles && !metrics.copies;
  const format = (value: number) => value.toLocaleString("id-ID");
  const stats = [
    { label: "Master Judul", value: metrics.titles, icon: Library, tone: "neutral" },
    { label: "Eksemplar Fisik", value: metrics.copies, icon: BookCopy, tone: "blue" },
    { label: "Antrean Label", value: metrics.unprinted, icon: ClipboardList, tone: "gold", description: "Label belum dicetak" },
    { label: "Sedang Dipinjam", value: metrics.borrowed, icon: History, tone: "rose" },
  ];
  const tasks = [
    { href: "/catalog", title: "Katalog dan stok", status: `${format(metrics.available)} eksemplar tersedia`, tone: "blue", icon: BookOpen },
    { href: "/circulation?status=terlambat", title: "Peminjaman dan pengembalian", status: `${format(circulation.active)} aktif · ${format(circulation.overdue)} terlambat`, tone: circulation.overdue ? "rose" : "neutral", icon: History },
    ...(canPrint ? [{ href: "/labels", title: "Antrean label", status: `${format(metrics.unprinted)} label menunggu cetak`, tone: "gold", icon: Printer }] : []),
  ];
  return (
    <div className="container page-shell dashboard">
      <header className="page-heading dashboard-heading">
        <div className="page-heading__copy"><h1>{settings.libraryName}</h1><p>Ringkasan inventaris</p></div>
        <div className="dashboard-actions">
          {canReceive && <Button asChild><Link href="/scan"><ScanLine aria-hidden="true" />Scan Buku Baru</Link></Button>}
          {canPrint && <Button asChild variant="outline"><Link href="/labels"><Printer aria-hidden="true" />Cetak Label</Link></Button>}
        </div>
      </header>
      {params.access === "denied" && <div className="inline-notice" role="status">Peran akun Anda tidak memiliki izin untuk halaman atau tindakan tersebut.</div>}
      <section aria-label="Angka inventaris">
        <dl className="inventory-kpis">
          {stats.map(({ label, value, icon: Icon, tone, description }) => (
            <div key={label} className="inventory-stat">
              <dt>{label}{description && <span className="visually-hidden"> · {description}</span>}</dt>
              <dd>{format(value)}</dd>
              <span className={`stat-icon tint-${tone}`} aria-hidden="true"><Icon size={16} strokeWidth={1.7} /></span>
            </div>
          ))}
        </dl>
      </section>
      <section className="task-panel" aria-labelledby="tasks-heading">
        <header><h2 id="tasks-heading">Pekerjaan inventaris</h2></header>
        <div className="task-columns" aria-hidden="true"><span>Layanan</span><span>Status saat ini</span></div>
        <ul>{tasks.map(({ href, title, status, icon: Icon, tone }) => (
          <li key={href}><Link className="task-link" href={href}>
            <span className="task-name"><Icon size={17} strokeWidth={1.7} aria-hidden="true" />{title}</span>
            <span className={`task-status tint-${tone}`}>{status}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link></li>
        ))}</ul>
      </section>
      <section className="intake-guide">
        <span className="guide-icon"><QrCode size={24} aria-hidden="true" /></span>
        <div><h2>{empty ? "Inventaris masih kosong" : "Penerimaan buku"}</h2>
          <p>{canReceive ? "Pindai ISBN untuk mengisi data judul. Untuk buku tanpa ISBN, catat judul dan buat label QR per eksemplar." : "Periksa katalog untuk melihat lokasi rak dan ketersediaan setiap eksemplar."}</p>
        </div>
        <Button asChild variant="outline"><Link href={canReceive ? "/scan?entry=manual" : "/catalog"}>{canReceive ? "Catat buku tanpa ISBN" : "Lihat katalog"}<ArrowRight /></Link></Button>
      </section>
    </div>
  );
}
