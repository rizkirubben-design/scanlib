import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { AddCopiesForm } from "@/features/catalog/add-copies-form";
import { CopyControls } from "@/features/catalog/copy-controls";
import { BookMetadataControls } from "@/features/catalog/book-metadata-controls";
import { DeleteInventoryButton } from "@/features/catalog/delete-inventory-button";
import { getBookDetail, getCategories, getRackLocations } from "@/lib/data/inventory";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const book = await getBookDetail(id);
  return { title: book?.title ?? "Detail buku" };
}

export default async function BookDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePermission("catalog:read");
  const canManageInventory = hasPermission(user.role, "inventory:write");
  const { id } = await params;
  const [book, racks, categories] = await Promise.all([
    getBookDetail(id),
    canManageInventory ? getRackLocations() : [],
    canManageInventory ? getCategories() : [],
  ]);
  if (!book) notFound();

  return (
    <div className="container page-shell">
      <div className="detail-back">
        <Link className="button button--quiet" href="/catalog">
          <ArrowLeft aria-hidden="true" size={17} />
          Kembali ke katalog
        </Link>
      </div>

      <section className="book-detail-heading">
        {book.coverUrl ? (
          <Image
            className="detail-cover"
            src={book.coverUrl}
            alt={`Sampul ${book.title}`}
            width={180}
            height={260}
            loading="eager"
            unoptimized={book.metadataSource === "slims" || book.metadataSource === "sibi"}
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="detail-cover detail-cover--empty" aria-hidden="true">
            {book.title.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="book-detail-heading__copy">
          <h1>{book.title}</h1>
          <span className="status-chip">{book.categoryCode}, {book.categoryName}</span>
          <p>{book.author || "Penulis tidak tercatat"}</p>
          <dl className="book-metadata">
            <div><dt>ISBN</dt><dd className="code">{book.isbn13 || "Tanpa ISBN"}</dd></div>
            <div><dt>Penerbit</dt><dd>{book.publisher || "Tidak tercatat"}</dd></div>
            <div><dt>Tahun</dt><dd className="num">{book.publishYear || "Tidak tercatat"}</dd></div>
            <div><dt>Sumber</dt><dd>{book.metadataSource === "slims" ? "SLiMS" : book.metadataSource === "sibi" ? "SIBI" : book.metadataSource.replaceAll("_", " ")}</dd></div>
          </dl>
        </div>
        {canManageInventory && (
          <div className="book-detail-heading__action">
            <AddCopiesForm book={book} racks={racks} />
          </div>
        )}
      </section>

      {canManageInventory && <BookMetadataControls key={book.id} book={book} categories={categories} />}

      <section className="copies-section" aria-labelledby="copies-title">
        <div className="copies-section__heading">
          <div>
            <h2 id="copies-title">Eksemplar fisik</h2>
            <p className="num" role="status">{book.copies.length} eksemplar terdaftar</p>
          </div>
          {hasPermission(user.role, "labels:manage") && book.copies.some((copy) => !copy.isLabelPrinted) && (
            <Link className="button" href="/labels">
              <Printer aria-hidden="true" size={17} />
              Cetak label baru
            </Link>
          )}
        </div>

        {book.copies.length === 0 ? (
          <div className="empty-state">
            <h3>Belum ada eksemplar</h3>
            <p>Tambahkan kopi fisik agar buku dapat diberi lokasi dan label.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table copies-table">
              <thead>
                <tr>
                  <th>copy_code</th>
                  <th>Rak, kondisi, status</th>
                  <th>Label</th>
                  <th>Dibuat</th>
                  {canManageInventory && <th>Tindakan</th>}
                </tr>
              </thead>
              <tbody>
                {book.copies.map((copy) => (
                  <tr key={copy.id}>
                    <td data-label="copy_code" className="code">{copy.copyCode}</td>
                    <td data-label="Rak, kondisi, status">
                      {canManageInventory ? (
                        <CopyControls copy={copy} racks={racks} />
                      ) : (
                        <span className="table-title">
                          <span>{copy.rackCode} · {copy.condition.replaceAll("_", " ")} · {copy.status}</span>
                          <Link className="button button--quiet" href={`/circulation?code=${encodeURIComponent(copy.copyCode)}`}>
                            Peminjaman / pengembalian
                          </Link>
                        </span>
                      )}
                    </td>
                    <td data-label="Label">
                      {copy.isLabelPrinted ? (
                        <span className="status-chip status-chip--accent">Dicetak {copy.labelPrintCount} kali</span>
                      ) : (
                        <span className="status-chip">Belum dicetak</span>
                      )}
                    </td>
                    <td data-label="Dibuat">
                      {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(copy.createdAt))}
                    </td>
                    {canManageInventory && (
                      <td data-label="Tindakan">
                        <DeleteInventoryButton
                          target={{ kind: "copy", bookId: book.id, copyId: copy.id, code: copy.copyCode }}
                          blocked={copy.status === "dipinjam" ? "Eksemplar sedang dipinjam."
                            : copy.hasLoanHistory ? "Eksemplar memiliki riwayat peminjaman." : undefined}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
