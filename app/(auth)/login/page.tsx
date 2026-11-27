import type { Metadata } from "next";
import Link from "next/link";
import { Library } from "lucide-react";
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
          <span className="wordmark__mark" aria-hidden="true">
            <Library size={23} />
          </span>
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
        <h2>Pindai sekali. Simpan setiap eksemplar dengan identitasnya sendiri.</h2>
        <div className="login-context__label code">Satu QR per eksemplar</div>
        <div className="login-context__steps">
          <span>1. Pindai ISBN atau isi judul secara manual</span>
          <span>2. Periksa metadata</span>
          <span>3. Cetak label</span>
        </div>
      </aside>
    </main>
  );
}
