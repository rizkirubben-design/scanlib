"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Keyboard,
  QrCode,
  RotateCcw,
  ScanLine,
  Search,
} from "lucide-react";
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createInventoryAction } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TitleSearch } from "./title-search";
import { looksLikeCopyCode, normalizeIsbn } from "@/lib/isbn";
import type {
  BookCondition,
  BookLookup,
  Category,
  CopyLookup,
  MetadataSource,
  RackLocation,
} from "@/lib/domain";

type ScannerMode = "camera" | "usb";
type Phase = "idle" | "looking" | "book" | "copy" | "manual" | "saved" | "error";

type SimilarBook = {
  book_id: string;
  title: string;
  author: string | null;
  isbn_13: string | null;
  copy_count: number;
  similarity_score: number;
  category_id: string;
};

type DraftBook = {
  existingBookId: string | null;
  isbn13: string;
  title: string;
  author: string;
  publisher: string;
  publishYear: string;
  coverUrl: string;
  categoryId: string;
  rackLocationId: string;
  condition: BookCondition;
  quantity: number;
  isManualEntry: boolean;
  metadataSource: MetadataSource;
};

function emptyDraft(categories: Category[], racks: RackLocation[]): DraftBook {
  return {
    existingBookId: null,
    isbn13: "",
    title: "",
    author: "",
    publisher: "",
    publishYear: "",
    coverUrl: "",
    categoryId: categories[0]?.id ?? "",
    rackLocationId: racks[0]?.id ?? "",
    condition: "baik",
    quantity: 1,
    isManualEntry: true,
    metadataSource: "manual",
  };
}

function draftFromLookup(
  book: BookLookup,
  categories: Category[],
  racks: RackLocation[],
): DraftBook {
  return {
    ...emptyDraft(categories, racks),
    existingBookId: book.localBookId,
    isbn13: book.isbn13 ?? "",
    title: book.title,
    author: book.authors.join(", "),
    publisher: book.publisher ?? "",
    publishYear: book.publishYear?.toString() ?? "",
    coverUrl: book.coverUrl ?? "",
    categoryId: book.categoryId ?? categories[0]?.id ?? "",
    isManualEntry: false,
    metadataSource:
      book.source === "local" ? book.metadataSource ?? "manual" : book.source,
  };
}

function sourceLabel(source: BookLookup["source"]) {
  if (source === "local") return "Katalog lokal";
  if (source === "slims") return "SLiMS";
  if (source === "sibi") return "SIBI";
  if (source === "open_library") return "Open Library";
  if (source === "google_books") return "Google Books";
  return "Input manual";
}

