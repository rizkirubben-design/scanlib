"use client";

export default function OpacError({ reset }: { reset: () => void }) {
  return <main className="container page-shell narrow-page">
    <div className="empty-state"><h1>Katalog belum dapat dimuat</h1>
      <p>Periksa koneksi atau coba kembali. Petugas perpustakaan dapat membantu pencarian buku.</p>
      <button className="button" type="button" onClick={reset}>Coba kembali</button>
    </div>
  </main>;
}
