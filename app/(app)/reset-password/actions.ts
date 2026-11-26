"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ResetPasswordState = { message: string };

export async function updatePassword(
  _state: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  await requireUser();
  const schema = z
    .object({
      password: z.string().min(8, "Kata sandi minimal 8 karakter."),
      confirmation: z.string(),
    })
    .refine((value) => value.password === value.confirmation, {
      message: "Konfirmasi kata sandi tidak sama.",
      path: ["confirmation"],
    });
  const parsed = schema.safeParse({
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });
  if (!parsed.success) {
    return { message: parsed.error.issues[0]?.message ?? "Kata sandi tidak valid." };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { message: "Supabase belum dikonfigurasi." };
  }
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    return { message: "Kata sandi belum dapat diubah. Minta tautan baru." };
  }
  await supabase.auth.signOut();
  redirect("/login?reset=success");
}
