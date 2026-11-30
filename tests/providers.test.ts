import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  lookupExternalBook,
  mapGoogleBook,
  mapOpenLibraryBook,
} from "@/lib/books/providers";

describe("book provider mapping", () => {
  it("maps Open Library metadata", () => {
    expect(
      mapOpenLibraryBook("9780306406157", {
        "ISBN:9780306406157": {
          title: "Sample Physics",
          authors: [{ name: "Example Author" }],
          publishers: [{ name: "Example Press" }],
          publish_date: "1980",
          cover: { large: "https://covers.openlibrary.org/example.jpg" },
        },
      }),
    ).toMatchObject({
      source: "open_library",
      title: "Sample Physics",
      publishYear: 1980,
    });
  });

  it("normalizes Google cover URLs to HTTPS", () => {
    expect(
      mapGoogleBook("9780306406157", {
        items: [
          {
            volumeInfo: {
              title: "Sample Physics",
              industryIdentifiers: [{ identifier: "0-306-40615-2" }],
              imageLinks: { thumbnail: "http://books.google.com/cover.jpg" },
            },
          },
        ],
      })?.coverUrl,
    ).toBe("https://books.google.com/cover.jpg");
  });

  it("rejects an unrelated Google result", () => {
    expect(mapGoogleBook("9780306406157", { items: [{ volumeInfo: {
      title: "Different edition", industryIdentifiers: [{ identifier: "9780140327243" }],
    } }] })).toBeNull();
  });
});

const isbn = "9780306406157";
beforeEach(() => vi.stubEnv("SLIMS_OPAC_URL", undefined));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("provider fallback", () => {
  it("does not discard a slow Open Library hit when Google is rate limited", async () => {
    vi.useFakeTimers();
    const slow = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(new Response(null, { status: 429 })));
    const result = lookupExternalBook(isbn);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetch).toHaveBeenCalledTimes(2);
    slow.resolve(Response.json({ [`ISBN:${isbn}`]: { title: "Fisika" } }));
    expect(await result).toMatchObject({ title: "Fisika", source: "open_library" });
  });

  it("returns an exact Google result and stops the slower request", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      }))
      .mockResolvedValueOnce(Response.json({ items: [{ volumeInfo: {
        title: "Fisika", industryIdentifiers: [{ identifier: isbn }],
      } }] }));
    vi.stubGlobal("fetch", fetcher);
    const result = lookupExternalBook(isbn);
    await vi.advanceTimersByTimeAsync(2500);
    expect(await result).toMatchObject({ source: "google_books", isbn13: isbn });
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it("stops waiting for stalled providers at the external deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener("abort", () => reject(new Error("aborted")));
    })));
    const assertion = expect(lookupExternalBook(isbn)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
  });

  it("reports a miss only if both sources were searched successfully", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ items: [] })));
    expect(await lookupExternalBook(isbn)).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(new Response(null, { status: 429 })));
    await expect(lookupExternalBook(isbn)).rejects.toThrow();
  });
});
