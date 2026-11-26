import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container page-shell">
      <section className="empty-state">
        <h1>Halaman tidak ditemukan</h1>
        <p>Alamat ini tidak tersedia di Scanlib.</p>
        <Link className="button button--primary" href="/dashboard">
          Buka ringkasan
        </Link>
      </section>
    </main>
  );
}
