"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Keyboard,
  Plus,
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
    isbn13: book.isbn13,
    title: book.title,
    author: book.authors.join(", "),
    publisher: book.publisher ?? "",
    publishYear: book.publishYear?.toString() ?? "",
    coverUrl: book.coverUrl ?? "",
    categoryId: book.categoryId ?? categories[0]?.id ?? "",
    isManualEntry: book.source === "local" ? false : false,
    metadataSource:
      book.source === "local" ? "manual" : book.source,
  };
}

function sourceLabel(source: BookLookup["source"]) {
  if (source === "local") return "Katalog lokal";
  if (source === "open_library") return "Open Library";
  return "Google Books";
}

export function ScanWorkbench({
  categories,
  racks,
}: {
  categories: Category[];
  racks: RackLocation[];
}) {
  const [mode, setMode] = useState<ScannerMode>("usb");
  const [phase, setPhase] = useState<Phase>("idle");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState(
    "Scanner USB siap. Pindai ISBN lalu tekan Enter.",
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
  const [cameraRunning, setCameraRunning] = useState(false);
  const [cameraMessage, setCameraMessage] = useState(
    "Kamera baru aktif setelah izin diberikan.",
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControls = useRef<{ stop: () => void } | null>(null);
  const lastDecoded = useRef("");

  const stopCamera = useCallback(() => {
    scannerControls.current?.stop();
    scannerControls.current = null;
    const stream = videoRef.current?.srcObject;
    if (stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraRunning(false);
  }, []);

  const reset = useCallback(() => {
    stopCamera();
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
        ? "Scanner USB siap. Pindai ISBN lalu tekan Enter."
        : "Mulai kamera untuk memindai ISBN atau label internal.",
    );
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [categories, mode, racks, stopCamera]);

  const lookup = useCallback(
    async (rawValue: string) => {
      const value = rawValue.trim();
      if (!value || phase === "looking") return;

      stopCamera();
      setPhase("looking");
      setMessage(`Mencari ${value}…`);
      setBook(null);
      setCopy(null);

      try {
        const response = await fetch(`/api/lookup?code=${encodeURIComponent(value)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        const result = (await response.json()) as
          | BookLookup
          | CopyLookup
          | { message?: string; isbn13?: string };

        if (!response.ok) {
          const errorResult = result as { message?: string; isbn13?: string };
          if (response.status === 404 && errorResult.isbn13) {
            setDraft({
              ...emptyDraft(categories, racks),
              isbn13: errorResult.isbn13,
            });
            setSimilarBooks([]);
            setPhase("manual");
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
          setDraft(draftFromLookup(result, categories, racks));
          setPhase("book");
          setMessage(
            result.source === "local"
              ? "Judul sudah ada. Tambahkan eksemplar tanpa membuat judul baru."
              : `Metadata ditemukan melalui ${sourceLabel(result.source)}. Periksa sebelum menyimpan.`,
          );
        }
      } catch {
        setPhase("error");
        setMessage(
          "Pencarian terputus. Periksa koneksi atau lanjutkan dengan input manual.",
        );
      }
    },
    [categories, phase, racks, stopCamera],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraMessage("Meminta izin kamera…");
    lastDecoded.current = "";

    try {
      const [{ BrowserMultiFormatReader }, zxing] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      const hints = new Map();
      hints.set(zxing.DecodeHintType.POSSIBLE_FORMATS, [
        zxing.BarcodeFormat.QR_CODE,
        zxing.BarcodeFormat.EAN_13,
        zxing.BarcodeFormat.CODE_128,
      ]);
      hints.set(zxing.DecodeHintType.TRY_HARDER, true);
      const reader = new BrowserMultiFormatReader(hints);
      if (!videoRef.current) return;

      const controls = await reader.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current,
        (result, _error, scanControls) => {
          if (!result) return;
          const value = result.getText().trim();
          if (!value || value === lastDecoded.current) return;
          lastDecoded.current = value;
          scanControls.stop();
          scannerControls.current = null;
          setCameraRunning(false);
          setCode(value);
          void lookup(value);
        },
      );
      scannerControls.current = controls;
      setCameraRunning(true);
      setCameraMessage("Arahkan barcode ke tengah bidang kamera.");
    } catch (error) {
      setCameraRunning(false);
      setCameraMessage(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Izin kamera ditolak. Izinkan kamera atau gunakan scanner USB."
          : "Kamera tidak dapat dibuka. Gunakan input USB atau masukkan kode.",
      );
    }
  }, [lookup, stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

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
        setSimilarBooks(result.items);
      } catch {
        if (!controller.signal.aborted) setSimilarBooks([]);
      }
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [draft.title, phase]);

  function openManual() {
    stopCamera();
    setDraft({ ...emptyDraft(categories, racks), isbn13: code.trim() });
    setBook(null);
    setCopy(null);
    setSimilarBooks([]);
    setPhase("manual");
    setMessage("Isi metadata inti. ISBN boleh dikosongkan untuk buku lokal.");
  }

  function chooseSimilar(item: SimilarBook) {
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
    setSaving(true);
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
    });

    setSaving(false);
    if (!result.ok) {
      setPhase("error");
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
      <section className="scanner-stage plastic-well" aria-labelledby="scanner-title">
        <div className="scanner-stage__header">
          <div>
            <h2 id="scanner-title">Bidang pindai</h2>
            <p>{mode === "camera" ? cameraMessage : "Input tetap fokus sampai kode diterima."}</p>
          </div>
          <fieldset className="mode-switcher">
            <legend className="visually-hidden">Pilih sumber pemindaian</legend>
            <label>
              <input
                type="radio"
                name="scanner-mode"
                value="usb"
                checked={mode === "usb"}
                onChange={() => {
                  stopCamera();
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
                onChange={() => setMode("camera")}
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
              poster="/icons/icon-512.png"
              aria-label="Pratinjau kamera pemindai"
            />
            <div className="camera-stage__frame" aria-hidden="true" />
            <button
              className={`button${cameraRunning ? " button--quiet" : ""} camera-stage__control`}
              type="button"
              onClick={cameraRunning ? stopCamera : startCamera}
            >
              {cameraRunning ? <CameraOff aria-hidden="true" size={18} /> : <Camera aria-hidden="true" size={18} />}
              {cameraRunning ? "Hentikan kamera" : "Mulai kamera"}
            </button>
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
            <label htmlFor="scan-code">ISBN atau copy_code</label>
            <div className="usb-input__row">
              <input
                ref={inputRef}
                id="scan-code"
                className="input code"
                name="code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="off"
                inputMode="text"
                placeholder="9780306406157"
                required
              />
              <button
                className="button"
                type="submit"
                disabled={phase === "looking"}
                aria-busy={phase === "looking"}
              >
                {phase === "looking" ? <span className="spinner" aria-hidden="true" /> : <Search aria-hidden="true" size={18} />}
                {phase === "looking" ? "Mencari" : "Cari"}
              </button>
            </div>
            <p>Scanner keyboard mengirim kode ketika karakter Enter diterima.</p>
          </form>
        )}

        <div className="scanner-stage__footer">
          <p className="scanner-message" aria-live="polite">
            {message}
          </p>
          <button className="button button--quiet" type="button" onClick={openManual}>
            <Plus aria-hidden="true" size={17} />
            Input manual
          </button>
        </div>
      </section>

      <section className="scan-result" aria-labelledby="result-title">
        <div className="scan-result__heading">
          <h2 id="result-title">Hasil dan konfirmasi</h2>
          {phase !== "idle" && (
            <button className="button button--quiet" type="button" onClick={reset}>
              <RotateCcw aria-hidden="true" size={17} />
              Pindai ulang
            </button>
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
                : "Hasil buku atau eksemplar akan muncul di sini setelah dipindai."}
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
              <button className="button button--primary" type="button" onClick={openManual}>
                Input manual
              </button>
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
            clearSimilarBooks={() => setSimilarBooks([])}
            chooseSimilar={chooseSimilar}
            saveBook={saveBook}
            saving={saving}
            errorMessage={phase === "error" ? message : null}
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
          <p>Setiap kode sudah unik dan masuk ke antrean cetak.</p>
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
        <Link className="button button--primary" href="/labels">
          Buka antrean label
        </Link>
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
  clearSimilarBooks,
  chooseSimilar,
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
  clearSimilarBooks: () => void;
  chooseSimilar: (book: SimilarBook) => void;
  saveBook: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  saving: boolean;
  errorMessage: string | null;
}) {
  const existing = Boolean(draft.existingBookId);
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
            name="title"
            value={draft.title}
            onChange={(event) =>
              {
                const title = event.target.value;
                if (title.trim().length < 3) clearSimilarBooks();
                setDraft((current) => ({ ...current, title, existingBookId: phase === "manual" ? null : current.existingBookId }));
              }
            }
            required
            maxLength={300}
            readOnly={existing}
          />
          <p className="field__help">{existing ? "Metadata judul dipakai dari katalog lokal." : "Saran judul serupa muncul saat Anda mengetik."}</p>
        </div>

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
            onChange={(event) => setDraft((current) => ({ ...current, isbn13: event.target.value }))}
            inputMode="numeric"
            pattern="97[89][0-9]{10}"
            readOnly={existing}
          />
          <p className="field__help">Kosongkan untuk buku tanpa ISBN.</p>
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
          <p className="field__help">Setiap kopi mendapat copy_code tersendiri.</p>
        </div>
      </div>

      <div className="form-actions">
        <button className="button button--primary" type="submit" disabled={saving} aria-busy={saving}>
          {saving ? <span className="spinner" aria-hidden="true" /> : <Check aria-hidden="true" size={18} />}
          {saving ? "Menyimpan" : existing ? "Tambah eksemplar" : "Simpan buku"}
        </button>
      </div>
    </form>
  );
}
