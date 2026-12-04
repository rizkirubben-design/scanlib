import "server-only";

import { createHash } from "node:crypto";
import { parse } from "isbn3";
import type { BookLookup, TitleCatalogId } from "@/lib/domain";
import { normalizeIsbn } from "@/lib/isbn";
import { parseYear } from "./metadata";

// A fuzzy engine can return many near matches. Never crawl the catalog on a scan.
const MAX_ISBN_PAGES = 3;
const UNEJ_OPAC = "https://library.unej.ac.id/index.php";
const UNIMED_OPAC = "https://library.unimed.ac.id/index.php";
const UNJ_OPAC = "https://lib.unj.ac.id/slims2/index.php";
const KPK_OPAC = "https://perpustakaan.kpk.go.id/index.php";
const CATALOG_NAMES = new Map([
  [UNEJ_OPAC, "UNEJ"], [UNIMED_OPAC, "UNIMED"], [UNJ_OPAC, "UNJ"], [KPK_OPAC, "KPK"],
]);
const MAX_FALLBACK_CATALOGS = 4;
// Public SLiMS OPAC used for title search when nothing is configured (e.g. a bare Vercel project).
// An explicitly empty SLIMS_OPAC_URL disables SLiMS; this default only applies when it is unset.
const DEFAULT_TITLE_OPAC = UNIMED_OPAC;

