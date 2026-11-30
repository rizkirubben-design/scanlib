import "server-only";

import { getGoogleBooksApiKey } from "@/lib/env";
import type { BookLookup } from "@/lib/domain";
import { normalizeIsbn } from "@/lib/isbn";
import { parseYear } from "./metadata";
import { lookupSlimsBook } from "./slims";

// The form becomes editable after three seconds; don't discard a slow valid hit.
const EXTERNAL_DEADLINE_MS = 12_000;
const GOOGLE_FALLBACK_DELAY_MS = 2_500;
const NOT_LISTED = Symbol("ISBN not listed");

type OpenLibraryResponse = Record<
  string,
  {
    title?: string;
    authors?: Array<{ name?: string }>;
    publishers?: Array<{ name?: string }>;
    publish_date?: string;
    cover?: { small?: string; medium?: string; large?: string };
  }
>;

type GoogleBooksResponse = {
  items?: Array<{
    volumeInfo?: {
      title?: string;
      authors?: string[];
      publisher?: string;
      publishedDate?: string;
      industryIdentifiers?: Array<{ identifier?: string }>;
      imageLinks?: { thumbnail?: string; smallThumbnail?: string };
    };
  }>;
};

function secureCoverUrl(value: string | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.replace(/^http:/, "https:");
  try {
    const url = new URL(normalized);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function fetchJson<T>(url: URL, signal: AbortSignal): Promise<T> {
  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" }, cache: "no-store", signal,
  });
  if (!response.ok) throw new Error("Metadata provider unavailable");
  return (await response.json()) as T;
}

export function mapOpenLibraryBook(
  isbn13: string,
  data: OpenLibraryResponse,
): BookLookup | null {
  const item = data[`ISBN:${isbn13}`];
  if (!item?.title?.trim()) {
    return null;
  }

  return {
    kind: "book",
    source: "open_library",
    localBookId: null,
    categoryId: null,
    isbn13,
    title: item.title.trim(),
    authors: (item.authors ?? [])
      .map((author) => author.name?.trim())
      .filter((name): name is string => Boolean(name)),
    publisher: item.publishers?.[0]?.name?.trim() || null,
    publishYear: parseYear(item.publish_date),
    coverUrl: secureCoverUrl(
      item.cover?.large ?? item.cover?.medium ?? item.cover?.small,
    ),
  };
}

export function mapGoogleBook(
  isbn13: string,
  data: GoogleBooksResponse,
): BookLookup | null {
  const info = data.items?.map((item) => item.volumeInfo).find((volume) =>
    volume?.industryIdentifiers?.some(({ identifier }) => identifier && normalizeIsbn(identifier)?.isbn13 === isbn13),
  );
  if (!info?.title?.trim()) {
    return null;
  }

  return {
    kind: "book",
    source: "google_books",
    localBookId: null,
    categoryId: null,
    isbn13,
    title: info.title.trim(),
    authors: (info.authors ?? []).map((author) => author.trim()).filter(Boolean),
    publisher: info.publisher?.trim() || null,
    publishYear: parseYear(info.publishedDate),
    coverUrl: secureCoverUrl(
      info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail,
    ),
  };
}

export async function lookupExternalBook(isbn13: string, requestSignal?: AbortSignal) {
  const controller = new AbortController();
  const signal = requestSignal ? AbortSignal.any([requestSignal, controller.signal]) : controller.signal;
  const openLibraryUrl = new URL("https://openlibrary.org/api/books");
  openLibraryUrl.searchParams.set("bibkeys", `ISBN:${isbn13}`);
  openLibraryUrl.searchParams.set("format", "json");
  openLibraryUrl.searchParams.set("jscmd", "data");

  const googleUrl = new URL("https://www.googleapis.com/books/v1/volumes");
  googleUrl.searchParams.set("q", `isbn:${isbn13}`);
  googleUrl.searchParams.set("maxResults", "1");
  googleUrl.searchParams.set("fields", "items(volumeInfo(title,authors,publisher,publishedDate,imageLinks,industryIdentifiers))");
  const apiKey = getGoogleBooksApiKey();
  if (apiKey) {
    googleUrl.searchParams.set("key", apiKey);
  }

  let delay: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  const deadline = setTimeout(() => controller.abort(), EXTERNAL_DEADLINE_MS);
  async function primary() {
    const data = await fetchJson<OpenLibraryResponse>(openLibraryUrl, signal);
    const book = mapOpenLibraryBook(isbn13, data);
    if (!book) throw NOT_LISTED;
    return book;
  }
  async function secondary() {
    signal.throwIfAborted();
    const data = await fetchJson<GoogleBooksResponse>(googleUrl, signal);
    const book = mapGoogleBook(isbn13, data);
    if (!book) throw NOT_LISTED;
    return book;
  }
  let slimsUnavailable = false;
  try {
    try {
      const book = await lookupSlimsBook(isbn13, signal);
      if (book) return book;
    } catch {
      slimsUnavailable = true;
    }
    signal.throwIfAborted();
    const preferred = primary();
    // The SLiMS head start also counts toward the Google Books fallback delay.
    const fallbackDelay = Math.max(0, GOOGLE_FALLBACK_DELAY_MS - (Date.now() - startedAt));
    const earlyBook = await Promise.race([
      preferred.catch(() => null),
      new Promise<null>((resolve) => { delay = setTimeout(() => resolve(null), fallbackDelay); }),
    ]);
    if (earlyBook) return earlyBook;
    // Keep a slow primary eligible even if the fallback misses or is rate limited.
    return await Promise.any([preferred, secondary()]);
  } catch (error) {
    if (!slimsUnavailable && error instanceof AggregateError && error.errors.every((reason) => reason === NOT_LISTED)) return null;
    throw error;
  } finally {
    controller.abort();
    clearTimeout(delay);
    clearTimeout(deadline);
  }
}
