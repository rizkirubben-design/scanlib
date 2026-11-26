"use client";

import { useActionState } from "react";
import { LogIn } from "lucide-react";
import {
  loginAction,
  type LoginState,
} from "@/app/(auth)/login/actions";

const initialLoginState: LoginState = { message: "" };

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, action, pending] = useActionState(
    loginAction,
    initialLoginState,
  );

  return (
    <form className="login-form" action={action} noValidate>
      <input type="hidden" name="next" value={nextPath} />
      <div className="field">
        <label htmlFor="email">Email petugas</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          aria-invalid={Boolean(state.errors?.email)}
          aria-describedby="email-help"
        />
        <p
          id="email-help"
          className={`field__help${state.errors?.email ? " field__help--error" : ""}`}
        >
          {state.errors?.email?.[0] ?? "Gunakan akun yang diundang oleh admin."}
        </p>
      </div>
      <div className="field">
        <label htmlFor="password">Kata sandi</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={8}
          aria-invalid={Boolean(state.errors?.password)}
          aria-describedby="password-help"
        />
        <p
          id="password-help"
          className={`field__help${state.errors?.password ? " field__help--error" : ""}`}
        >
          {state.errors?.password?.[0] ?? "Minimal 8 karakter."}
        </p>
      </div>
      <p className="login-form__message" aria-live="polite">
        {state.message}
      </p>
      <button
        className="button button--primary login-form__submit"
        type="submit"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? <span className="spinner" aria-hidden="true" /> : <LogIn aria-hidden="true" size={18} />}
        {pending ? "Memeriksa akun" : "Masuk"}
      </button>
    </form>
  );
}
