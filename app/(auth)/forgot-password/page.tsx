import type { Metadata } from "next";
import Link from "next/link";
import { Library } from "lucide-react";
import { ResetRequestForm } from "@/app/(auth)/forgot-password/reset-request-form";

export const metadata: Metadata = { title: "Pulihkan kata sandi" };

export default function ForgotPasswordPage() {
  return (
    <main className="login-page login-page--single">
      <section className="login-panel" aria-labelledby="reset-title">
        <div className="login-panel__brand">
          <span className="wordmark__mark" aria-hidden="true"><Library size={23} /></span>
          <span className="wordmark">Scanlib</span>
        </div>
        <div className="login-panel__copy">
          <h1 id="reset-title">Pulihkan kata sandi</h1>
          <p>Masukkan email akun petugas untuk menerima tautan yang aman.</p>
        </div>
        <ResetRequestForm />
        <Link className="button button--quiet" href="/login">Kembali ke halaman masuk</Link>
      </section>
    </main>
  );
}
