import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInventoryAction } from "@/app/actions/inventory";
import { ScanWorkbench } from "@/features/scanner/scan-workbench";

vi.mock("@/app/actions/inventory", () => ({ createInventoryAction: vi.fn() }));

const isbn = "9780306406157";
const book = { kind: "book", source: "open_library", localBookId: null, categoryId: null, isbn13: isbn,
  title: "Fisika", authors: ["D. Putra"], publisher: null, publishYear: null, coverUrl: null };
const references = { categories: [{ id: "category", code: "UMU", name: "Umum", is_active: true }],
  racks: [{ id: "rack", code: "A1", name: "Rak A1", is_active: true }] };
const scanField = () => screen.getByLabelText("ISBN atau kode eksemplar");
const enterCode = (value: string) => fireEvent.change(scanField(), { target: { value } });
const respond = (body: unknown, status = 200) => Response.json(body, { status });
const catalog = { id: "primary", label: "SLiMS UNEJ" };

afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("inventory intake", () => {
  it.each([[false, "open_library"], [true, "open_library"], [true, "sibi"]] as const)(
    "fills the form from one USB ISBN lookup (Enter: %s, source: %s)", async (enter, source) => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", vi.fn(async () => respond({ ...book, source })));
      render(<ScanWorkbench {...references} />);
      enterCode("978030");
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(fetch).not.toHaveBeenCalled();
      enterCode(isbn);
      if (enter) fireEvent.submit(scanField().closest("form")!);
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledWith(`/api/lookup?code=${isbn}`, expect.anything());
      expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue(book.title);
      expect(screen.getByLabelText(/Penulis .*opsional/)).toHaveValue(book.authors[0]);
      if (source === "sibi") expect(screen.getByText("SIBI", { exact: true })).toBeInTheDocument();
      expect(createInventoryAction).not.toHaveBeenCalled();
    },
  );

  it("shows SLiMS attribution, previews the cover directly, and saves the source", async () => {
    const coverUrl = "https://library.example.org/slims/images/docs/fisika.jpg";
    vi.stubGlobal("fetch", vi.fn(async () => respond({ ...book, source: "slims", coverUrl })));
    vi.mocked(createInventoryAction).mockResolvedValueOnce({
      ok: true, data: { bookId: "book", copies: [{ id: "one", code: "UMU-26-0001" }] },
    });
    render(<ScanWorkbench {...references} />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    expect(await screen.findByText("SLiMS")).toBeInTheDocument();
    expect(screen.getByAltText("Sampul Fisika")).toHaveAttribute("src", coverUrl);
    fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
    expect(createInventoryAction).toHaveBeenCalledWith(expect.objectContaining({
      isbn13: isbn, metadataSource: "slims", coverUrl, isManualEntry: false,
    }));
    await screen.findByAltText("QR code UMU-26-0001");
  });

  it("offers SLiMS without linking the intake draft to LONTAR", () => {
    vi.useFakeTimers();
    render(<ScanWorkbench {...references} initialManual titleSearchEnabled />);
    fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: "Kota & laut" } });
    const lontarLink = () => screen.queryByRole("link", { name: /lontar/i });
    expect(lontarLink()).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/ISBN-13 .*opsional/), { target: { value: isbn } });
    expect(lontarLink()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cari judul di katalog" })).toBeEnabled();
  });

  it("finds ISBN-less SLiMS titles on a later page and saves only the selected edition", async () => {
    const candidate = { ...book, source: "slims", isbn13: null, title: "Arsip kota", publisher: "Pustaka", publishYear: 1985 };
    const fallback = { id: "fallback-1111111111111111", label: "SLiMS UNIMED (cadangan)" };
    const secondBackup = { id: "fallback-2222222222222222", label: "SLiMS KPK (cadangan)" };
    const catalogs = [catalog, fallback, secondBackup];
    const pages = [
      { items: [{ ...candidate, title: "Arsip sekolah" }], page: 1, hasNext: true, catalog: fallback, catalogs },
      { items: [candidate], page: 2, hasNext: false, catalog: fallback, catalogs },
    ];
    const localEdition = { book_id: "earlier", title: "Arsip kota edisi pertama", author: "D. Putra", copy_count: 1, category_id: "category", isbn_13: null };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const { pathname, searchParams } = new URL(String(url), "http://localhost");
      if (pathname === "/api/similar-books") {
        return respond({ items: searchParams.get("title") === candidate.title ? [localEdition] : [] });
      }
      if (searchParams.get("catalog") === secondBackup.id) {
        return respond({ items: [], page: 1, hasNext: false, catalog: secondBackup, catalogs });
      }
      return respond(pages[Number(searchParams.get("page")) - 1]);
    });
    vi.stubGlobal("fetch", fetcher);
    vi.mocked(createInventoryAction).mockResolvedValueOnce({ ok: true, data: { bookId: "one", copies: [] } });
    render(<ScanWorkbench {...references} initialManual titleSearchEnabled />);
    const title = screen.getByLabelText(/Judul .*wajib/);
    const search = () => screen.getByRole("button", { name: "Cari judul di katalog" });
    expect(search()).toBeDisabled();
    fireEvent.change(title, { target: { value: "Arsip" } });
    fireEvent.change(screen.getByLabelText(/ISBN-13 .*opsional/), { target: { value: "9780306406158" } });
    fireEvent.change(screen.getByLabelText("Jumlah kopi"), { target: { value: "2" } });
    fireEvent.click(search());
    expect(await screen.findByRole("button", { name: /Arsip sekolah/ })).toBeInTheDocument();
    expect(screen.getByText(/Hasil dari SLiMS UNIMED/)).toBeVisible();
    expect(title).toHaveValue("Arsip");
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(await screen.findByRole("button", { name: /Arsip kota/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
    expect(await screen.findByRole("button", { name: /Arsip sekolah/ })).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith(`/api/slims/search?title=Arsip&page=2&catalog=${fallback.id}`, expect.anything());
    expect(fetcher).toHaveBeenCalledWith(`/api/slims/search?title=Arsip&page=1&catalog=${fallback.id}`, expect.anything());
    const picker = screen.getByRole("combobox", { name: "Katalog" });
    fireEvent.change(picker, { target: { value: secondBackup.id } });
    await screen.findByText(/Tidak ada judul yang cocok di SLiMS KPK/);
    expect(fetcher).toHaveBeenCalledWith(`/api/slims/search?title=Arsip&page=1&catalog=${secondBackup.id}`, expect.anything());
    fireEvent.change(picker, { target: { value: fallback.id } });
    await screen.findByRole("button", { name: /Arsip sekolah/ });
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    fireEvent.click(await screen.findByRole("button", { name: /Arsip kota/ }));
    expect(title).toHaveValue(candidate.title);
    expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue("");
    expect(await screen.findByRole("button", { name: /Arsip kota edisi pertama.*1 kopi/ })).toBeVisible();
    expect(createInventoryAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
    expect(createInventoryAction).toHaveBeenCalledWith(expect.objectContaining({
      existingBookId: null, title: candidate.title, author: "D. Putra", publisher: candidate.publisher, publishYear: candidate.publishYear,
      metadataSource: "slims", isbn13: null, isManualEntry: false, quantity: 2,
    }));
    await screen.findByText("Eksemplar siap dilabeli");
  });

  it("keeps local duplicate suggestions when the selected ISBN-less title is the exact search text", async () => {
    const title = "Arsip kota";
    const local = { book_id: "existing", title, author: "D. Putra", isbn_13: null, copy_count: 2, category_id: "category" };
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url) => String(url).startsWith("/api/similar-books?")
      ? respond({ items: [local] })
      : respond({ page: 1, hasNext: false, catalog, catalogs: [catalog], items: [{ ...book, source: "slims", isbn13: null, title }] })));
    render(<ScanWorkbench {...references} initialManual titleSearchEnabled />);
    fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: title } });
    await screen.findByRole("button", { name: /Arsip kota.*2 kopi/ });
    fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
    fireEvent.click(await screen.findByRole("button", { name: /Arsip kota.*Tanpa ISBN terverifikasi/ }));
    fireEvent.click(screen.getByRole("button", { name: /Arsip kota.*2 kopi/ }));
    expect(screen.getByText("Judul sudah terdaftar")).toBeVisible();
    expect(screen.getByRole("button", { name: "Tambah eksemplar" })).toBeVisible();
    expect(createInventoryAction).not.toHaveBeenCalled();
  });

  it("requires an explicit choice and never replaces a scanned ISBN with another edition's ISBN", async () => {
    const candidate = { ...book, source: "slims", isbn13: null, title: "Fisika klasik" };
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).startsWith("/api/lookup?")) return respond({ isbn13: isbn }, 404);
      if (String(url).startsWith("/api/similar-books?")) return respond({ items: [] });
      return respond({ page: 1, hasNext: false, catalog, catalogs: [catalog], items: [
        { ...candidate, title: "Edisi lain", isbn13: "9780140327243" }, candidate,
      ] });
    }));
    render(<ScanWorkbench {...references} titleSearchEnabled />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    const title = await screen.findByLabelText(/Judul .*wajib/);
    fireEvent.change(title, { target: { value: "Fisika" } });
    fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
    expect(await screen.findByRole("button", { name: /Edisi lain/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Fisika klasik/ }));
    expect(title).toHaveValue(candidate.title);
    expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue(isbn);
    expect(createInventoryAction).not.toHaveBeenCalled();
  });

  it("can select the edition in hand after an ISBN hit without clearing the intake draft", async () => {
    const original = { ...book, source: "slims", publishYear: 2017 };
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (input) => String(input).startsWith("/api/lookup?")
      ? respond(original) : respond({ page: 1, hasNext: false, catalog, catalogs: [catalog], items: [original, { ...original, publishYear: 2025 }] })));
    render(<ScanWorkbench {...references} titleSearchEnabled />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    expect(await screen.findByLabelText(/Tahun terbit .*opsional/)).toHaveValue(2017);
    fireEvent.change(screen.getByLabelText("Jumlah kopi"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
    fireEvent.click(await screen.findByRole("button", { name: /Fisika.*2025/ }));
    expect(screen.getByLabelText(/Tahun terbit .*opsional/)).toHaveValue(2025);
    expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue(isbn);
    expect(screen.getByLabelText("Jumlah kopi")).toHaveValue(2);
    expect(createInventoryAction).not.toHaveBeenCalled();
  });

  it("ignores stale title pages after editing and keeps the draft on an OPAC failure", async () => {
    const pending = Promise.withResolvers<Response>();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).startsWith("/api/similar-books?")) return respond({ items: [] });
      return String(url).includes("Lama") ? pending.promise : respond({}, 503);
    });
    vi.stubGlobal("fetch", fetcher);
    render(<ScanWorkbench {...references} initialManual titleSearchEnabled />);
    const title = screen.getByLabelText(/Judul .*wajib/);
    const search = () => fireEvent.click(screen.getByRole("button", { name: "Cari judul di katalog" }));
    fireEvent.change(title, { target: { value: "Lama" } });
    search();
    const signal = fetcher.mock.calls[0][1]?.signal;
    fireEvent.change(title, { target: { value: "Baru" } });
    expect(signal?.aborted).toBe(true);
    search();
    await screen.findByText(/Pencarian judul gagal/);
    await act(async () => pending.resolve(respond({ items: [book], page: 1, hasNext: false, catalog, catalogs: [catalog] })));
    expect(screen.queryByRole("button", { name: /Fisika/ })).not.toBeInTheDocument();
    expect(title).toHaveValue("Baru");
  });

  it("reuses the SLiMS cover when the ISBN is already in the local catalog", async () => {
    const coverUrl = "https://library.example.org/slims/images/docs/fisika.jpg";
    vi.stubGlobal("fetch", vi.fn(async () => respond({
      ...book, source: "local", metadataSource: "slims", localBookId: "existing", coverUrl,
    })));
    render(<ScanWorkbench {...references} />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    expect(await screen.findByText("Judul sudah terdaftar")).toBeInTheDocument();
    expect(screen.getByAltText("Sampul Fisika")).toHaveAttribute("src", coverUrl);
  });

  it.each([404, 503])("retains a valid normalized ISBN when metadata is unavailable (%i)", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => respond({ isbn13: isbn }, status)));
    render(<ScanWorkbench {...references} />);
    enterCode("0-306-40615-2");
    expect(await screen.findByLabelText(/ISBN-13 .*opsional/)).toHaveValue(isbn);
    expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue("");
  });

  it("allows manual entry after 3s and fills only blank metadata from a slow provider", async () => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn(() => pending.promise));
    render(<ScanWorkbench {...references} />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: "Judul dari sampul" } });
    fireEvent.change(screen.getByLabelText("Jumlah kopi"), { target: { value: "3" } });
    await act(async () => pending.resolve(respond({ ...book, publisher: "Pustaka", publishYear: 1980 })));
    expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue("Judul dari sampul");
    expect(screen.getByLabelText(/Penulis .*opsional/)).toHaveValue("D. Putra");
    expect(screen.getByLabelText(/Penerbit .*opsional/)).toHaveValue("Pustaka");
    expect(screen.getByLabelText(/Tahun terbit .*opsional/)).toHaveValue(1980);
    expect(screen.getByLabelText("Jumlah kopi")).toHaveValue(3);
  });

  it("looks up a complete ISBN entered in the manual form and ignores stale edits", async () => {
    vi.useFakeTimers();
    const stale = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(stale.promise).mockResolvedValueOnce(respond(book)));
    render(<ScanWorkbench {...references} initialManual />);
    const field = screen.getByLabelText(/ISBN-13 .*opsional/);
    fireEvent.change(field, { target: { value: "9780140327243" } });
    await act(() => vi.advanceTimersByTimeAsync(350));
    fireEvent.change(field, { target: { value: "0-306-40615-2" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await act(async () => stale.resolve(respond({ ...book, title: "Wrong title" })));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(field).toHaveValue(isbn);
    expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue(book.title);
    expect(createInventoryAction).not.toHaveBeenCalled();
  });

  it("does not let an earlier scan overwrite manual entry", async () => {
    const pending = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn(() => pending.promise));
    render(<ScanWorkbench {...references} />);
    enterCode(isbn);
    fireEvent.submit(scanField().closest("form")!);
    fireEvent.click(screen.getByRole("button", { name: "Input manual" }));
    await act(async () => pending.resolve(respond(book)));
    expect(screen.getByLabelText(/ISBN-13 .*opsional/)).toHaveValue("");
    expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue("");
  });

  it("keeps a manual draft on failure and shows a printable QR for each saved copy", async () => {
    const copies = [{ id: "one", code: "UMU-26-0001" }, { id: "two", code: "UMU-26-0002" }];
    vi.stubGlobal("fetch", vi.fn(async () => respond({ items: [] })));
    vi.mocked(createInventoryAction).mockResolvedValueOnce({ ok: false, message: "Gagal menyimpan" })
      .mockResolvedValueOnce({ ok: true, data: { bookId: "book", copies } });
    render(<ScanWorkbench {...references} initialManual />);
    fireEvent.change(screen.getByLabelText(/Judul .*wajib/), { target: { value: "Arsip" } });
    fireEvent.change(screen.getByLabelText("Jumlah kopi"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Gagal menyimpan");
    expect(screen.getByLabelText(/Judul .*wajib/)).toHaveValue("Arsip");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Simpan buku" }));
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expect(createInventoryAction).toHaveBeenCalledWith(expect.objectContaining({ isbn13: null, title: "Arsip", quantity: 2, isManualEntry: true }));
    for (const { code } of copies) expect(screen.getByAltText(`QR code ${code}`)).toHaveAttribute("src", `/api/barcode?value=${code}&format=qr`);
    expect(screen.getByRole("link", { name: /antrean label QR/ })).toHaveAttribute("href", "/labels?format=qr");
  });
});
