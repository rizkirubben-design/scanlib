"use client";

import Link from "next/link";
import { Check, Printer } from "lucide-react";
import { useState } from "react";
import { updateCopyAction } from "@/app/actions/inventory";
import type {
  BookCondition,
  BookCopy,
  CopyStatus,
  RackLocation,
} from "@/lib/domain";

export function CopyControls({
  copy,
  racks,
}: {
  copy: BookCopy;
  racks: RackLocation[];
}) {
  const [rackId, setRackId] = useState(copy.rackId);
  const [condition, setCondition] = useState<BookCondition>(copy.condition);
  const [status, setStatus] = useState<CopyStatus>(copy.status);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setPending(true);
    setMessage("");
    const result = await updateCopyAction({
      copyId: copy.id,
      rackLocationId: rackId,
      condition,
      status,
    });
    setPending(false);
    setMessage(result.ok ? "Perubahan tersimpan." : result.message);
  }

  return (
    <div className="copy-controls">
      <label>
        <span className="visually-hidden">Rak untuk {copy.copyCode}</span>
        <select value={rackId} onChange={(event) => setRackId(event.target.value)}>
          {racks.map((rack) => (
            <option key={rack.id} value={rack.id}>{rack.code}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="visually-hidden">Kondisi untuk {copy.copyCode}</span>
        <select value={condition} onChange={(event) => setCondition(event.target.value as BookCondition)}>
          <option value="baik">Baik</option>
          <option value="rusak_ringan">Rusak ringan</option>
          <option value="rusak_berat">Rusak berat</option>
        </select>
      </label>
      <label>
        <span className="visually-hidden">Status untuk {copy.copyCode}</span>
        <select value={status} disabled={copy.status === "dipinjam"} onChange={(event) => setStatus(event.target.value as CopyStatus)}>
          <option value="tersedia">Tersedia</option>
          {copy.status === "dipinjam" && <option value="dipinjam">Dipinjam</option>}
          <option value="hilang">Hilang</option>
        </select>
      </label>
      <button
        className="button button--quiet icon-button"
        type="button"
        onClick={save}
        disabled={pending}
        aria-label={`Simpan perubahan ${copy.copyCode}`}
      >
        {pending ? <span className="spinner" aria-hidden="true" /> : <Check aria-hidden="true" size={17} />}
      </button>
      <a
        className="button button--quiet icon-button"
        href={`/labels?copy=${copy.id}&include=printed`}
        aria-label={`Cetak ulang label ${copy.copyCode}`}
      >
        <Printer aria-hidden="true" size={17} />
      </a>
      <span className="copy-controls__message" aria-live="polite">
        {message} <Link href={`/circulation?code=${encodeURIComponent(copy.copyCode)}`}>Peminjaman / pengembalian</Link>
      </span>
    </div>
  );
}
