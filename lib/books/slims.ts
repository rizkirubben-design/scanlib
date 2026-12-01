import "server-only";

import { parse } from "isbn3";
import type { BookLookup, SlimsTitleCatalog, SlimsTitlePage } from "@/lib/domain";
import { normalizeIsbn } from "@/lib/isbn";
import { EXTERNAL_DEADLINE_MS, parseYear } from "./metadata";

// A fuzzy engine can return many near matches. Never crawl the catalog on a scan.
const MAX_ISBN_PAGES = 3;
const UNEJ_OPAC = "https://library.unej.ac.id/index.php";
const UNIMED_OPAC = "https://library.unimed.ac.id/index.php";
const TITLE_PRIMARY_TIMEOUT_MS = 3_000;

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

function getTitleFallbackUrl(primary: URL) {
  const endpoint = process.env.SLIMS_TITLE_FALLBACK_URL ?? (isOpac(primary, UNEJ_OPAC) ? UNIMED_OPAC : undefined);
  try {
    const fallback = getSearchUrl(endpoint);
    return fallback && fallback.href !== primary.href ? fallback : null;
  } catch {
    // An invalid optional endpoint must not disable the primary catalog.
    return null;
  }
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
  // UNEJ's OPAC returns 200 with zero bytes for an empty search. A literal
  // miss must not prevent trying the next ISBN format. Keep other errors distinct.
  const body = await response.text();
  if (body === "" && response.status === 200 && isOpac(url, UNEJ_OPAC)) {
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

async function fetchTitlePage(url: URL, title: string, page: number, id: SlimsTitleCatalog, signal: AbortSignal): Promise<SlimsTitlePage> {
  url.searchParams.set("title", title);
  const { records, hasNext } = await fetchPage(url, page, signal);
  const items = records.map((record) => {
    const isbns = catalogIsbns(record.isbn);
    // Don't guess an edition when an entry lists several different ISBNs.
    return mapRecord(record, isbns.length === 1 ? isbns[0] : null, url);
  }).filter((book) => book !== null);
  const name = isOpac(url, UNEJ_OPAC) ? "SLiMS UNEJ" : isOpac(url, UNIMED_OPAC) ? "SLiMS UNIMED" : "SLiMS";
  return { items, page, hasNext, catalog: { id, label: id === "fallback" ? `${name} (cadangan)` : name } };
}

export async function searchSlimsByTitle(
  title: string, page: number, requestSignal: AbortSignal, catalog?: SlimsTitleCatalog,
): Promise<SlimsTitlePage | null> {
  const primary = getSearchUrl(process.env.SLIMS_OPAC_URL);
  if (!primary) return null;

  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(EXTERNAL_DEADLINE_MS)]);
  const fallback = getTitleFallbackUrl(primary);
  if (catalog === "fallback") return fallback ? fetchTitlePage(fallback, title, page, "fallback", signal) : null;
  // A page from another catalog is not a continuation of the current results.
  if (!fallback || catalog === "primary" || page > 1) return fetchTitlePage(primary, title, page, "primary", signal);

  try {
    const primarySignal = AbortSignal.any([signal, AbortSignal.timeout(TITLE_PRIMARY_TIMEOUT_MS)]);
    return await fetchTitlePage(primary, title, page, "primary", primarySignal);
  } catch {
    signal.throwIfAborted();
    return fetchTitlePage(fallback, title, page, "fallback", signal);
  }
}

export async function lookupSlimsBook(isbn13: string, signal: AbortSignal) {
  const url = getSearchUrl(process.env.SLIMS_OPAC_URL);
  if (!url) return null;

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
