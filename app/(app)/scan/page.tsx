import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { ScanWorkbench } from "@/features/scanner/scan-workbench";
import { getCategories, getRackLocations } from "@/lib/data/inventory";

export const metadata: Metadata = {
  title: "Pindai buku",
};

export default async function ScanPage() {
  await requirePermission("inventory:write");
  const [categories, racks] = await Promise.all([
    getCategories(),
    getRackLocations(),
  ]);

  return (
    <div className="container page-shell">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Pindai buku</h1>
          <p>
            Cari judul dari ISBN, lalu buat identitas untuk setiap eksemplar fisik.
          </p>
        </div>
      </header>
      <ScanWorkbench categories={categories} racks={racks} />
    </div>
  );
}
