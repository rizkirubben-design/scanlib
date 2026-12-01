"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createAuthAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createAccountSchema, userAccessSchema } from "@/lib/user-access-validation";

export type AccountActionResult = { ok: true } | { ok: false; message: string };

export async function createAccountAction(formData: FormData): Promise<AccountActionResult> {
  await requirePermission("accounts:manage");
  if (!(formData instanceof FormData)) return { ok: false, message: "Data akun tidak valid." };

  const parsed = createAccountSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Data akun tidak valid." };
  }

  const { fullName, email, password } = parsed.data;
  const failure = { ok: false, message: "Akun belum dapat ditambahkan. Coba lagi nanti." } as const;
  try {
    const client = createAuthAdminClient();
    if (!client.ok) return client;

    // The auth.users trigger creates the profile as a member. Role and status
    // changes must still go through the existing admin-only RPC.
    const { data, error } = await client.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error?.code === "email_exists" || error?.code === "user_already_exists") {
      return { ok: false, message: "Email ini sudah terdaftar." };
    }
    if (error?.code === "weak_password") {
      return { ok: false, message: "Kata sandi tidak memenuhi kebijakan Supabase. Gunakan kata sandi yang lebih kuat." };
    }
    if (error || !data?.user?.id) return failure;
  } catch {
    return failure;
  }

  revalidatePath("/settings");
  return { ok: true };
}

export async function updateUserAccessAction(input: unknown): Promise<AccountActionResult> {
  const admin = await requirePermission("accounts:manage");
  const parsed = userAccessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Peran atau status akun tidak valid." };

  const value = parsed.data;
  if (value.userId === admin.id && (value.role !== "admin" || !value.isActive)) {
    return { ok: false, message: "Anda tidak dapat menurunkan peran atau menonaktifkan akun sendiri." };
  }
  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menyimpan data. Hubungkan Supabase terlebih dahulu." };

  const { error } = await supabase.rpc("update_user_access", {
    p_user_id: value.userId,
    p_role: value.role,
    p_is_active: value.isActive,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}
