import "server-only";

import { parse } from "isbn3";
import type { BookLookup } from "@/lib/domain";
import { normalizeIsbn } from "@/lib/isbn";
import { parseYear } from "./metadata";

const SLIMS_TIMEOUT_MS = 2_000;

function getSearchUrl() {
  const endpoint = process.env.SLIMS_OPAC_URL?.trim();
  if (!endpoint) return null;

  const url = new URL(endpoint);
  const allowedProtocol = url.protocol === "https:" ||
    (url.protocol === "http:" && process.env.NODE_ENV !== "production");
  if (!allowedProtocol || url.username || url.password) {
    throw new Error("Invalid SLiMS OPAC URL");
  }
  if (!url.pathname.endsWith("/index.php")) {
    url.pathname = url.pathname.replace(/\/$/, "") + "/index.php";
  }
  url.hash = "";
  url.search = "";
  url.searchParams.set("search", "Search");
  url.searchParams.set("JSONLD", "true");
  return url;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function coverUrl(value: unknown, opac: URL) {
  if (opac.protocol !== "https:" || !asText(value)) return null;

  try {
    // SLiMS sends a PHP urlencode()-encoded filename, not an image URL.
    const filename = decodeURIComponent(asText(value).replaceAll("+", " ")).trim();
    if (!filename || filename === "." || filename === ".." || /[/\\]/.test(filename)) return null;
    const url = new URL("images/docs/" + encodeURIComponent(filename), opac).href;
    return url.length <= 1000 ? url : null;
  } catch {
    return null;
  }
}

function mapSearchResult(isbn13: string, data: unknown, opac: URL): BookLookup | null {
  const records: unknown = asRecord(data)?.["@graph"];
  if (!Array.isArray(records)) throw new Error("Invalid SLiMS JSON-LD response");

  for (const entry of records) {
    const record = asRecord(entry);
    if (!record || normalizeIsbn(asText(record.isbn))?.isbn13 !== isbn13) continue;
    const title = asText(record.name);
    if (!title) continue;

    // SLiMS's default engine returns author.name[], while its fuzzy engine returns a string.
    const names = asRecord(record.author)?.name ?? record.author;
    const authors = Array.isArray(names) ? names : asText(names).split(" - ");
    return {
      kind: "book",
      source: "slims",
      localBookId: null,
      categoryId: null,
      isbn13,
      title,
      authors: authors.map(asText).filter(Boolean),
      publisher: asText(asRecord(record.publisher)?.name ?? record.publisher) || null,
      publishYear: parseYear(record.datePublished) ?? parseYear(record.dateCreated),
      coverUrl: coverUrl(record.image, opac),
    };
  }
  return null;
}

export async function lookupSlimsBook(isbn13: string, requestSignal: AbortSignal) {
  const url = getSearchUrl();
  if (!url) return null;

  // Some SLiMS search engines compare the stored ISBN verbatim, including hyphens.
  const formatted = parse(isbn13);
  const candidates = new Set([isbn13, formatted?.isbn13h]);
  if (isbn13.startsWith("978")) {
    candidates.add(formatted?.isbn10);
    candidates.add(formatted?.isbn10h);
  }

  const controller = new AbortController();
  const signal = AbortSignal.any([requestSignal, controller.signal]);
  const timeout = setTimeout(() => controller.abort(), SLIMS_TIMEOUT_MS);
  try {
    for (const candidate of candidates) {
      if (!candidate) continue;
      signal.throwIfAborted();
      url.searchParams.set("isbn", candidate);
      const response = await fetch(url.toString(), {
        headers: { Accept: "application/ld+json, application/json" },
        cache: "no-store",
        redirect: "error",
        signal,
      });
      if (!response.ok) throw new Error("SLiMS OPAC unavailable");
      const book = mapSearchResult(isbn13, await response.json(), url);
      if (book) return book;
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
