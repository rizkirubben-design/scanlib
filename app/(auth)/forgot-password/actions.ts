"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ForgotPasswordState = { message: string; sent: boolean };

export async function requestPasswordReset(
  _state: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const parsed = z.email().safeParse(formData.get("email"));
  if (!parsed.success) {
    return { message: "Masukkan alamat email yang valid.", sent: false };
  }

  const supabase = await createClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (!supabase || !siteUrl) {
    return {
      message: "Supabase atau URL situs belum dikonfigurasi.",
      sent: false,
    };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
  });

  if (error) {
    return {
      message: "Tautan pemulihan belum dapat dikirim. Coba lagi nanti.",
      sent: false,
    };
  }

  return {
    message:
      "Jika email tersebut terdaftar, tautan pemulihan telah dikirim.",
    sent: true,
  };
}
