import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSafeRedirectPath } from "@/lib/permissions";
import { LoginForm } from "@/app/(auth)/login/login-form";

export const metadata: Metadata = {
  title: "Masuk",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const nextPath = typeof params.next === "string" ? params.next : undefined;
  const user = await getCurrentUser();
  if (user) redirect(getSafeRedirectPath(nextPath, user.role));
  const resetComplete = params.reset === "success";
  const authInvalid = params.auth === "invalid";
  const inactiveAccount = params.auth === "inactive";

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-panel__brand">
          <Image src="/library-mark.svg" alt="" width={40} height={40} />
          <span className="wordmark">Scanlib</span>
        </div>
        <div className="login-panel__copy">
          <h1 id="login-title">Masuk ke meja inventaris</h1>
          <p>
            Masuk sebagai admin, petugas sirkulasi, atau anggota. Menu dan
            tindakan tersedia sesuai peran akun.
          </p>
        </div>
        {(resetComplete || authInvalid || inactiveAccount) && (
          <p className="login-form__notice" role="status">
            {resetComplete
              ? "Kata sandi telah diubah. Masuk kembali dengan kata sandi baru."
              : inactiveAccount
                ? "Akun belum aktif atau akses belum tersedia. Hubungi admin."
                : "Tautan masuk tidak valid atau sudah kedaluwarsa."}
          </p>
        )}
        <LoginForm nextPath={nextPath ?? ""} />
        <Link className="login-help-link" href="/forgot-password">
          Lupa kata sandi?
        </Link>
        <Link className="login-help-link" href="/opac">
          Lihat katalog publik tanpa login
        </Link>
      </section>
      <aside className="login-context" aria-label="Ringkasan alur kerja">
        <div className="login-context__label">Satu QR per eksemplar</div>
        <h2>Pindai sekali. Simpan setiap eksemplar dengan identitasnya sendiri.</h2>
        <ol className="login-context__steps">
          <li>Pindai ISBN atau isi judul secara manual</li>
          <li>Periksa metadata</li>
          <li>Cetak label</li>
        </ol>
      </aside>
    </main>
  );
}
