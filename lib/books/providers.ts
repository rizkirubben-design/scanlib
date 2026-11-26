import "server-only";

import { getGoogleBooksApiKey } from "@/lib/env";
import type { BookLookup } from "@/lib/domain";

const LOOKUP_BUDGET_MS = 2700;
const OPEN_LIBRARY_BUDGET_MS = 1500;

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
      imageLinks?: { thumbnail?: string; smallThumbnail?: string };
    };
  }>;
};

function parseYear(value: string | undefined) {
  const match = value?.match(/\b(1[0-9]{3}|20[0-9]{2}|21[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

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

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T | null> {
  if (timeoutMs <= 0) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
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
  const info = data.items?.[0]?.volumeInfo;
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

export async function lookupExternalBook(isbn13: string) {
  const startedAt = Date.now();
  const openLibraryUrl = new URL("https://openlibrary.org/api/books");
  openLibraryUrl.searchParams.set("bibkeys", `ISBN:${isbn13}`);
  openLibraryUrl.searchParams.set("format", "json");
  openLibraryUrl.searchParams.set("jscmd", "data");

  const openLibraryData = await fetchJson<OpenLibraryResponse>(
    openLibraryUrl.toString(),
    OPEN_LIBRARY_BUDGET_MS,
  );
  const openLibraryBook = openLibraryData
    ? mapOpenLibraryBook(isbn13, openLibraryData)
    : null;

  if (openLibraryBook) {
    return openLibraryBook;
  }

  const elapsed = Date.now() - startedAt;
  const remaining = LOOKUP_BUDGET_MS - elapsed;
  if (remaining <= 0) {
    return null;
  }

  const googleUrl = new URL("https://www.googleapis.com/books/v1/volumes");
  googleUrl.searchParams.set("q", `isbn:${isbn13}`);
  googleUrl.searchParams.set("maxResults", "1");
  googleUrl.searchParams.set("projection", "lite");
  const apiKey = getGoogleBooksApiKey();
  if (apiKey) {
    googleUrl.searchParams.set("key", apiKey);
  }

  const googleData = await fetchJson<GoogleBooksResponse>(
    googleUrl.toString(),
    remaining,
  );
  return googleData ? mapGoogleBook(isbn13, googleData) : null;
}
