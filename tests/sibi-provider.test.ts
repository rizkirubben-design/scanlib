// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookupExternalBook } from "@/lib/books/providers";
import { searchByTitle } from "@/lib/books/title-search";

const isbn = "9780306406157";
const opac = "https://slims.example.test/";
const api = "https://api.buku.kemendikdasmen.go.id/api/catalogue/";
const cover = "https://static-sc.cloudapp.web.id/content/image/covernonteks/bermain.png";
const noIsbn = { title: " Bermain Tenda ", writer: "Dra. Enah Suminah, M.Pd", isbn: "", image: cover };
const emptySlims = () => Response.json({ "@graph": [] });
const sibi = (results: unknown[], totalSize: number | string = results.length) => Response.json({ status: "success", results, totalSize });
const signal = () => new AbortController().signal;

beforeEach(() => {
  vi.stubEnv("SLIMS_OPAC_URL", opac);
  vi.stubEnv("SLIMS_FALLBACK_URLS", "");
  vi.stubEnv("SIBI_TITLE_SEARCH_ENABLED", "true");
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("tries SIBI after a SLiMS miss and maps a book without an ISBN", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(emptySlims()).mockResolvedValueOnce(sibi([noIsbn]));
  vi.stubGlobal("fetch", fetcher);
  await expect(searchByTitle("Bermain", 1, signal())).resolves.toMatchObject({
    catalog: { id: "sibi-nonteks", label: "SIBI Buku Nonteks" },
    catalogs: [{ id: "primary" }, { id: "sibi-nonteks" }, { id: "sibi-sd" }],
    items: [{ title: "Bermain Tenda", authors: [noIsbn.writer], source: "sibi", isbn13: null, coverUrl: cover }],
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.lastCall?.[0]).toBe(api + "getNonTextBooks?title=Bermain&limit=10&offset=0");
  expect(fetcher.mock.lastCall?.[1]).toMatchObject({ redirect: "error" });
});

it("keeps pagination on SIBI SD/MI and only accepts valid single ISBNs and trusted cover URLs", async () => {
  vi.stubEnv("SLIMS_OPAC_URL", undefined);
  const results = Array.from({ length: 10 }, (_, i) => ({ title: `Bahasa Indonesia ${i}`, isbn: "0-306-40615-2",
    published_year: "2024-01-01", writer: "A,\nB", publisher: " Pusat Perbukuan " }));
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(sibi(results, "12")).mockResolvedValueOnce(sibi([
    { title: "Ambigu", isbn: isbn + " / 9780140327243", image: cover.replace("https:", "http:") },
    { title: "Tidak valid", isbn: "9780306406158", image: "https://example.test/content/cover.png" },
  ], "12"));
  vi.stubGlobal("fetch", fetcher);
  const first = await searchByTitle("Bahasa Indonesia", 1, signal(), "sibi-sd");
  expect(first).toMatchObject({ hasNext: true, items: expect.arrayContaining([
    expect.objectContaining({ isbn13: isbn, publishYear: 2024, publisher: "Pusat Perbukuan", authors: ["A, B"] }),
  ]) });
  await expect(searchByTitle("Bahasa Indonesia", 2, signal(), first!.catalog.id)).resolves.toMatchObject({
    hasNext: false, catalog: { id: "sibi-sd" }, items: [{ isbn13: null, coverUrl: null }, { isbn13: null, coverUrl: null }],
  });
  expect(fetcher.mock.calls.map(([input]) => input)).toEqual([0, 10].map((offset) =>
    api + `getPenggerakTextBooks?title=Bahasa+Indonesia&limit=10&offset=${offset}&level_sd=`));
});

it("distinguishes an empty SIBI search from an invalid upstream response", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(sibi([])).mockResolvedValueOnce(Response.json({ status: "error", results: [], totalSize: 0 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(searchByTitle("Tidak ada", 1, signal(), "sibi-nonteks")).resolves.toMatchObject({ items: [], hasNext: false });
  await expect(searchByTitle("Tidak ada", 1, signal(), "sibi-nonteks")).rejects.toThrow("Invalid SIBI response");
});

it("respects the shared twelve-second limit even when all preceding catalogs stall", async () => {
  vi.stubEnv("SLIMS_FALLBACK_URLS", [1, 2, 3, 4].map((i) => `https://slims${i}.example.test`).join(","));
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
    return controller.signal;
  });
  const fetcher = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
    const signal = init!.signal!;
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  vi.stubGlobal("fetch", fetcher);
  const result = expect(searchByTitle("Bahasa Indonesia", 1, signal())).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(10_500);
  expect(fetcher).toHaveBeenCalledTimes(7);
  expect(String(fetcher.mock.calls[6][0])).toContain("getPenggerakTextBooks");
  expect(fetcher.mock.lastCall?.[1]?.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1_500);
  await result;
  expect(fetcher.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
});

it("does not query the SIBI API when the scan misses the ISBN snapshot", async () => {
  vi.stubEnv("SLIMS_OPAC_URL", undefined);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ["ISBN:" + isbn]: { title: "Open Library book" } }));
  vi.stubGlobal("fetch", fetcher);
  await expect(lookupExternalBook(isbn)).resolves.toMatchObject({ source: "open_library" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][0])).toContain("https://openlibrary.org/");
});
