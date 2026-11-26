import "server-only";

import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isUserRole } from "@/lib/permissions";
import type { UserAccount } from "@/lib/domain";

export async function getUserAccounts(): Promise<UserAccount[]> {
  await requirePermission("accounts:manage");
  const supabase = await createClient();
  if (!supabase) return [];

  const { data, error } = await supabase.from("profiles")
    .select("id, full_name, role, is_active")
    .order("full_name");
  if (error) throw new Error("Daftar akun tidak dapat dimuat.");

  return (data ?? []).map((row) => {
    if (!isUserRole(row.role)) throw new Error("Peran akun tidak dikenali.");
    return { id: row.id, name: row.full_name, role: row.role, isActive: row.is_active };
  });
}
