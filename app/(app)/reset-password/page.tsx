import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ResetPasswordForm } from "@/app/(app)/reset-password/reset-password-form";

export const metadata: Metadata = { title: "Atur kata sandi baru" };

export default async function ResetPasswordPage() {
  await requireUser();
  return (
    <div className="container page-shell narrow-page">
      <header className="page-heading">
        <div className="page-heading__copy">
          <h1>Atur kata sandi baru</h1>
          <p>Tautan pemulihan sudah diverifikasi. Simpan kata sandi pengganti.</p>
        </div>
      </header>
      <ResetPasswordForm />
    </div>
  );
}
