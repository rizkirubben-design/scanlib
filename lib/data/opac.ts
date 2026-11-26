import "server-only";

import { isDemoMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { PublicCatalogBook } from "@/lib/circulation";

// These RPCs are equally safe with an anonymous or authenticated session.
// Never reuse the staff catalog queries for a public route.
export async function getPublicLibraryName() {
  const supabase = isDemoMode() ? null : await createClient();
  if (!supabase) return "Perpustakaan";
  const { data, error } = await supabase.rpc("public_library_info");
  if (error) throw new Error("Informasi perpustakaan tidak dapat dimuat.");
  return String(data || "Perpustakaan");
}

export async function searchPublicCatalog(filters: { query: string; availableOnly: boolean; page: number }) {
  const supabase = isDemoMode() ? null : await createClient();
  const pageSize = 20;
  if (!supabase) return { items: [] as PublicCatalogBook[], total: 0, pageSize };
  const { data, error } = await supabase.rpc("search_public_catalog", {
    p_query: filters.query || null,
    p_available_only: filters.availableOnly,
    p_limit: pageSize,
    p_offset: (filters.page - 1) * pageSize,
  });
  if (error) throw new Error("Katalog publik tidak dapat dimuat.");
  const result = data as { items: PublicCatalogBook[]; total: number };
  return { ...result, pageSize };
}
