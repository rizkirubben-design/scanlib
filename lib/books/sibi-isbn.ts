import "server-only";

import type { BookLookup } from "@/lib/domain";
import snapshot from "./data/sibi-isbn.json";
import { isSibiEnabled, mapSibiBook } from "./sibi";

function buildIndex(records: readonly unknown[]) {
  const byIsbn = new Map<string, BookLookup>();
  const conflicts = new Set<string>();
  for (const record of records) {
    const book = mapSibiBook(record);
    if (!book?.isbn13) continue;
    const isbn = book.isbn13;
    const existing = byIsbn.get(isbn);
    if (!existing) {
      byIsbn.set(isbn, book);
    } else if (titleKey(existing.title) !== titleKey(book.title)) {
      // SIBI occasionally assigns the same ISBN to different titles. Don't guess.
      conflicts.add(isbn);
    } else if (completeness(book) > completeness(existing)) {
      byIsbn.set(isbn, book);
    }
  }
  for (const isbn of conflicts) byIsbn.delete(isbn);
  return byIsbn;
}

function titleKey(title: string) {
  return title.toLowerCase().replace(/\s+/g, " ");
}

function completeness(book: BookLookup) {
  return Number(!!book.authors.length) + Number(!!book.publisher) + Number(!!book.publishYear) + Number(!!book.coverUrl);
}

let index: Map<string, BookLookup> | undefined;

export function lookupSibiBook(isbn13: string) {
  if (!isSibiEnabled()) return null;
  index ??= buildIndex(snapshot);
  return index.get(isbn13) ?? null;
}
