"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { borrowSchema, returnSchema } from "@/lib/circulation-validation";

type Result = { ok: true } | { ok: false; message: string };

function refreshCirculation() {
  for (const path of ["/circulation", "/dashboard", "/catalog", "/opac"]) revalidatePath(path);
  revalidatePath("/catalog/[id]", "page");
}

export async function borrowCopyAction(input: unknown): Promise<Result> {
  await requirePermission("circulation:manage");
  const parsed = borrowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Isi kode eksemplar, nama (2–100 karakter), dan kontak (3–120 karakter) yang valid." };
  const supabase = isDemoMode() ? null : await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menyimpan data. Hubungkan Supabase terlebih dahulu." };
  const { error } = await supabase.rpc("borrow_copy", {
    p_copy_code: parsed.data.copyCode,
    p_borrower_name: parsed.data.borrowerName,
    p_borrower_contact: parsed.data.borrowerContact,
  });
  if (error) return { ok: false, message: error.message };
  refreshCirculation();
  return { ok: true };
}

export async function returnCopyAction(input: unknown): Promise<Result> {
  await requirePermission("circulation:manage");
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Transaksi peminjaman tidak valid. Pindai ulang label." };
  const supabase = isDemoMode() ? null : await createClient();
  if (!supabase) return { ok: false, message: "Mode pratinjau tidak menyimpan data. Hubungkan Supabase terlebih dahulu." };
  const { error } = await supabase.rpc("return_copy", { p_loan_id: parsed.data.loanId });
  if (error) return { ok: false, message: error.message };
  refreshCirculation();
  return { ok: true };
}
