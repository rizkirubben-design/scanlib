import type { Metadata } from "next";
import Link from "next/link";
import { Printer, ScanLine } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { LabelQueue } from "@/features/labels/label-queue";
import { getLabelQueue, getLibrarySettings } from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Antrean label",
};

export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("labels:manage");
  const params = await searchParams;
  const preselectedCopyId = typeof params.copy === "string" ? params.copy : undefined;
  const includePrinted = params.include === "printed" || Boolean(preselectedCopyId);
  const [items, settings] = await Promise.all([
    getLabelQueue({ includePrinted }),
    getLibrarySettings(),
  ]);

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Antrean label</h1>
          <p>Buat PDF pada ukuran fisik, cetak 100%, lalu konfirmasikan hasilnya.</p>
        </div>
        {includePrinted && (
          <Link className="button" href="/labels">
            Hanya yang belum dicetak
          </Link>
        )}
      </header>

      {items.length === 0 ? (
        <section className="empty-state">
          <Printer aria-hidden="true" size={28} />
          <h2>Antrean label sudah kosong</h2>
          <p>Eksemplar baru akan muncul di sini sampai labelnya dikonfirmasi tercetak.</p>
          <Link className="button button--primary" href="/scan">
            <ScanLine aria-hidden="true" size={18} />
            Pindai buku
          </Link>
        </section>
      ) : (
        <LabelQueue
          items={items}
          initialFormat={params.format === "qr" ? "qr" : settings.defaultLabelFormat}
          initialLayout={settings.defaultLabelLayout}
          preselectedCopyId={preselectedCopyId}
        />
      )}
    </div>
  );
}
