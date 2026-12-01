"use client";

import { useId, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteBookAction, deleteCopyAction } from "@/app/actions/inventory";

type Target =
  | { kind: "book"; bookId: string; title: string }
  | { kind: "copy"; bookId: string; copyId: string; code: string };

export function DeleteInventoryButton({ target, blocked }: { target: Target; blocked?: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const helpId = useId();
  const label = target.kind === "book" ? "Hapus judul" : "Hapus eksemplar";

  function remove() {
    if (blocked || pending) return;
    const prompt = target.kind === "book"
      ? `Hapus judul “${target.title}” dari katalog? Judul ini tidak memiliki eksemplar. Tindakan ini tidak dapat dibatalkan.`
      : `Hapus hanya eksemplar ${target.code}? Judul dan eksemplar lain tetap tersimpan. Tindakan ini tidak dapat dibatalkan.`;
    if (!window.confirm(prompt)) return;
    setError("");
    startTransition(async () => {
      try {
        const result = target.kind === "book"
          ? await deleteBookAction({ bookId: target.bookId })
          : await deleteCopyAction({ bookId: target.bookId, copyId: target.copyId });
        if (!result.ok) setError(result.message);
      } catch (err) {
        unstable_rethrow(err);
        setError("Koneksi terputus. Muat ulang katalog untuk memeriksa apakah data sudah terhapus.");
      }
    });
  }

  return (
    <div className="grid justify-items-start gap-1">
      <button className="button button--danger" type="button" onClick={remove} disabled={!!blocked || pending}
        aria-busy={pending} aria-label={target.kind === "copy" ? `${label} ${target.code}` : label}
        aria-describedby={blocked ? helpId : undefined}>
        <Trash2 size={16} aria-hidden="true" />{pending ? "Menghapus…" : label}
      </button>
      {blocked && <p id={helpId} className="field__help">{blocked}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