export function ScanWorkbench({
  categories,
  racks,
  initialManual = false,
  titleSearchEnabled = false,
}: {
  categories: Category[];
  racks: RackLocation[];
  initialManual?: boolean;
  titleSearchEnabled?: boolean;
}) {
  const [mode, setMode] = useState<ScannerMode>("usb");
  const [phase, setPhase] = useState<Phase>(initialManual ? "manual" : "idle");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState(
    initialManual ? "Isi data buku untuk membuat label QR." : "Scanner USB siap menerima kode.",
  );
  const [book, setBook] = useState<BookLookup | null>(null);
  const [copy, setCopy] = useState<CopyLookup | null>(null);
  const [draft, setDraft] = useState<DraftBook>(() =>
    emptyDraft(categories, racks),
  );
  const [similarBooks, setSimilarBooks] = useState<SimilarBook[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedCopies, setSavedCopies] = useState<
    Array<{ id: string; code: string }>
  >([]);
  const [savedBookId, setSavedBookId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState("");
  const [cameraRunning, setCameraRunning] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraMessage, setCameraMessage] = useState(
    "Kamera baru aktif setelah izin diberikan.",
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraSession = useRef<AbortController | null>(null);
  const pendingLookup = useRef<AbortController | null>(null);
  const autoTimer = useRef<number | undefined>(undefined);

  const cancelLookup = useCallback(() => {
    window.clearTimeout(autoTimer.current);
    pendingLookup.current?.abort();
    pendingLookup.current = null;
  }, []);

  const stopCamera = useCallback(() => {
    cameraSession.current?.abort();
    cameraSession.current = null;
    setCameraStarting(false);
    setCameraMessage("Pilih Mulai kamera untuk memindai ISBN atau QR.");
    setCameraRunning(false);
  }, []);

  const reset = useCallback(() => {
    cancelLookup();
    stopCamera();
    setSaveError("");
    setPhase("idle");
    setCode("");
    setBook(null);
    setCopy(null);
    setDraft(emptyDraft(categories, racks));
    setSimilarBooks([]);
    setSavedCopies([]);
    setSavedBookId(null);
    setMessage(
      mode === "usb"
        ? "Scanner USB siap menerima kode."
        : "Mulai kamera untuk memindai ISBN atau label internal.",
    );
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [cancelLookup, categories, mode, racks, stopCamera]);

  const lookup = useCallback(
    async (rawValue: string, fromDraft = false) => {
      const value = rawValue.trim();
      window.clearTimeout(autoTimer.current);
      if (!value || pendingLookup.current || saving) return;
      const controller = new AbortController();
      pendingLookup.current = controller;
      setSaveError("");
      stopCamera();
      const isbn = normalizeIsbn(value)?.isbn13;
      const prepareManual = () => {
        if (!isbn || controller.signal.aborted) return;
        if (!fromDraft) setDraft({ ...emptyDraft(categories, racks), isbn13: isbn });
        setPhase("manual");
      };
      setCode(value);
      if (!fromDraft) setPhase("looking");
      setMessage(`Mencari ${value}…`);
      setBook(null);
      setCopy(null);
      setSimilarBooks([]);
      let manualOpened = fromDraft;
      const manualTimer = isbn && !fromDraft ? window.setTimeout(() => {
        if (controller.signal.aborted) return;
        prepareManual();
        manualOpened = true;
        setMessage("ISBN terbaca. Katalog masih dicari; Anda boleh mulai mengisi data buku.");
      }, 3000) : undefined;

      try {
        const response = await fetch(`/api/lookup?code=${encodeURIComponent(value)}`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        });
        const result = (await response.json()) as
          | BookLookup
          | CopyLookup
          | { message?: string; isbn13?: string };

        if (controller.signal.aborted) return;
        if (!response.ok) {
          const errorResult = result as { message?: string; isbn13?: string };
          if ([404, 503].includes(response.status) && isbn && errorResult.isbn13 === isbn) {
            if (!manualOpened) prepareManual();
            setMessage(
              errorResult.message ?? "Metadata tidak ditemukan. Isi data buku secara manual.",
            );
            return;
          }
          setPhase("error");
          setMessage(
            errorResult.message
              ? errorResult.message
              : "Kode tidak dapat diperiksa.",
          );
          return;
        }

        if ("kind" in result && result.kind === "copy") {
          setCopy(result);
          setPhase("copy");
          setMessage(`Eksemplar ${result.copyCode} ditemukan.`);
          return;
        }

        if ("kind" in result && result.kind === "book") {
          setBook(result);
          const metadata = draftFromLookup(result, categories, racks);
          if (manualOpened) {
            setDraft((current) => ({
              ...metadata,
              rackLocationId: current.rackLocationId, condition: current.condition, quantity: current.quantity,
              ...(result.localBookId ? {} : {
                categoryId: current.categoryId, title: current.title || metadata.title,
                author: current.author || metadata.author, publisher: current.publisher || metadata.publisher,
                publishYear: current.publishYear || metadata.publishYear,
              }),
            }));
          } else setDraft(metadata);
          setPhase("book");
          setMessage(
            result.source === "local"
              ? "Judul sudah ada. Tambahkan eksemplar tanpa membuat judul baru."
              : `Metadata ditemukan melalui ${sourceLabel(result.source)}. Periksa sebelum menyimpan.`,
          );
        } else {
          setPhase("error");
          setMessage("Data hasil pemindaian tidak dikenali. Coba lagi atau lanjutkan secara manual.");
        }
      } catch {
        if (controller.signal.aborted) return;
        if (isbn) {
          if (!manualOpened) prepareManual();
        } else setPhase("error");
        setMessage(
          "Pencarian terputus. Periksa koneksi atau lanjutkan dengan input manual.",
        );
      } finally {
        window.clearTimeout(manualTimer);
        if (pendingLookup.current === controller) pendingLookup.current = null;
      }
    },
    [categories, racks, saving, stopCamera],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraMessage("Meminta izin kamera…");
    const session = new AbortController();
    cameraSession.current = session;
    setCameraStarting(true);
    try {
      const { scanCamera } = await import("./camera-reader");
      if (session.signal.aborted || !videoRef.current) return;
      const value = await scanCamera({
        video: videoRef.current, signal: session.signal, acceptIsbn: true,
        onReady: () => {
          setCameraStarting(false);
          setCameraRunning(true);
          setCameraMessage("Arahkan barcode ISBN atau label eksemplar ke tengah kamera hingga terlihat tajam.");
        },
        onUnsupported: () => setCameraMessage("Kode terlihat, tetapi bukan ISBN atau label eksemplar. Arahkan kamera ke barcode buku."),
      });
      if (!session.signal.aborted && value) {
        cancelLookup();
        void lookup(value);
      }
    } catch (error) {
      if (session.signal.aborted) return;
      stopCamera();
      setCameraMessage(error instanceof Error ? error.message : "Kamera tidak dapat dibuka. Gunakan input USB.");
    }
  }, [cancelLookup, lookup, stopCamera]);

  useEffect(() => () => { cancelLookup(); stopCamera(); }, [cancelLookup, stopCamera]);

  useEffect(() => {
    if (mode === "usb" && phase === "idle") {
      inputRef.current?.focus();
    }
  }, [mode, phase]);

  useEffect(() => {
    if (phase !== "manual" || draft.title.trim().length < 3) {
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/similar-books?title=${encodeURIComponent(draft.title)}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok) return;
        const result = (await response.json()) as { items: SimilarBook[] };
        if (!controller.signal.aborted) setSimilarBooks(result.items);
      } catch {
        if (!controller.signal.aborted) setSimilarBooks([]);
      }
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [draft.title, phase]);

  function acceptUsbInput(value: string) {
    cancelLookup();
    setCode(value);
    // A short settling period lets an Enter suffix submit first and avoids
    // treating the first ten characters of a fast ISBN-13 scan as ISBN-10.
    if (normalizeIsbn(value) || looksLikeCopyCode(value)) {
      autoTimer.current = window.setTimeout(() => void lookup(value), 350);
    }
  }

  function openManual(isbn13 = "") {
    cancelLookup();
    stopCamera();
    setSaveError("");
    setCode(isbn13);
    setDraft({ ...emptyDraft(categories, racks), isbn13 });
    setBook(null);
    setCopy(null);
    setSimilarBooks([]);
    setPhase("manual");
    setMessage("Isi data buku. Saat disimpan, setiap eksemplar mendapat label QR sendiri.");
  }

  function changeDraftIsbn(value: string, immediate = false) {
    cancelLookup();
    const isbn = normalizeIsbn(value)?.isbn13;
    setDraft((current) => ({ ...current, isbn13: value }));
    if (!isbn) {
      setMessage("Isi ISBN lengkap untuk mencari metadata, atau kosongkan untuk buku tanpa ISBN.");
      return;
    }
    const search = () => {
      setDraft((current) => ({ ...current, isbn13: isbn }));
      void lookup(isbn, true);
    };
    if (immediate) search();
    else autoTimer.current = window.setTimeout(search, 350);
  }

  function chooseTitle(selected: BookLookup) {
    cancelLookup();
    const metadata = draftFromLookup(selected, categories, racks);
    setBook(selected);
    setDraft((current) => ({
      ...metadata,
      isbn13: metadata.isbn13 || normalizeIsbn(current.isbn13)?.isbn13 || "",
      categoryId: selected.categoryId ?? current.categoryId,
      rackLocationId: current.rackLocationId, condition: current.condition, quantity: current.quantity,
    }));
    setSaveError("");
    if (selected.title !== draft.title) setSimilarBooks([]);
    // A title without an ISBN can still correspond to an existing local book.
    setPhase(selected.isbn13 || selected.localBookId ? "book" : "manual");
    setMessage(selected.localBookId ? "Judul sudah ada. Tambahkan eksemplar tanpa membuat judul baru."
      : `Data edisi dari ${sourceLabel(selected.source)} sudah terisi. Periksa sebelum menyimpan.`);
  }

  function chooseSimilar(item: SimilarBook) {
    cancelLookup();
    setDraft((current) => ({
      ...current,
      existingBookId: item.book_id,
      categoryId: item.category_id,
      isbn13: item.isbn_13 ?? "",
      title: item.title,
      author: item.author ?? "",
      publisher: "",
      publishYear: "",
      coverUrl: "",
      isManualEntry: false,
      metadataSource: "manual",
    }));
    setBook({
      kind: "book",
      source: "local",
      localBookId: item.book_id,
      categoryId: item.category_id,
      isbn13: item.isbn_13 ?? "",
      title: item.title,
      authors: item.author ? [item.author] : [],
      publisher: null,
      publishYear: null,
      coverUrl: null,
    });
    setPhase("book");
    setMessage(
      "Judul serupa dipilih. Eksemplar baru akan ditambahkan ke judul tersebut.",
    );
  }

  async function saveBook(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    cancelLookup();
    stopCamera();
    setSaving(true);
    setSaveError("");
    setMessage("Menyimpan judul dan membuat kode eksemplar…");

    const result = await createInventoryAction({
      existingBookId: draft.existingBookId,
      isbn13: draft.isbn13.trim() || null,
      title: draft.title,
      author: draft.author.trim() || null,
      publisher: draft.publisher.trim() || null,
      publishYear: draft.publishYear ? Number(draft.publishYear) : null,
      coverUrl: draft.coverUrl.trim() || null,
      categoryId: draft.categoryId,
      rackLocationId: draft.rackLocationId,
      condition: draft.condition,
      quantity: draft.quantity,
      isManualEntry: draft.isManualEntry,
      metadataSource: draft.metadataSource,
    }).catch(() => ({ ok: false as const, message: "Koneksi terputus. Periksa katalog sebelum mencoba menyimpan kembali." }));

    setSaving(false);
    if (!result.ok) {
      setSaveError(result.message);
      setMessage(result.message);
      return;
    }

    startTransition(() => {
      setSavedBookId(result.data.bookId);
      setSavedCopies(result.data.copies);
      setPhase("saved");
      setMessage(
        `${result.data.copies.length} eksemplar tersimpan dan masuk ke antrean label.`,
      );
    });
  }

  const hasReferences = categories.length > 0 && racks.length > 0;

  return (
    <div className="scan-workbench">
      <section className="scanner-stage intake-panel" aria-labelledby="scanner-title">
        <div className="scanner-stage__header">
          <div>
            <span className="step-caption">01 / Identifikasi</span>
            <h2 id="scanner-title">Pindai kode buku</h2>
          </div>
          <fieldset className="mode-switcher" disabled={saving || phase === "looking"}>
            <legend className="visually-hidden">Pilih sumber pemindaian</legend>
            <label>
              <input
                type="radio"
                name="scanner-mode"
                value="usb"
                checked={mode === "usb"}
                onChange={() => {
                  stopCamera();
                  if (phase === "idle") setMessage("Scanner USB siap menerima kode.");
                  setMode("usb");
                }}
              />
              <Keyboard aria-hidden="true" size={17} />
              USB
            </label>
            <label>
              <input
                type="radio"
                name="scanner-mode"
                value="camera"
                checked={mode === "camera"}
                onChange={() => {
                  cancelLookup();
                  if (phase === "idle") setMessage("Mulai kamera untuk memindai ISBN atau label internal.");
                  setMode("camera");
                }}
              />
              <Camera aria-hidden="true" size={17} />
              Kamera
            </label>
          </fieldset>
        </div>

        {mode === "camera" ? (
          <div className="camera-stage">
            <video
              ref={videoRef}
              className="camera-stage__video"
              muted
              playsInline
              aria-label="Pratinjau kamera pemindai"
            />
            <div className="camera-stage__frame" aria-hidden="true" />
            <Button
              className="camera-stage__control"
              variant="outline"
              type="button"
              disabled={cameraStarting || saving || phase === "looking"}
              onClick={cameraRunning ? stopCamera : startCamera}
            >
              {cameraRunning ? <CameraOff aria-hidden="true" size={18} /> : <Camera aria-hidden="true" size={18} />}
              {cameraStarting ? "Membuka kamera…" : cameraRunning ? "Hentikan kamera" : "Mulai kamera"}
            </Button>
          </div>
        ) : (
          <form
            className="usb-input"
            onSubmit={(event) => {
              event.preventDefault();
              void lookup(code);
            }}
          >
            <ScanLine aria-hidden="true" size={32} />
            <label htmlFor="scan-code">ISBN atau kode eksemplar</label>
            <div className="usb-input__row">
              <Input
                ref={inputRef}
                id="scan-code"
                className="code"
                disabled={saving || phase === "looking"}
                name="code"
                value={code}
                onChange={(event) => acceptUsbInput(event.target.value)}
                autoComplete="off"
                inputMode="text"
                placeholder="9780306406157"
                required
              />
              <Button
                type="submit"
                disabled={saving || phase === "looking"}
                aria-busy={phase === "looking"}
              >
                {phase === "looking" ? <span className="spinner" aria-hidden="true" /> : <Search aria-hidden="true" size={18} />}
                {phase === "looking" ? "Mencari" : "Cari"}
              </Button>
            </div>
            <p>ISBN lengkap dicari otomatis. Anda juga dapat mengetik kode dan menekan Enter.</p>
          </form>
        )}

        {mode === "camera" && <p className="panel-description" aria-live="polite">{cameraMessage}</p>}
        <p className="scanner-message" role="status">{message}</p>
        <div className="manual-option">
          <QrCode aria-hidden="true" size={22} />
          <div><h3>Buku tanpa ISBN?</h3><p>{titleSearchEnabled ? "Buka input manual untuk mencari judul di katalog atau mengisi sendiri." : "Catat judul dan buat QR unik per eksemplar."}</p></div>
          <Button variant="outline" type="button" onClick={() => openManual()} disabled={saving || phase === "manual"}>Input manual</Button>
        </div>
      </section>

      <section className="scan-result" aria-labelledby="result-title">
        <div className="scan-result__heading">
          <div><span className="step-caption">02 / Penerimaan</span><h2 id="result-title">Hasil dan konfirmasi</h2></div>
          {phase !== "idle" && (
            <Button variant="ghost" size="sm" type="button" disabled={saving} onClick={reset}>
              <RotateCcw aria-hidden="true" size={17} />
              Pindai ulang
            </Button>
          )}
        </div>

        {!hasReferences ? (
          <div className="error-state">
            <CircleAlert aria-hidden="true" size={24} />
            <h3>Kategori dan rak belum tersedia</h3>
            <p>Tambahkan paling sedikit satu kategori dan satu lokasi rak sebelum menyimpan buku.</p>
            <Link className="button button--primary" href="/settings">
              Buka pengaturan
            </Link>
          </div>
        ) : phase === "idle" || phase === "looking" ? (
          <div className="empty-state scan-placeholder">
            {phase === "looking" ? <span className="spinner" aria-hidden="true" /> : <ScanLine aria-hidden="true" size={28} />}
            <h3>{phase === "looking" ? "Memeriksa kode" : "Belum ada hasil"}</h3>
            <p>
              {phase === "looking"
                ? "Database lokal diperiksa sebelum layanan metadata luar."
                : "Pindai ISBN untuk mencari data di katalog lokal atau sumber metadata luar. Periksa judul, pilih rak, lalu simpan."}
            </p>
          </div>
        ) : phase === "copy" && copy ? (
          <CopyResult copy={copy} />
        ) : phase === "saved" ? (
          <SavedResult copies={savedCopies} bookId={savedBookId} onReset={reset} />
        ) : phase === "error" && !book ? (
          <div className="error-state">
            <CircleAlert aria-hidden="true" size={24} />
            <h3>Proses belum selesai</h3>
            <p>{message}</p>
            <div className="scan-result__actions">
              <Button type="button" onClick={() => openManual(normalizeIsbn(code)?.isbn13)}>
                Input manual
              </Button>
              <button className="button" type="button" onClick={reset}>
                Coba kode lain
              </button>
            </div>
          </div>
        ) : (
          <BookForm
            draft={draft}
            setDraft={setDraft}
            book={book}
            phase={phase}
            categories={categories}
            racks={racks}
            similarBooks={similarBooks}
            changeDraftIsbn={changeDraftIsbn}
            clearSimilarBooks={() => setSimilarBooks([])}
            chooseSimilar={chooseSimilar}
            chooseTitle={titleSearchEnabled ? chooseTitle : undefined}
            saveBook={saveBook}
            saving={saving}
            errorMessage={saveError || null}
          />
        )}
      </section>
    </div>
  );
}

