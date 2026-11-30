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

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("inventory intake", () => {
  it.each([false, true])("looks up a complete USB ISBN once (Enter suffix: %s)", async (enter) => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => respond(book)));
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
    expect(createInventoryAction).not.toHaveBeenCalled();
  });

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
