"use client";

import { useEffect } from "react";

export default function ProtectedError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="container page-shell">
      <section className="error-state">
        <h1>Data tidak dapat dimuat</h1>
        <p>Koneksi atau layanan database sedang bermasalah. Coba muat bagian ini kembali.</p>
        <button className="button button--primary" type="button" onClick={reset}>
          Coba lagi
        </button>
      </section>
    </div>
  );
}
