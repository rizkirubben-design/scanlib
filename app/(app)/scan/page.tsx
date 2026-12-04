import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { ScanWorkbench } from "@/features/scanner/scan-workbench";
import { isSibiEnabled } from "@/lib/books/sibi";
import { getCategories, getRackLocations } from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Pindai buku",
};

export default async function ScanPage({ searchParams }: PageProps<"/scan">) {
  await requirePermission("inventory:write");
  const [categories, racks, params] = await Promise.all([
    getCategories(),
    getRackLocations(),
    searchParams,
  ]);

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Pindai buku</h1>
          <p>
            Pindai ISBN untuk mengisi data judul, atau catat buku tanpa ISBN dan cetak label QR.
          </p>
        </div>
      </header>
      <ScanWorkbench
        key={params.entry === "manual" ? "manual" : "scan"}
        initialManual={params.entry === "manual"}
        titleSearchEnabled={Boolean(process.env.SLIMS_OPAC_URL?.trim()) || isSibiEnabled()}
        categories={categories}
        racks={racks}
      />
    </div>
  );
}