function getSearchUrl(configuredEndpoint?: string) {
  const endpoint = configuredEndpoint?.trim();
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

function isOpac(url: URL, endpoint: string) {
  return url.origin + url.pathname === endpoint;
}

function getFallbackUrls(primary: URL, legacyEndpoint?: string) {
  const endpoints = process.env.SLIMS_FALLBACK_URLS ?? legacyEndpoint ?? (isOpac(primary, UNEJ_OPAC) ? UNIMED_OPAC : "");
  const seen = new Set([primary.href]);
  const urls: URL[] = [];
  for (const endpoint of endpoints.split(",")) {
    try {
      const url = getSearchUrl(endpoint);
      if (!url || seen.has(url.href)) continue;
      seen.add(url.href);
      urls.push(url);
      if (urls.length === MAX_FALLBACK_CATALOGS) break;
    } catch {
      // An invalid optional endpoint must not disable the other catalogs.
    }
  }
  return urls;
}

function fallbackCatalogId(url: URL): TitleCatalogId {
  // Pin pages to the endpoint, not its position in the configured list.
  return `fallback-${createHash("sha256").update(url.href).digest("hex").slice(0, 16)}`;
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

// The catalog's ISBN/ISSN field can contain multiple identifiers or a binding note.
// Normalize whole identifiers, never a digit substring of an unrelated code.
function catalogIsbns(value: unknown): string[] {
  const isbns = new Set<string>();
  for (const field of Array.isArray(value) ? value : [value]) {
    const text = typeof field === "number" && Number.isSafeInteger(field) ? String(field) : asText(field);
    for (const part of text.replace(/[‐‑–—]/g, "-").split(/[,;|/()[\]\n]+/)) {
      const isbn = normalizeIsbn(part);
      if (isbn) isbns.add(isbn.isbn13);
    }
  }
  return [...isbns];
}

async function fetchPage(url: URL, page: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (page > 1) url.searchParams.set("page", String(page));
  else url.searchParams.delete("page");
  const response = await fetch(url.toString(), {
    headers: { Accept: "application/ld+json, application/json" },
    cache: "no-store", redirect: "error", signal,
  });
  if (!response.ok) throw new Error("SLiMS OPAC unavailable");
  // UNEJ and KPK return 200 with zero bytes for an empty search. A literal
  // miss must not prevent trying the next ISBN format. Keep other errors distinct.
  const body = await response.text();
  if (body === "" && response.status === 200 && (isOpac(url, UNEJ_OPAC) || isOpac(url, KPK_OPAC))) {
    return { records: [], hasNext: false };
  }
  const data = asRecord(JSON.parse(body));
  const records = data?.["@graph"];
  if (!data || !Array.isArray(records)) throw new Error("Invalid SLiMS JSON-LD response");
  if (data.page != null && Number(data.page) !== page) throw new Error("Unexpected SLiMS result page");

  const size = Number(data.records_each_page);
  const hasNext = records.length > 0 && size > 0 && page * size < Number(data.total_rows);
  return { records: records.map(asRecord).filter((record) => record !== null), hasNext };
}

function mapRecord(record: Record<string, unknown>, isbn13: string | null, opac: URL): BookLookup | null {
  const title = asText(record.name);
  if (!title) return null;
  const names = asRecord(record.author)?.name ?? record.author;
  const authors = Array.isArray(names) ? names : asText(names).split(" - ");
  return {
    kind: "book", source: "slims", localBookId: null, categoryId: null,
    isbn13, title,
    authors: authors.map((item) => asText(asRecord(item)?.name ?? item)).filter(Boolean),
    publisher: asText(asRecord(record.publisher)?.name ?? record.publisher) || null,
    publishYear: parseYear(record.datePublished) ?? parseYear(record.dateCreated),
    coverUrl: coverUrl(record.image, opac),
  };
}

// Reprints and even unrelated records can share an ISBN. Never fill a field
// from another result if either record contradicts the other about the edition.
function compatibleMetadata(a: BookLookup, b: BookLookup) {
  return a.title === b.title &&
    (!a.publishYear || !b.publishYear || a.publishYear === b.publishYear) &&
    (!a.publisher || !b.publisher || a.publisher === b.publisher) &&
    (!a.authors.length || !b.authors.length || a.authors.join(", ") === b.authors.join(", "));
}

function titleCatalog(endpoint: URL, id: TitleCatalogId) {
  const path = endpoint.pathname.slice(0, -"/index.php".length);
  const name = `SLiMS ${CATALOG_NAMES.get(endpoint.origin + endpoint.pathname) ?? endpoint.host + path}`;
  return {
    option: { id, label: id === "primary" ? name : `${name} (cadangan)` },
    search: (title: string, page: number, signal: AbortSignal) => fetchTitlePage(new URL(endpoint), title, page, signal),
  };
}

async function fetchTitlePage(url: URL, title: string, page: number, signal: AbortSignal) {
  url.searchParams.set("title", title);
  const { records, hasNext } = await fetchPage(url, page, signal);
  const items = records.map((record) => {
    const isbns = catalogIsbns(record.isbn);
    // Don't guess an edition when an entry lists several different ISBNs.
    return mapRecord(record, isbns.length === 1 ? isbns[0] : null, url);
  }).filter((book) => book !== null);
  return { items, hasNext };
}

export function getSlimsTitleCatalogs() {
  const configured = process.env.SLIMS_OPAC_URL;
  const primary = getSearchUrl(configured === undefined ? DEFAULT_TITLE_OPAC : configured);
  return primary ? [
    titleCatalog(primary, "primary"),
    ...getFallbackUrls(primary, process.env.SLIMS_TITLE_FALLBACK_URL)
      .map((url) => titleCatalog(url, fallbackCatalogId(url))),
  ] : [];
}

export async function lookupSlimsBook(isbn13: string, signal: AbortSignal) {
  const primary = getSearchUrl(process.env.SLIMS_OPAC_URL);
  return primary ? lookupSlimsBookAt(isbn13, primary, signal) : null;
}

export function lookupSlimsFallbackBooks(isbn13: string, signal: AbortSignal) {
  try {
    const primary = getSearchUrl(process.env.SLIMS_OPAC_URL);
    return primary ? getFallbackUrls(primary, process.env.SLIMS_ISBN_FALLBACK_URL)
      .map((url) => lookupSlimsBookAt(isbn13, url, signal)) : [];
  } catch {
    // A malformed primary is already reported by lookupSlimsBook.
    return [];
  }
}

async function lookupSlimsBookAt(isbn13: string, url: URL, signal: AbortSignal) {
  // Some SLiMS search engines compare the stored ISBN verbatim, including hyphens.
  const formatted = parse(isbn13);
  const candidates = new Set([isbn13, formatted?.isbn13h]);
  if (isbn13.startsWith("978")) {
    candidates.add(formatted?.isbn10);
    candidates.add(formatted?.isbn10h);
  }

  candidates.add(formatted?.isbn13h?.replaceAll("-", " "));
  if (isbn13.startsWith("978")) candidates.add(formatted?.isbn10h?.replaceAll("-", " "));

  let truncated = false;
  for (const candidate of candidates) {
    if (!candidate) continue;
    url.searchParams.set("isbn", candidate);
    for (let page = 1; page <= MAX_ISBN_PAGES; page++) {
      const { records, hasNext } = await fetchPage(url, page, signal);
      let match: BookLookup | null = null;
      for (const record of records) {
        if (!catalogIsbns(record.isbn).includes(isbn13)) continue;
        const book = mapRecord(record, isbn13, url);
        if (!book) continue;
        // Duplicate entries for the same ISBN can have complementary metadata.
        if (!match) match = book;
        else if (compatibleMetadata(match, book)) {
          if (!match.authors.length) match.authors = book.authors;
          match.publisher ??= book.publisher;
          match.publishYear ??= book.publishYear;
          match.coverUrl ??= book.coverUrl;
        }
      }
      if (match) return match;
      if (!hasNext) break;
      if (page === MAX_ISBN_PAGES) truncated = true;
    }
  }
  if (truncated) throw new Error("Incomplete SLiMS ISBN search");
  return null;
}
