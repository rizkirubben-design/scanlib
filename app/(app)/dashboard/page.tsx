import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, BookCopy, BookOpen, CheckCheck, Library, Printer, QrCode, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
  const stats = [
    { label: "Judul", value: metrics.titles, icon: Library },
    { label: "Eksemplar", value: metrics.copies, icon: BookCopy },
    { label: "Tersedia", value: metrics.available, icon: CheckCheck },
    { label: "Dipinjam", value: metrics.borrowed, icon: ArrowLeftRight },
    { label: "Label belum dicetak", value: metrics.unprinted, icon: Printer },
  ];
  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy"><h1>Ringkasan inventaris</h1><p>{settings.libraryName} · Stok koleksi dan pekerjaan hari ini.</p></div>
        {canReceive && <Button asChild><Link href="/scan"><ScanLine />Pindai buku</Link></Button>}
      </header>
      {params.access === "denied" && <div className="inline-notice" role="status">Peran akun Anda tidak memiliki izin untuk halaman atau tindakan tersebut.</div>}
      <section className="inventory-kpis" aria-label="Angka inventaris">
        {stats.map(({ label, value, icon: Icon }) => <Card key={label} className="gap-3 py-4">
          <CardHeader className="flex items-start justify-between gap-2 px-4"><span>{label}</span><Icon size={16} aria-hidden="true" /></CardHeader>
          <CardContent className="px-4"><strong className="figure">{value.toLocaleString("id-ID")}</strong></CardContent>
        </Card>)}
      </section>
      <div className="dashboard-panels">
        <Card>
          <CardHeader><h2>Pekerjaan inventaris</h2><p className="panel-description">Ketersediaan koleksi dan antrean yang perlu diperiksa.</p></CardHeader>
          <CardContent>
            <Link className="task-link" href="/catalog"><BookOpen aria-hidden="true" /><span><strong>Katalog dan stok</strong><small>{metrics.available} eksemplar tersedia</small></span><ArrowRight aria-hidden="true" /></Link>
            <Link className="task-link" href="/circulation?status=terlambat"><ArrowLeftRight aria-hidden="true" /><span><strong>Peminjaman dan pengembalian</strong><small>{circulation.active} aktif · {circulation.overdue} terlambat</small></span><ArrowRight aria-hidden="true" /></Link>
            {canPrint && <Link className="task-link" href="/labels"><Printer aria-hidden="true" /><span><strong>Antrean label</strong><small>{metrics.unprinted} label menunggu cetak</small></span><ArrowRight aria-hidden="true" /></Link>}
          </CardContent>
        </Card>
        <Card className="intake-guide">
          <CardHeader><span className="guide-icon"><QrCode size={23} aria-hidden="true" /></span>
            <h2>{empty ? "Inventaris masih kosong" : "Penerimaan buku"}</h2>
            <p className="panel-description">{canReceive ? "Pindai ISBN untuk mengisi data judul. Jika buku tidak memiliki ISBN, catat judulnya dan buat label QR untuk setiap eksemplar." : "Periksa katalog untuk melihat lokasi rak dan ketersediaan setiap eksemplar."}</p>
          </CardHeader>
          <CardContent><Button asChild variant="outline"><Link href={canReceive ? "/scan?entry=manual" : "/catalog"}>{canReceive ? "Catat buku tanpa ISBN" : "Lihat katalog"}<ArrowRight /></Link></Button></CardContent>
        </Card>
      </div>
    </div>
  );
}
