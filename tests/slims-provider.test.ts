// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupExternalBook } from "@/lib/books/providers";
import { lookupSlimsBook } from "@/lib/books/slims";
import { searchByTitle as searchSlimsByTitle } from "@/lib/books/title-search";

const isbn = "9780306406157";
const opac = "https://library.example.org/slims/";
const unej = "https://library.unej.ac.id/";
const unimed = "https://library.unimed.ac.id/";
const kpk = "https://perpustakaan.kpk.go.id/";
const unj = "https://lib.unj.ac.id/slims2/";
const fallbackId = expect.stringMatching(/^fallback-[a-f0-9]{16}$/);
const fallbackCatalog = { id: fallbackId, label: "SLiMS UNIMED (cadangan)" };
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
  vi.stubEnv("SLIMS_FALLBACK_URLS", undefined);
  vi.stubEnv("SLIMS_ISBN_FALLBACK_URL", undefined);
  vi.stubEnv("SLIMS_TITLE_FALLBACK_URL", undefined);
  vi.stubEnv("GOOGLE_BOOKS_API_KEY", undefined);
  vi.stubEnv("SIBI_TITLE_SEARCH_ENABLED", undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("SLiMS ISBN lookup", () => {
  it("races several backups and finds a children's book at KPK after an empty ISBN-13 response", async () => {
    const childrenIsbn = "9786232545410";
    vi.stubEnv("SLIMS_FALLBACK_URLS", [unimed, kpk, unj].join(","));
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.origin === new URL(kpk).origin) {
        return url.searchParams.get("isbn") === "978-623-254-541-0"
          ? slimsResponse({ isbn: "978-623-254-541-0", name: "Gajah Kuning Kecil" }) : new Response("");
      }
      if (url.origin === new URL(unimed).origin) return new Response(null, { status: 503 });
      return url.searchParams.has("isbn") ? slimsResponse({ isbn, name: "Wrong edition" }) : Response.json({});
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupExternalBook(childrenIsbn)).resolves.toMatchObject({
      isbn13: childrenIsbn, title: "Gajah Kuning Kecil", source: "slims",
    });
    expect(fetcher.mock.calls.map(([input]) => new URL(String(input)).origin)).toEqual(
      expect.arrayContaining([new URL(unimed).origin, new URL(kpk).origin, new URL(unj).origin]),
    );
  });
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

  it("continues past UNEJ's empty 200 for a literal ISBN miss without using the title fallback", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(""))
      .mockResolvedValueOnce(slimsResponse({ isbn: "978-0-306-40615-7", name: "Fisika" }))
      .mockResolvedValueOnce(new Response("<html>Unavailable</html>"));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    await expect(lookupSlimsBook(isbn, signal)).resolves.toMatchObject({ isbn13: isbn, source: "slims" });
    expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get("isbn")).toBe("978-0-306-40615-7");
    await expect(lookupSlimsBook(isbn, signal)).rejects.toThrow();
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).origin)).toEqual(Array(3).fill(new URL(unej).origin));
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

  it("finds an exact edition on a later page and fills missing fields from duplicate entries", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ page: 1, total_rows: 3, records_each_page: 2, "@graph": [
        { name: "Unrelated", isbn: "9780140327243", author: "Wrong author" },
        { name: "Embedded digits are not an ISBN", isbn: `00${isbn}99` },
      ] }))
      .mockResolvedValueOnce(slimsResponse(
        { name: "Fisika", isbn: `9780140327243; ${isbn} (pbk.)`, publisher: "First press" },
        { name: "Fisika", isbn: 9780306406157, publisher: "First press", author: [{ name: "A. Penulis" }], datePublished: 1980, image: "cover.jpg" },
      ));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupExternalBook(isbn)).toMatchObject({ source: "slims", isbn13: isbn, title: "Fisika",
      publisher: "First press", authors: ["A. Penulis"], publishYear: 1980, coverUrl: opac + "images/docs/cover.jpg" });
    const next = new URL(String(fetcher.mock.calls[1][0]));
    expect(next.searchParams.get("page")).toBe("2");
    expect(next.searchParams.get("isbn")).toBe(isbn);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("never fills missing fields from conflicting editions that share the scanned ISBN", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(slimsResponse(
      { isbn, name: "Laut", datePublished: 2017 },
      { isbn, name: "Laut", datePublished: 2025, publisher: "Penerbit edisi baru", image: "baru.jpg" },
      { isbn, name: "Buku lain", author: "Penulis lain" },
    )));
    await expect(lookupExternalBook(isbn)).resolves.toMatchObject({ title: "Laut", publishYear: 2017,
      authors: [], publisher: null, coverUrl: null });
  });

  it("matches a 979 ISBN stored with spaces without querying a fictitious ISBN-10", async () => {
    const code = "9791096908028";
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const query = new URL(String(url)).searchParams.get("isbn");
      return query === "979 10 96908 02 8" ? slimsResponse({ name: "Édition", isbn: query }) : slimsResponse();
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupExternalBook(code)).resolves.toMatchObject({ source: "slims", isbn13: code });
    expect(fetcher).toHaveBeenCalledTimes(3);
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
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(await result).toMatchObject({ source: "google_books", title: "Google Books match" });
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher.mock.calls[1][1]?.signal?.aborted).toBe(true);
  });

  it("keeps a slow SLiMS hit after both fallback catalogs miss", async () => {
    vi.useFakeTimers();
    const slow = Promise.withResolvers<Response>();
    const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetcher);
    const result = lookupExternalBook(isbn);
    await vi.advanceTimersByTimeAsync(4500);
    expect(fetcher).toHaveBeenCalledTimes(3);
    slow.resolve(slimsResponse({ isbn, name: "SLiMS only" }));
    await expect(result).resolves.toMatchObject({ title: "SLiMS only", source: "slims" });
  });

  it("aborts stalled SLiMS and fallback searches at the shared deadline", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>(stall);
    vi.stubGlobal("fetch", fetcher);
    const assertion = expect(lookupExternalBook(isbn)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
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

  it("does not claim a miss when an ISBN search was truncated", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => Response.json({
      page: Number(new URL(String(url)).searchParams.get("page") ?? 1),
      total_rows: 1000, records_each_page: 1, "@graph": [{ name: "Not this edition", isbn: "9780140327243" }],
    }));
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupSlimsBook(isbn, new AbortController().signal)).rejects.toThrow(/incomplete/i);
    expect(fetcher.mock.calls.length).toBeLessThan(20);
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

describe("SLiMS title search", () => {
  it("uses a matching UNEJ response without contacting backups", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(slimsResponse({ name: "Fisika" }));
    vi.stubGlobal("fetch", fetcher);
    await expect(searchSlimsByTitle("Fisika", 1, new AbortController().signal)).resolves.toMatchObject({
      page: 1, catalog: { id: "primary", label: "SLiMS UNEJ" },
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("skips empty or failing catalogs in order and pins later pages to the source even if reordered", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    vi.stubEnv("SLIMS_FALLBACK_URLS", [unej + "index.php", "invalid", kpk, unimed, kpk, unj].join(","));
    vi.stubEnv("SLIMS_TITLE_FALLBACK_URL", opac);
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(""))
      .mockResolvedValueOnce(new Response(""))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ page: 1, total_rows: 2, records_each_page: 1, "@graph": [{ name: "Keli kelinci" }] }))
      .mockResolvedValueOnce(Response.json({ page: 2, total_rows: 2, records_each_page: 1, "@graph": [{ name: "Keli kelinci II" }] }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    const first = await searchSlimsByTitle("Keli kelinci", 1, signal);
    expect(first).toMatchObject({
      items: [{ title: "Keli kelinci", isbn13: null }], hasNext: true,
      catalog: { id: fallbackId, label: "SLiMS UNJ (cadangan)" },
      catalogs: [
        { label: "SLiMS UNEJ" }, { label: "SLiMS KPK (cadangan)" },
        { label: "SLiMS UNIMED (cadangan)" }, { label: "SLiMS UNJ (cadangan)" },
      ],
    });
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).origin)).toEqual(
      [unej, kpk, unimed, unj].map((url) => new URL(url).origin),
    );
    vi.stubEnv("SLIMS_FALLBACK_URLS", [unj, kpk, unimed].join(","));
    await expect(searchSlimsByTitle("Keli kelinci", 2, signal, first!.catalog.id)).resolves.toMatchObject({
      catalog: first!.catalog, items: [{ title: "Keli kelinci II" }], hasNext: false,
    });
    expect(fetcher.mock.lastCall?.[0]).toBe(unj + "index.php?search=Search&JSONLD=true&title=Keli+kelinci&page=2");
    vi.stubEnv("SLIMS_FALLBACK_URLS", unimed);
    await expect(searchSlimsByTitle("Keli kelinci", 2, signal, first!.catalog.id)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("aborts a stalled primary after three seconds and tries the original query at UNIMED", async () => {
    vi.useFakeTimers();
    // Node's native AbortSignal.timeout does not use the fake global timer.
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(stall)
      .mockResolvedValueOnce(slimsResponse({ name: "Laut & surat", isbn: "0-306-40615-2", image: "cover.jpg" }));
    vi.stubGlobal("fetch", fetcher);
    const result = searchSlimsByTitle("Laut & surat", 1, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher.mock.calls[1][0]).toBe(unimed + "index.php?search=Search&JSONLD=true&title=Laut+%26+surat");
    await expect(result).resolves.toMatchObject({ page: 1, catalog: fallbackCatalog, items: [
      { title: "Laut & surat", isbn13: isbn, coverUrl: unimed + "images/docs/cover.jpg" },
    ] });
  });

  it("falls back on an unexpected response and keeps subsequent pages on that catalog", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("<html>Unavailable</html>"))
      .mockResolvedValueOnce(Response.json({ page: 1, records_each_page: 1, total_rows: 2, "@graph": [{ name: "Fisika" }] }))
      .mockResolvedValueOnce(Response.json({ page: 2, records_each_page: 1, total_rows: 2, "@graph": [{ name: "Fisika II" }] }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    const first = await searchSlimsByTitle("Fisika", 1, signal);
    expect(first).toMatchObject({ catalog: fallbackCatalog, hasNext: true });
    await expect(searchSlimsByTitle("Fisika", 2, signal, first!.catalog.id)).resolves.toMatchObject({
      page: 2, hasNext: false, catalog: fallbackCatalog, items: [{ title: "Fisika II" }],
    });
    expect(fetcher.mock.calls[2][0]).toBe(unimed + "index.php?search=Search&JSONLD=true&title=Fisika&page=2");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("reports an outage if both catalogs fail and does not switch catalogs during pagination", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    await expect(searchSlimsByTitle("Fisika", 1, signal)).rejects.toThrow("SLiMS OPAC unavailable");
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(searchSlimsByTitle("Fisika", 1, signal, "primary")).rejects.toThrow("SLiMS OPAC unavailable");
    expect(fetcher.mock.calls[2][0]).toBe(unej + "index.php?search=Search&JSONLD=true&title=Fisika");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("allows replacing the default fallback or opting out", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    vi.stubEnv("SLIMS_TITLE_FALLBACK_URL", "");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(slimsResponse());
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    await expect(searchSlimsByTitle("Fisika", 1, signal)).rejects.toThrow("SLiMS OPAC unavailable");
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.stubEnv("SLIMS_TITLE_FALLBACK_URL", opac);
    await expect(searchSlimsByTitle("Fisika", 1, signal)).resolves.toMatchObject({ catalog: { id: fallbackId }, items: [] });
    expect(fetcher.mock.calls[2][0]).toBe(opac + "index.php?search=Search&JSONLD=true&title=Fisika");
  });

  it("requests one page and keeps titled editions without a usable ISBN for manual selection", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ page: 2, records_each_page: 5, total_rows: 11, "@graph": [
      { name: "No identifier", author: { name: ["A"] }, image: "cover%20one.jpg" },
      { name: "Catalog typo", isbn: "9780306406158" },
      { name: "Multiple editions", isbn: `${isbn} / 9780140327243` },
      { name: "One edition", isbn: [isbn, "0-306-40615-2 (pbk.)"] },
      { name: " ", isbn },
    ] }));
    vi.stubGlobal("fetch", fetcher);
    const result = await searchSlimsByTitle("Arts & sciences", 2, new AbortController().signal);
    expect(result).toMatchObject({ page: 2, hasNext: true, items: [
      { title: "No identifier", isbn13: null, authors: ["A"], coverUrl: opac + "images/docs/cover%20one.jpg" },
      { title: "Catalog typo", isbn13: null }, { title: "Multiple editions", isbn13: null },
      { title: "One edition", isbn13: isbn },
    ] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toBe(opac + "index.php?search=Search&JSONLD=true&title=Arts+%26+sciences&page=2");
  });

  it("propagates cancellation to the OPAC without contacting the fallback", async () => {
    vi.stubEnv("SLIMS_OPAC_URL", unej);
    const fetcher = vi.fn<typeof fetch>(stall);
    vi.stubGlobal("fetch", fetcher);
    const controller = new AbortController();
    const result = searchSlimsByTitle("Fisika", 1, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
