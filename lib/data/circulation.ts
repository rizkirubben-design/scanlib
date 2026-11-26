import "server-only";

import { requirePermission } from "@/lib/auth";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { LoanFilter, LoanRecord } from "@/lib/circulation";
import { findLocalCopyByCode } from "@/lib/data/inventory";

export async function getCirculationMetrics() {
  await requirePermission("circulation:manage");
  const supabase = isDemoMode() ? null : await createClient();
  if (!supabase) return { active: 0, overdue: 0, returned: 0 };
  const results = await Promise.all([
    supabase.from("loans").select("id", { count: "exact", head: true }).is("returned_at", null),
    supabase.from("loan_records").select("id", { count: "exact", head: true }).eq("status", "terlambat"),
    supabase.from("loans").select("id", { count: "exact", head: true }).not("returned_at", "is", null),
  ]);
  if (results.some((result) => result.error)) throw new Error("Ringkasan sirkulasi tidak dapat dimuat.");
  return { active: results[0].count ?? 0, overdue: results[1].count ?? 0, returned: results[2].count ?? 0 };
}

export async function searchLoans(filters: { query?: string; status: LoanFilter; page: number }) {
  await requirePermission("circulation:manage");
  const supabase = isDemoMode() ? null : await createClient();
  const pageSize = 20;
  if (!supabase) return { items: [] as LoanRecord[], total: 0, pageSize };
  const { data, error } = await supabase.rpc("search_loans", {
    p_query: filters.query?.trim() || null,
    p_status: filters.status,
    p_limit: pageSize,
    p_offset: (filters.page - 1) * pageSize,
  });
  if (error) throw new Error("Daftar peminjaman tidak dapat dimuat.");
  const result = data as { items: LoanRecord[]; total: number };
  return { ...result, pageSize };
}

export async function getCirculationCopy(code: string) {
  await requirePermission("circulation:manage");
  if (isDemoMode()) return null;
  const copy = await findLocalCopyByCode(code);
  if (!copy) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("loan_records").select("*")
    .eq("copy_id", copy.copyId).is("returned_at", null).maybeSingle();
  if (error) throw new Error("Transaksi eksemplar tidak dapat dimuat.");
  return { copy, loan: data as LoanRecord | null };
}
