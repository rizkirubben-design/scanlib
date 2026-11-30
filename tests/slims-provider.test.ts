// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupExternalBook } from "@/lib/books/providers";

const isbn = "9780306406157";
const opac = "https://library.example.org/slims/";
const openLibrary = { ["ISBN:" + isbn]: { title: "Open Library match" } };
const googleBooks = { items: [{ volumeInfo: {
  title: "Google Books match", industryIdentifiers: [{ identifier: isbn }],
} }] };

function slimsResponse(...records: unknown[]) {
  return Response.json({ "@context": "http://schema.org", "@graph": records });
}

function stall(_url: string | URL | Request, init?: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    const signal = init!.signal!;
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

beforeEach(() => {
  vi.stubEnv("SLIMS_OPAC_URL", opac);
  vi.stubEnv("GOOGLE_BOOKS_API_KEY", undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("SLiMS ISBN lookup", () => {
  it("looks up the public JSON-LD feed first and maps an exact edition, ignoring earlier unrelated records", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(slimsResponse(
      { isbn: "9780140327243", name: "Different edition" },
      { isbn, name: " " },
      { isbn: "0-306-40615-2", name: " Fisika ", author: { name: [" A. Penulis ", "B. Penulis", ""] },
        publisher: " Pustaka ", dateCreated: "[1980]", image: "sampul+fisika.jpg" },
    ));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupExternalBook(isbn)).toEqual({
      kind: "book", isbn13: isbn, title: "Fisika", authors: ["A. Penulis", "B. Penulis"],
      publisher: "Pustaka", publishYear: 1980, coverUrl: opac + "images/docs/sampul%20fisika.jpg",
      source: "slims", categoryId: null, localBookId: null,
    });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      opac + "index.php?search=Search&JSONLD=true&isbn=" + isbn,
      expect.objectContaining({
        cache: "no-store", redirect: "error", headers: { Accept: "application/ld+json, application/json" },
      }),
    );
  });

  it("tries hyphenated ISBN-13 and ISBN-10 variants when the catalog compares stored text", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", opac + "index.php?p=home");
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const query = new URL(String(input)).searchParams;
      if (query.get("isbn") !== "0-306-40615-2") return slimsResponse();
      return slimsResponse({ isbn: query.get("isbn"), name: "Fisika", author: "A. Penulis - B. Penulis",
        publisher: null, datePublished: 1980, image: "https%3A%2F%2Funtrusted.example.org%2Fcover.jpg" });
    });
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupExternalBook(isbn)).toMatchObject({
      source: "slims", authors: ["A. Penulis", "B. Penulis"], publisher: null,
      publishYear: 1980, coverUrl: null,
    });
    expect(fetcher.mock.calls.map(([input]) => new URL(String(input)).searchParams.get("isbn"))).toEqual([
      isbn, "978-0-306-40615-7", "0306406152", "0-306-40615-2",
    ]);
    expect(fetcher.mock.calls.every(([input]) => new URL(String(input)).pathname === "/slims/index.php")).toBe(true);
  });

  it("still uses Open Library after SLiMS returns only other editions", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) =>
      String(input).startsWith(opac)
        ? slimsResponse({ isbn: "9780140327243", name: "Wrong edition" })
        : Response.json(openLibrary),
    );
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupExternalBook(isbn)).toMatchObject({ source: "open_library", title: "Open Library match" });
    expect(new URL(String(fetcher.mock.lastCall?.[0])).origin).toBe("https://openlibrary.org");
  });

  it("starts fallbacks on time even when SLiMS and Open Library stall", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(stall).mockImplementationOnce(stall)
      .mockResolvedValueOnce(Response.json(googleBooks));
    vi.stubGlobal("fetch", fetcher);
    const result = lookupExternalBook(isbn);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(await result).toMatchObject({ source: "google_books", title: "Google Books match" });
    expect(fetcher.mock.calls[1][1]?.signal?.aborted).toBe(true);
  });

  it("does not contact fallbacks after the request is cancelled", async () => {
    const fetcher = vi.fn<typeof fetch>(stall);
    vi.stubGlobal("fetch", fetcher);
    const controller = new AbortController();
    const result = lookupExternalBook(isbn, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports a miss if all configured sources respond without a match", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (input) =>
      String(input).startsWith(opac) ? slimsResponse() : Response.json({}),
    ));
    await expect(lookupExternalBook(isbn)).resolves.toBeNull();
  });

  it.each([
    () => new Response(null, { status: 503 }),
    () => new Response("<html>JSON-LD is off</html>"),
    () => Response.json({ error: "JSON-LD is off" }),
  ])("tries the existing providers if SLiMS is unavailable", async (unavailable) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json(googleBooks));
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupExternalBook(isbn)).resolves.toMatchObject({ source: "google_books" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("does not report a confirmed miss if the SLiMS lookup failed", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ items: [] })));
    await expect(lookupExternalBook(isbn)).rejects.toThrow();
  });

  it("preserves the existing providers when the optional URL is unset", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", undefined);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(openLibrary));
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupExternalBook(isbn)).resolves.toMatchObject({ source: "open_library" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain("https://openlibrary.org/");
  });
});
