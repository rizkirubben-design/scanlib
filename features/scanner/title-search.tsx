"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { BookLookup, TitleCatalogId, TitleSearchResult } from "@/lib/domain";

// Rendered inside the inventory form: all controls here are explicitly non-submit.
export function TitleSearch({ title, isbn13, saving, onChoose }: {
  title: string;
  isbn13: string;
  saving: boolean;
  onChoose: (book: BookLookup) => void;
}) {
  const pending = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TitleSearchResult | null>(null);
  const [error, setError] = useState("");
  useEffect(() => () => pending.current?.abort(), []);

  async function search(page: number, catalog?: TitleCatalogId) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ title: title.trim(), page: String(page) });
      if (catalog) params.set("catalog", catalog);
      const response = await fetch(`/api/slims/search?${params}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Search unavailable");
      const data: TitleSearchResult = await response.json();
      if (!controller.signal.aborted) setResult(data);
    } catch {
      if (!controller.signal.aborted) setError("Pencarian judul gagal. Coba lagi atau isi data secara manual.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <div className="field form-grid__wide" aria-label="Pencarian judul di katalog">
      <Button type="button" variant="outline" disabled={saving || loading || title.trim().length < 3} onClick={() => void search(1)}>
        Cari judul di katalog
      </Button>
      <p className="field__help" role="status">
        {loading ? "Mencari judul di katalog…" : error || (result
          ? result.items.length
            ? `Hasil dari ${result.catalog.label}. Pilih edisi yang sesuai dengan buku di tangan.`
            : `Tidak ada judul yang cocok di ${result.catalog.label}. Coba katalog lain jika tersedia, kata lain, atau input manual.`
          : "Ketik minimal tiga karakter judul untuk mencari, termasuk buku tanpa ISBN.")}
      </p>
      {result && (
        <>
          {result.catalogs.length > 1 && (
            <label className="field">
              <span>Katalog</span>
              <select value={result.catalog.id} disabled={saving || loading} onChange={(event) => {
                const selected = result.catalogs.find(({ id }) => id === event.target.value);
                if (selected) void search(1, selected.id);
              }}>
                {result.catalogs.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          )}
          {result.items.length > 0 && <div className="similar-books">
            {result.items.map((book, index) => {
              const mismatch = Boolean(isbn13 && book.isbn13 && book.isbn13 !== isbn13);
              return (
                <button key={index} type="button" disabled={saving || loading || mismatch} onClick={() => {
                  setResult(null);
                  onChoose(book);
                }}>
                  <span><strong>{book.title}</strong>
                    <small>{[book.authors.join(", "), book.publisher, book.publishYear].filter(Boolean).join(" · ")}</small>
                    <small>{book.isbn13 ?? "Tanpa ISBN terverifikasi"}{mismatch ? " · ISBN berbeda" : book.localBookId ? " · Sudah di katalog lokal" : ""}</small>
                  </span>
                </button>
              );
            })}
          </div>}
          {(result.page > 1 || result.hasNext) && <nav className="pagination" aria-label="Halaman hasil pencarian">
            <Button type="button" variant="outline" size="sm" disabled={saving || loading || result.page <= 1} onClick={() => void search(result.page - 1, result.catalog.id)}>Sebelumnya</Button>
            <span>Halaman {result.page}</span>
            <Button type="button" variant="outline" size="sm" disabled={saving || loading || !result.hasNext} onClick={() => void search(result.page + 1, result.catalog.id)}>Berikutnya</Button>
          </nav>}
        </>
      )}
    </div>
  );
}
