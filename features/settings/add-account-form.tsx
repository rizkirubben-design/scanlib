"use client";

import { Plus } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { createAccountAction, type AccountActionResult } from "@/app/actions/accounts";

export function AddAccountForm({ disabledReason }: { disabledReason: string | null }) {
  const [result, setResult] = useState<AccountActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const disabled = pending || disabledReason !== null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = event.currentTarget;
    // Keep credentials in FormData so Next's development action logs omit them.
    const fields = new FormData(form);
    setResult(null);
    startTransition(async () => {
      try {
        const response = await createAccountAction(fields);
        if (response.ok) form.reset();
        setResult(response);
      } catch {
        setResult({ ok: false, message: "Hasil penambahan akun belum dapat diperiksa. Muat ulang dan lihat daftar akun." });
      }
    });
  }

  return (
    <form className="reference-form surface" aria-labelledby="add-account-title" method="post" onSubmit={submit}>
      <div className="settings-section-heading">
        <h3 id="add-account-title">Tambah akun</h3>
        <p className="field__help">Akun baru berperan Anggota. Gunakan alamat email yang kepemilikannya sudah diverifikasi.</p>
      </div>
      <fieldset className="form-grid" disabled={disabled}>
        <div className="field">
          <label htmlFor="account-name">Nama lengkap</label>
          <input id="account-name" name="fullName" autoComplete="off" required minLength={2} maxLength={100} />
        </div>
        <div className="field">
          <label htmlFor="account-email">Email akun</label>
          <input id="account-email" name="email" type="email" autoComplete="off" required maxLength={254} />
        </div>
        <div className="field">
          <label htmlFor="account-password">Kata sandi awal</label>
          <input id="account-password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} aria-describedby="account-password-help" />
        </div>
        <div className="field">
          <label htmlFor="account-confirmation">Ulangi kata sandi awal</label>
          <input id="account-confirmation" name="confirmation" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        </div>
      </fieldset>
      <p id="account-password-help" className="field__help">Minimal 8 karakter. Bagikan kata sandi awal melalui saluran aman; aplikasi tidak mengirim email otomatis.</p>
      <div className="form-actions">
        <p className={result?.ok === false ? "form-error" : "settings-message"} role="status">
          {result?.ok ? "Akun ditambahkan sebagai Anggota." : result?.message ?? disabledReason}
        </p>
        <button className="button button--primary" type="submit" disabled={disabled} aria-busy={pending}>
          {pending ? <span className="spinner" aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
          {pending ? "Menambahkan" : "Tambah akun"}
        </button>
      </div>
    </form>
  );
}
