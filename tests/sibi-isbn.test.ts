// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookupExternalBook } from "@/lib/books/providers";
import { lookupSibiBook } from "@/lib/books/sibi-isbn";

const isbn = "9780306406157";
const conflict = "9786024377267";
const missing = "9780140327243";

vi.mock("@/lib/books/data/sibi-isbn.json", () => ({ default: [
  { isbn: "0-306-40615-2", title: "Fisika Dasar" },
  { isbn: 9780306406157, title: "Fisika Dasar", writer: "A. Penulis", publisher: "Pusat Perbukuan",
    published_year: "2024-01-01", image: "https://static.buku.kemdikbud.go.id/content/cover.png" },
  { isbn: "978-602-437-726-7", title: "Pita untuk Fita" },
  { isbn: 9786024377267, title: "Jamuan Makan Istimewa" },
  { isbn: "9780140327243 / 9780306406157", title: "ISBN ganda" },
  { isbn: "9780306406158", title: "Checksum salah" },
] }));

beforeEach(() => {
  vi.stubEnv("SIBI_TITLE_SEARCH_ENABLED", "true");
  vi.stubEnv("SLIMS_OPAC_URL", undefined);
  vi.stubEnv("SLIMS_FALLBACK_URLS", "");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("fills an exact ISBN from SIBI without contacting the network", async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  await expect(lookupExternalBook(isbn)).resolves.toMatchObject({
    kind: "book", source: "sibi", isbn13: isbn, title: "Fisika Dasar", authors: ["A. Penulis"],
    publisher: "Pusat Perbukuan", publishYear: 2024, coverUrl: "https://static-sc.cloudapp.web.id/content/cover.png",
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("skips conflicting titles and invalid ISBNs instead of filling in another edition", () => {
  expect(lookupSibiBook(conflict)).toBeNull();
  expect(lookupSibiBook(missing)).toBeNull();
  expect(lookupSibiBook("9780306406158")).toBeNull();
});

it.each([false, true])("uses the other providers when SIBI is unavailable (enabled: %s)", async (enabled) => {
  vi.stubEnv("SIBI_TITLE_SEARCH_ENABLED", String(enabled));
  const scanIsbn = enabled ? conflict : isbn;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
    ["ISBN:" + scanIsbn]: { title: "Open Library book" },
  }));
  vi.stubGlobal("fetch", fetcher);
  await expect(lookupExternalBook(scanIsbn)).resolves.toMatchObject({ source: "open_library", isbn13: scanIsbn });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][0])).toContain("https://openlibrary.org/");
});
