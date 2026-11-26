"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { borrowCopyAction, returnCopyAction } from "@/app/actions/circulation";
import { CopyCodeScanner } from "@/features/circulation/copy-code-scanner";
import { copyCodeSchema } from "@/lib/circulation-validation";
import { formatLoanDate, getLoanStatus, type LoanRecord } from "@/lib/circulation";
import type { CopyLookup, LibrarySettings } from "@/lib/domain";

type ScannedCopy = { copy: CopyLookup; loan: LoanRecord | null };

export function CirculationWorkbench({ settings, initialCode }: { settings: LibrarySettings; initialCode: string }) {
  const router = useRouter();
  const [result, setResult] = useState<ScannedCopy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerContact, setBorrowerContact] = useState("");

  async function scan(rawCode: string) {
    if (busy) return;
    setResult(null);
    setError("");
    setNotice("");
    const parsed = copyCodeSchema.safeParse(rawCode);
    if (!parsed.success) {
      setError("Pindai copy_code pada label internal, bukan ISBN penerbit.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/circulation?code=${encodeURIComponent(parsed.data)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) { setError(data.message || "Eksemplar tidak dapat diperiksa."); return; }
      setResult(data as ScannedCopy);
    } catch {
      setError("Koneksi terputus. Coba pindai ulang.");
    } finally { setBusy(false); }
  }

  async function transact(kind: "borrow" | "return") {
    if (!result || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const action = kind === "borrow"
        ? await borrowCopyAction({ copyCode: result.copy.copyCode, borrowerName, borrowerContact })
        : await returnCopyAction({ loanId: result.loan?.id });
      if (!action.ok) { setError(action.message); return; }
      setNotice(kind === "borrow"
        ? `${result.copy.copyCode} berhasil dipinjam. Pindai label berikutnya untuk melanjutkan.`
        : `${result.copy.copyCode} berhasil dikembalikan dan tersedia kembali.`);
      setResult(null);
      router.refresh();
    } catch {
      setError("Transaksi belum dapat dikonfirmasi. Pindai ulang untuk memeriksa status sebelum mencoba lagi.");
    } finally { setBusy(false); }
  }

  const canBorrow = result?.copy.status === "tersedia" && result.copy.condition !== "rusak_berat" && !result.loan;
  const loanStatus = result?.loan ? getLoanStatus(result.loan) : null;

  return (
    <div className="scan-workbench circulation-workbench">
      <CopyCodeScanner onScan={scan} busy={busy} initialCode={initialCode} />
      <section className="scan-result" aria-labelledby="circulation-result-title">
        <h2 id="circulation-result-title">Transaksi eksemplar</h2>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        {!result ? (
          <div className="empty-state circulation-placeholder">
            <h3>Siap melayani peminjaman</h3>
            <p>Pindai label untuk melihat buku, meminjamkan, atau mengembalikannya.</p>
            <p>Durasi default {settings.defaultLoanDays} hari · maksimal {settings.maxBooksPerBorrower} buku aktif per kontak.</p>
          </div>
        ) : (
          <div className="book-confirmation">
            <div>
              <p className="code">{result.copy.copyCode}</p>
              <h3>{result.copy.title}</h3>
              <p className="muted">Rak {result.copy.rackCode} · {result.copy.condition.replaceAll("_", " ")}</p>
              <Link className="login-help-link" href={`/catalog/${result.copy.bookId}`}>Lihat eksemplar di katalog</Link>
            </div>
            {result.loan ? (
              <div className="circulation-transaction">
                <span className={`status-chip${loanStatus === "terlambat" ? " status-chip--overdue" : ""}`}>
                  {loanStatus === "terlambat" ? "Terlambat" : "Sedang dipinjam"}
                </span>
                <dl className="circulation-loan-details">
                  <div><dt>Peminjam</dt><dd>{result.loan.borrower_name}</dd></div>
                  <div><dt>Kontak</dt><dd>{result.loan.borrower_contact}</dd></div>
                  <div><dt>Dipinjam</dt><dd>{formatLoanDate(result.loan.borrowed_at, settings.timezone)}</dd></div>
                  <div><dt>Jatuh tempo</dt><dd>{formatLoanDate(result.loan.due_date, settings.timezone)}</dd></div>
                </dl>
                <p>Pastikan buku fisik telah diterima sebelum mengonfirmasi.</p>
                <button className="button button--primary" type="button" disabled={busy} onClick={() => void transact("return")}>
                  {busy ? "Menyimpan…" : "Konfirmasi pengembalian"}
                </button>
              </div>
            ) : canBorrow ? (
              <form className="circulation-transaction" onSubmit={(event) => { event.preventDefault(); void transact("borrow"); }}>
                <span className="status-chip status-chip--accent">Tersedia</span>
                <div className="field">
                  <label htmlFor="borrower-name">Nama peminjam</label>
                  <input id="borrower-name" value={borrowerName} onChange={(event) => setBorrowerName(event.target.value)}
                    required minLength={2} maxLength={100} disabled={busy} autoComplete="off" />
                </div>
                <div className="field">
                  <label htmlFor="borrower-contact">Kontak peminjam</label>
                  <input id="borrower-contact" value={borrowerContact} onChange={(event) => setBorrowerContact(event.target.value)}
                    required minLength={3} maxLength={120} disabled={busy} autoComplete="off" aria-describedby="borrower-contact-help" />
                  <p id="borrower-contact-help" className="field__help">Gunakan nomor telepon atau email yang sama untuk orang yang sama. Kontak menjadi identitas batas peminjaman.</p>
                </div>
                <p className="muted">Jatuh tempo ditentukan saat transaksi: {settings.defaultLoanDays} hari, zona waktu {settings.timezone}.</p>
                <button className="button button--primary" type="submit" disabled={busy}>
                  {busy ? "Menyimpan…" : "Konfirmasi peminjaman"}
                </button>
              </form>
            ) : (
              <p className="inline-notice">{result.copy.status === "hilang"
                ? "Eksemplar ditandai hilang dan tidak dapat dipinjam."
                : result.copy.status === "dipinjam"
                  ? "Eksemplar berstatus dipinjam tanpa transaksi aktif. Minta admin memeriksa data inventaris."
                  : "Eksemplar rusak berat tidak dapat dipinjam."}</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
