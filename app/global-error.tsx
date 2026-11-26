"use client";

import { useEffect } from "react";

export default function GlobalError({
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
    <html lang="id">
      <body>
        <main className="container page-shell">
          <section className="error-state">
            <h1>Aplikasi tidak dapat dimuat</h1>
            <p>Terjadi kesalahan yang tidak terduga. Muat ulang bagian ini.</p>
            <button className="button button--primary" type="button" onClick={reset}>
              Coba lagi
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
