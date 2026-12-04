import "server-only";

import type { TitleCatalogId, TitleSearchPage, TitleSearchResult } from "@/lib/domain";
import { EXTERNAL_DEADLINE_MS } from "./metadata";
import { getSibiTitleCatalogs } from "./sibi";
import { getSlimsTitleCatalogs } from "./slims";

// Whether the title-search button should be offered at all.
export function hasTitleCatalogs() {
  const sibi = getSibiTitleCatalogs();
  // An invalid SLiMS setting must not hide the independent SIBI catalogs.
  try {
    return getSlimsTitleCatalogs().length > 0 || sibi.length > 0;
  } catch {
    return sibi.length > 0;
  }
}

export async function searchByTitle(
  title: string, page: number, requestSignal: AbortSignal, catalog?: TitleCatalogId,
): Promise<TitleSearchResult | null> {
  const sibi = getSibiTitleCatalogs();
  // An invalid SLiMS setting must not prevent using the independent SIBI catalogs.
  let slims: ReturnType<typeof getSlimsTitleCatalogs> = [];
  try {
    slims = getSlimsTitleCatalogs();
  } catch (error) {
    if (!sibi.length) throw error;
  }
  const catalogs = [...slims, ...sibi];
  if (!catalogs.length) return null;
  const options = catalogs.map(({ option }) => option);
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(EXTERNAL_DEADLINE_MS)]);

  // A page from another catalog is not a continuation of the current results.
  if (catalog || page > 1) {
    const selected = catalog ? catalogs.find(({ option }) => option.id === catalog) : catalogs[0];
    if (!selected) return null;
    const result = await selected.search(title, page, signal);
    return { ...result, page, catalog: selected.option, catalogs: options };
  }

  let emptyPage: TitleSearchPage | undefined;
  let lastError: unknown;
  for (const [index, { search, option }] of catalogs.entries()) {
    if (signal.aborted) break;
    // With SIBI enabled, leave time for both of its collections even with four SLiMS backups.
    const timeout = option.id === "primary" ? 3_000 : sibi.length ? 1_500 : 2_000;
    const attempt = index === catalogs.length - 1 ? signal : AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
    try {
      const result = { ...await search(title, page, attempt), page, catalog: option };
      if (result.items.length) return { ...result, catalogs: options };
      emptyPage ??= result;
    } catch (error) {
      lastError = error;
    }
  }
  requestSignal.throwIfAborted();
  if (emptyPage) return { ...emptyPage, catalogs: options };
  signal.throwIfAborted();
  throw lastError;
}
