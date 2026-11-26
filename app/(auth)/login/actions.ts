"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getUserFromClient } from "@/lib/auth";
import { getSafeRedirectPath } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const loginSchema = z.object({
  email: z.email("Masukkan alamat email yang valid."),
  password: z.string().min(8, "Kata sandi minimal 8 karakter."),
  next: z.string().optional(),
});

export type LoginState = {
  message: string;
  errors?: {
    email?: string[];
    password?: string[];
  };
};

export async function loginAction(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const validated = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });

  if (!validated.success) {
    return {
      message: "Periksa kembali data masuk.",
      errors: validated.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return {
      message:
        "Supabase belum dikonfigurasi. Isi variabel lingkungan sebelum masuk.",
    };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: validated.data.email,
    password: validated.data.password,
  });

  if (error) {
    return {
      message: "Email atau kata sandi tidak cocok.",
    };
  }

  const user = await getUserFromClient(supabase);
  if (!user) {
    await supabase.auth.signOut();
    return { message: "Akun belum aktif atau akses belum tersedia. Hubungi admin." };
  }

  redirect(getSafeRedirectPath(validated.data.next, user.role));
}
