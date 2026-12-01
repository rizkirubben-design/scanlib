"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Pencil } from "lucide-react";
import { updateBookAction } from "@/app/actions/inventory";
import type { BookDetail, Category } from "@/lib/domain";
import { DeleteInventoryButton } from "./delete-inventory-button";

export function BookMetadataControls({ book, categories }: { book: BookDetail; categories: Category[] }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const year = fields.get("publishYear");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await updateBookAction({
          bookId: book.id, title: fields.get("title"), isbn13: fields.get("isbn13") || null,
          author: fields.get("author") || null, publisher: fields.get("publisher") || null,
          publishYear: year ? Number(year) : null, categoryId: fields.get("categoryId"),
        });
        if (!result.ok) { setMessage(result.message); return; }
        setEditing(false);
        setMessage("Perubahan judul tersimpan.");
      } catch (err) {
        unstable_rethrow(err);
        setMessage("Koneksi terputus. Periksa katalog sebelum mencoba menyimpan kembali.");
      }
    });
  }

  if (!editing) return (
    <div className="mt-4 flex flex-wrap items-start gap-2">
      <button className="button" type="button" onClick={() => { setMessage(""); setEditing(true); }}>
        <Pencil size={16} aria-hidden="true" />Edit data judul
      </button>
      <DeleteInventoryButton target={{ kind: "book", bookId: book.id, title: book.title }}
        blocked={book.copies.length ? "Judul hanya bisa dihapus setelah semua eksemplarnya dihapus." : undefined} />
      {message && <p role="status">{message}</p>}
    </div>
  );

  return (
    <form className="settings-form surface mt-4" onSubmit={save} aria-label="Edit data judul">
      <div className="settings-section-heading">
        <h2>Edit data judul</h2>
        <p>Perubahan berlaku untuk semua eksemplar judul ini. Kode dan label yang sudah terbit tidak berubah.</p>
      </div>
      <fieldset disabled={pending} className="form-grid">
        <div className="field form-grid__wide">
          <label htmlFor="edit-title">Judul (wajib)</label>
          <input id="edit-title" name="title" defaultValue={book.title} required maxLength={300} />
        </div>
        <div className="field">
          <label htmlFor="edit-isbn">ISBN</label>
          <input id="edit-isbn" name="isbn13" defaultValue={book.isbn13 ?? ""} maxLength={64} aria-describedby="edit-isbn-help" />
          <p id="edit-isbn-help" className="field__help">ISBN-10 atau ISBN-13; kosongkan jika tidak ada.</p>
        </div>
        <div className="field">
          <label htmlFor="edit-author">Penulis</label>
          <input id="edit-author" name="author" defaultValue={book.author ?? ""} maxLength={300} />
        </div>
        <div className="field">
          <label htmlFor="edit-publisher">Penerbit</label>
          <input id="edit-publisher" name="publisher" defaultValue={book.publisher ?? ""} maxLength={200} />
        </div>
        <div className="field">
          <label htmlFor="edit-year">Tahun terbit</label>
          <input id="edit-year" name="publishYear" type="number" min={1000} max={2200} defaultValue={book.publishYear ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="edit-category">Kategori</label>
          <select id="edit-category" name="categoryId" defaultValue={book.categoryId} required>
            {!categories.some(({ id }) => id === book.categoryId) && (
              <option value={book.categoryId}>{book.categoryCode}, {book.categoryName} (nonaktif)</option>
            )}
            {categories.map((item) => <option key={item.id} value={item.id}>{item.code}, {item.name}</option>)}
          </select>
        </div>
      </fieldset>
      {message && <p className="form-error" role="alert">{message}</p>}
      <div className="form-actions">
        <button type="button" className="button button--quiet" disabled={pending} onClick={() => { setEditing(false); setMessage(""); }}>Batal</button>
        <button type="submit" className="button button--primary" disabled={pending} aria-busy={pending}>
          {pending ? "Menyimpan…" : "Simpan perubahan judul"}
        </button>
      </div>
    </form>
  );
}
