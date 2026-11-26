"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import {
  updatePassword,
  type ResetPasswordState,
} from "@/app/(app)/reset-password/actions";

const initialResetPasswordState: ResetPasswordState = { message: "" };

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(
    updatePassword,
    initialResetPasswordState,
  );
  return (
    <form className="reset-password-form surface--paper" action={action}>
      <div className="field">
        <label htmlFor="new-password">Kata sandi baru</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <p className="field__help">Gunakan minimal 8 karakter.</p>
      </div>
      <div className="field">
        <label htmlFor="confirm-password">Ulangi kata sandi</label>
        <input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
        <p className="field__help">Masukkan nilai yang sama.</p>
      </div>
      <p className="login-form__message" aria-live="polite">{state.message}</p>
      <button className="button button--primary" type="submit" disabled={pending} aria-busy={pending}>
        {pending ? <span className="spinner" aria-hidden="true" /> : <KeyRound aria-hidden="true" size={18} />}
        {pending ? "Mengubah" : "Ubah kata sandi"}
      </button>
    </form>
  );
}
