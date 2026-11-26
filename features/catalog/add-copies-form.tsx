"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { createInventoryAction } from "@/app/actions/inventory";
import type {
  BookCondition,
  BookDetail,
  RackLocation,
} from "@/lib/domain";

export function AddCopiesForm({
  book,
  racks,
}: {
  book: BookDetail;
  racks: RackLocation[];
}) {
  const [open, setOpen] = useState(false);
  const [rackId, setRackId] = useState(racks[0]?.id ?? "");
  const [condition, setCondition] = useState<BookCondition>("baik");
  const [quantity, setQuantity] = useState(1);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await createInventoryAction({
      existingBookId: book.id,
      isbn13: book.isbn13,
      title: book.title,
      author: book.author,
      publisher: book.publisher,
      publishYear: book.publishYear,
      coverUrl: book.coverUrl,
      categoryId: book.categoryId,
      rackLocationId: rackId,
      condition,
      quantity,
      isManualEntry: book.isManualEntry,
      metadataSource: book.metadataSource,
    });
    setPending(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage(`${result.data.copies.length} eksemplar ditambahkan.`);
    setQuantity(1);
    setOpen(false);
  }

  if (!open) {
    return (
      <div className="add-copies-closed">
        <button className="button button--primary" type="button" onClick={() => setOpen(true)}>
          <Plus aria-hidden="true" size={18} />
          Tambah eksemplar
        </button>
        <span aria-live="polite">{message}</span>
      </div>
    );
  }

  return (
    <form className="add-copies-form surface" onSubmit={submit}>
      <div>
        <h3>Tambah eksemplar</h3>
        <p>Kode baru dibuat tanpa menduplikasi metadata judul.</p>
      </div>
      <div className="field">
        <label htmlFor="new-copy-rack">Rak</label>
        <select id="new-copy-rack" value={rackId} onChange={(event) => setRackId(event.target.value)} required>
          {racks.map((rack) => <option key={rack.id} value={rack.id}>{rack.code}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="new-copy-condition">Kondisi</label>
        <select id="new-copy-condition" value={condition} onChange={(event) => setCondition(event.target.value as BookCondition)}>
          <option value="baik">Baik</option>
          <option value="rusak_ringan">Rusak ringan</option>
          <option value="rusak_berat">Rusak berat</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="new-copy-quantity">Jumlah</label>
        <input
          id="new-copy-quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          value={quantity}
          onChange={(event) => setQuantity(Number(event.target.value))}
          required
        />
      </div>
      <div className="add-copies-form__actions">
        <button className="button button--quiet" type="button" onClick={() => setOpen(false)}>
          Batal
        </button>
        <button className="button button--primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? <span className="spinner" aria-hidden="true" /> : <Plus aria-hidden="true" size={17} />}
          {pending ? "Menambahkan" : "Buat kode"}
        </button>
      </div>
      <p className="field__help field__help--error" aria-live="polite">{message}</p>
    </form>
  );
}