function CopyResult({ copy }: { copy: CopyLookup }) {
  return (
    <article className="copy-result surface">
      <div className="copy-result__code code">{copy.copyCode}</div>
      <div>
        <h3>{copy.title}</h3>
        <span className="status-chip status-chip--accent">Eksemplar ditemukan</span>
        <dl className="detail-list">
          <div><dt>Rak</dt><dd>{copy.rackCode}</dd></div>
          <div><dt>Kondisi</dt><dd>{copy.condition.replaceAll("_", " ")}</dd></div>
          <div><dt>Status</dt><dd>{copy.status}</dd></div>
        </dl>
      </div>
      <div className="scan-result__actions">
        <Link className="button" href={`/catalog/${copy.bookId}`}>Buka detail buku</Link>
        <Link className="button button--primary" href={`/circulation?code=${encodeURIComponent(copy.copyCode)}`}>
          Peminjaman / pengembalian
        </Link>
      </div>
    </article>
  );
}

function SavedResult({
  copies,
  bookId,
  onReset,
}: {
  copies: Array<{ id: string; code: string }>;
  bookId: string | null;
  onReset: () => void;
}) {
  return (
    <div className="saved-result">
      <div className="saved-result__heading">
        <span className="saved-result__check" aria-hidden="true"><Check size={22} /></span>
        <div>
          <h3>Eksemplar siap dilabeli</h3>
          <p>Tempelkan satu QR pada setiap eksemplar. Pindai QR ini saat peminjaman atau pengembalian.</p>
        </div>
      </div>
      <div className="saved-copies">
        {copies.map((copy) => (
          <figure key={copy.id} className="saved-copy">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/barcode?value=${encodeURIComponent(copy.code)}&format=qr`}
              alt={`QR code ${copy.code}`}
              width={112}
              height={112}
            />
            <figcaption className="code">{copy.code}</figcaption>
          </figure>
        ))}
      </div>
      <div className="scan-result__actions">
        <Button asChild><Link href="/labels?format=qr">Buka antrean label QR</Link></Button>
        {bookId && <Link className="button" href={`/catalog/${bookId}`}>Lihat detail</Link>}
        <button className="button button--quiet" type="button" onClick={onReset}>
          Pindai berikutnya
        </button>
      </div>
    </div>
  );
}

function BookForm({
  draft,
  setDraft,
  book,
  phase,
  categories,
  racks,
  similarBooks,
  changeDraftIsbn,
  clearSimilarBooks,
  chooseSimilar,
  chooseTitle,
  saveBook,
  saving,
  errorMessage,
}: {
  draft: DraftBook;
  setDraft: React.Dispatch<React.SetStateAction<DraftBook>>;
  book: BookLookup | null;
  phase: Phase;
  categories: Category[];
  racks: RackLocation[];
  similarBooks: SimilarBook[];
  changeDraftIsbn: (value: string, immediate?: boolean) => void;
  clearSimilarBooks: () => void;
  chooseSimilar: (book: SimilarBook) => void;
  chooseTitle?: (book: BookLookup) => void;
  saveBook: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  saving: boolean;
  errorMessage: string | null;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (phase === "manual") titleRef.current?.focus();
  }, [phase]);
  const existing = Boolean(draft.existingBookId);
  const isbn13 = normalizeIsbn(draft.isbn13)?.isbn13;
  return (
    <form className="book-confirmation" onSubmit={saveBook}>
      <div className="book-confirmation__summary">
        {draft.coverUrl ? (
          <Image
            src={draft.coverUrl}
            alt={`Sampul ${draft.title}`}
            width={128}
            height={184}
            className="book-cover"
            unoptimized={draft.metadataSource === "slims" || draft.metadataSource === "sibi"}
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="book-cover book-cover--empty" aria-hidden="true">
            <span>{draft.title.slice(0, 1).toUpperCase() || "B"}</span>
          </div>
        )}
        <div>
          <span className={`status-chip${existing ? " status-chip--accent" : ""}`}>
            {existing
              ? "Judul sudah terdaftar"
              : book
                ? sourceLabel(book.source)
                : "Input manual"}
          </span>
          <h3>{draft.title || "Judul baru"}</h3>
          <p>{draft.author || "Penulis dapat dikosongkan."}</p>
        </div>
      </div>

      {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}

      <div className="form-grid">
        <div className="field form-grid__wide">
          <label htmlFor="book-title">Judul <span className="muted">(wajib)</span></label>
          <input
            id="book-title"
            ref={titleRef}
            name="title"
            value={draft.title}
            onChange={(event) =>
              {
                const title = event.target.value;
                clearSimilarBooks();
                setDraft((current) => ({ ...current, title, existingBookId: phase === "manual" ? null : current.existingBookId }));
              }
            }
            required
            maxLength={300}
            readOnly={existing}
          />
          <p className="field__help">{existing ? "Metadata judul dipakai dari katalog lokal." : "Saran judul serupa muncul saat Anda mengetik."}</p>
        </div>

        {!existing && chooseTitle && (
          <TitleSearch key={`${draft.title}\u0000${draft.isbn13}`}
            title={draft.title} isbn13={isbn13 ?? ""} saving={saving} onChoose={chooseTitle} />
        )}

        {phase === "manual" && similarBooks.length > 0 && (
          <div className="similar-books form-grid__wide" aria-label="Judul serupa">
            <p>Periksa judul serupa sebelum membuat judul baru.</p>
            {similarBooks.map((item) => (
              <button key={item.book_id} type="button" onClick={() => chooseSimilar(item)}>
                <span><strong>{item.title}</strong><small>{item.author || "Penulis tidak tercatat"}</small></span>
                <span className="code">{item.copy_count} kopi</span>
              </button>
            ))}
          </div>
        )}

        <div className="field">
          <label htmlFor="book-isbn">ISBN-13 <span className="muted">(opsional)</span></label>
          <input
            id="book-isbn"
            className="code"
            name="isbn13"
            value={draft.isbn13}
            onChange={(event) => changeDraftIsbn(event.target.value)}
            onKeyDown={(event) => {
              if (phase === "manual" && event.key === "Enter") {
                event.preventDefault();
                changeDraftIsbn(event.currentTarget.value, true);
              }
            }}
            inputMode="numeric"
            pattern="97[89][0-9]{10}"
            readOnly={phase !== "manual"}
          />
          <p className="field__help">{phase === "manual" ? "ISBN lengkap dicari otomatis. Kosongkan jika buku tidak memiliki ISBN." : "Pilih Pindai ulang untuk mencari ISBN lain."}</p>
        </div>
        <div className="field">
          <label htmlFor="book-author">Penulis <span className="muted">(opsional)</span></label>
          <input
            id="book-author"
            name="author"
            value={draft.author}
            onChange={(event) => setDraft((current) => ({ ...current, author: event.target.value }))}
            maxLength={300}
            readOnly={existing}
          />
          <p className="field__help">Pisahkan beberapa nama dengan koma.</p>
        </div>
        <div className="field">
          <label htmlFor="book-publisher">Penerbit <span className="muted">(opsional)</span></label>
          <input
            id="book-publisher"
            name="publisher"
            value={draft.publisher}
            onChange={(event) => setDraft((current) => ({ ...current, publisher: event.target.value }))}
            maxLength={200}
            readOnly={existing}
          />
          <p className="field__help">Gunakan nama pada halaman penerbitan.</p>
        </div>
        <div className="field">
          <label htmlFor="publish-year">Tahun terbit <span className="muted">(opsional)</span></label>
          <input
            id="publish-year"
            name="publishYear"
            type="number"
            inputMode="numeric"
            min={1000}
            max={2200}
            value={draft.publishYear}
            onChange={(event) => setDraft((current) => ({ ...current, publishYear: event.target.value }))}
            readOnly={existing}
          />
          <p className="field__help">Empat digit tahun.</p>
        </div>
        <div className="field">
          <label htmlFor="book-category">Kategori <span className="muted">(wajib)</span></label>
          <select
            id="book-category"
            name="categoryId"
            value={draft.categoryId}
            onChange={(event) => setDraft((current) => ({ ...current, categoryId: event.target.value }))}
            required
            disabled={existing}
          >
            {categories.map((category) => <option key={category.id} value={category.id}>{category.code}, {category.name}</option>)}
          </select>
          <p className="field__help">Kategori menentukan awalan kode buku baru.</p>
        </div>
        <div className="field">
          <label htmlFor="book-rack">Lokasi rak <span className="muted">(wajib)</span></label>
          <select
            id="book-rack"
            name="rackLocationId"
            value={draft.rackLocationId}
            onChange={(event) => setDraft((current) => ({ ...current, rackLocationId: event.target.value }))}
            required
          >
            {racks.map((rack) => <option key={rack.id} value={rack.id}>{rack.code}{rack.name ? `, ${rack.name}` : ""}</option>)}
          </select>
          <p className="field__help">Semua kopi baru memakai rak ini.</p>
        </div>
        <div className="field">
          <label htmlFor="book-condition">Kondisi awal</label>
          <select
            id="book-condition"
            name="condition"
            value={draft.condition}
            onChange={(event) => setDraft((current) => ({ ...current, condition: event.target.value as BookCondition }))}
          >
            <option value="baik">Baik</option>
            <option value="rusak_ringan">Rusak ringan</option>
            <option value="rusak_berat">Rusak berat</option>
          </select>
          <p className="field__help">Dapat diubah per eksemplar setelah tersimpan.</p>
        </div>
        <div className="field">
          <label htmlFor="book-quantity">Jumlah kopi</label>
          <input
            id="book-quantity"
            name="quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            value={draft.quantity}
            onChange={(event) => setDraft((current) => ({ ...current, quantity: Number(event.target.value) }))}
            required
          />
          <p className="field__help">Setiap eksemplar mendapat label QR tersendiri.</p>
        </div>
      </div>

      <div className="form-actions">
        <Button type="submit" disabled={saving} aria-busy={saving}>
          {saving ? <span className="spinner" aria-hidden="true" /> : <Check aria-hidden="true" size={18} />}
          {saving ? "Menyimpan" : existing ? "Tambah eksemplar" : "Simpan buku"}
        </Button>
      </div>
    </form>
  );
}
