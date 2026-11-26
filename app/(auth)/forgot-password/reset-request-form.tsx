"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import {
  requestPasswordReset,
  type ForgotPasswordState,
} from "@/app/(auth)/forgot-password/actions";

const initialForgotPasswordState: ForgotPasswordState = {
  message: "",
  sent: false,
};

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(
    requestPasswordReset,
    initialForgotPasswordState,
  );

  return (
    <form className="login-form" action={action}>
      <div className="field">
        <label htmlFor="reset-email">Email petugas</label>
        <input
          id="reset-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
        />
        <p className="field__help">Tautan hanya dikirim ke akun yang terdaftar.</p>
      </div>
      <p
        className={state.sent ? "login-form__notice" : "login-form__message"}
        aria-live="polite"
      >
        {state.message}
      </p>
      <button
        className="button button--primary login-form__submit"
        type="submit"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? <span className="spinner" aria-hidden="true" /> : <Mail aria-hidden="true" size={18} />}
        {pending ? "Mengirim" : "Kirim tautan pemulihan"}
      </button>
    </form>
  );
}
