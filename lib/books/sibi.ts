import "server-only";

import type { BookLookup, TitleCatalogOption } from "@/lib/domain";
import { normalizeIsbn } from "@/lib/isbn";
import { parseYear } from "./metadata";

const API = "https://api.buku.kemendikdasmen.go.id/api/catalogue/";
const PAGE_SIZE = 10;
const COVER_HOSTS = new Set(["static-sc.cloudapp.web.id", "static.sc.cloudapp.web.id"]);

export function isSibiEnabled() {
  return process.env.SIBI_TITLE_SEARCH_ENABLED === "true";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function coverUrl(value: unknown) {
  try {
    const url = new URL(asText(value));
    if (url.protocol !== "https:" || url.port || url.username || url.password || !url.pathname.startsWith("/content/")) return null;
    // SIBI still returns links to the retired Kemdikbud static host.
    if (url.hostname === "static.buku.kemdikbud.go.id") url.hostname = "static-sc.cloudapp.web.id";
    return COVER_HOSTS.has(url.hostname) && url.href.length <= 1000 ? url.href : null;
  } catch {
    return null;
  }
}

export function mapSibiBook(value: unknown): BookLookup | null {
  const record = asRecord(value);
  const title = asText(record?.title);
  if (!record || !title || title.length > 300) return null;
  // Only copy a single valid ISBN. Blank, invalid and ambiguous fields stay blank.
  const isbn = typeof record.isbn === "number" && Number.isSafeInteger(record.isbn) ? String(record.isbn) : asText(record.isbn);
  // Keep the byline intact; commas may be part of names or degrees.
  const writer = asText(record.writer).replace(/\s+/g, " ");
  return {
    kind: "book", source: "sibi", localBookId: null, categoryId: null,
    isbn13: normalizeIsbn(isbn)?.isbn13 ?? null, title,
    authors: writer ? [writer] : [],
    publisher: asText(record.publisher) || null,
    publishYear: parseYear(record.published_year),
    coverUrl: coverUrl(record.image),
  };
}

function sibiCatalog(option: TitleCatalogOption, endpoint: string, sd = false) {
  return { option, async search(title: string, page: number, signal: AbortSignal) {
    signal.throwIfAborted();
    const url = new URL(endpoint, API);
    const offset = (page - 1) * PAGE_SIZE;
    url.searchParams.set("title", title);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(offset));
    if (sd) url.searchParams.set("level_sd", "");
    const response = await fetch(url.href, {
      cache: "no-store", redirect: "error", headers: { Accept: "application/json" }, signal,
    });
    if (!response.ok) throw new Error("SIBI catalog unavailable");
    const data = asRecord(await response.json());
    const total = data?.totalSize;
    const count = typeof total === "number" || (typeof total === "string" && /^\d+$/.test(total)) ? Number(total) : NaN;
    if (data?.status !== "success" || !Array.isArray(data.results) || data.results.length > PAGE_SIZE ||
        !Number.isSafeInteger(count) || count < 0) throw new Error("Invalid SIBI response");
    return {
      items: data.results.map(mapSibiBook).filter((book) => book !== null),
      hasNext: data.results.length > 0 && offset + data.results.length < count,
    };
  } };
}

export function getSibiTitleCatalogs() {
  return isSibiEnabled() ? [
    sibiCatalog({ id: "sibi-nonteks", label: "SIBI Buku Nonteks" }, "getNonTextBooks"),
    sibiCatalog({ id: "sibi-sd", label: "SIBI Buku Teks SD/MI" }, "getPenggerakTextBooks", true),
  ] : [];
}
