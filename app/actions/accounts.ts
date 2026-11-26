"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userAccessSchema } from "@/lib/user-access-validation";

export async function updateUserAccessAction(input: unknown): Promise<
  { ok: true } | { ok: false; message: string }
> {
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
