"use client";

import { Check, Download, QrCode } from "lucide-react";
import { useMemo, useState } from "react";
import { markLabelsPrintedAction } from "@/app/actions/inventory";
import type {
  LabelFormat,
  LabelLayout,
  LabelQueueItem,
} from "@/lib/domain";

export function LabelQueue({
  items,
  initialFormat,
  initialLayout,
  preselectedCopyId,
}: {
  items: LabelQueueItem[];
  initialFormat: LabelFormat;
  initialLayout: LabelLayout;
  preselectedCopyId?: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(preselectedCopyId ? [preselectedCopyId] : items.map((item) => item.copyId)),
  );
  const [format, setFormat] = useState<LabelFormat>(initialFormat);
  const [layout, setLayout] = useState<LabelLayout>(initialLayout);
  const [generating, setGenerating] = useState(false);
  const [marking, setMarking] = useState(false);
  const [pdfReady, setPdfReady] = useState(false);
  const [message, setMessage] = useState("");

  const selectedItems = useMemo(
    () => items.filter((item) => selected.has(item.copyId)),
    [items, selected],
  );
  const preview = selectedItems[0] ?? null;

  function toggle(id: string) {
    setPdfReady(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setPdfReady(false);
    setSelected((current) =>
      current.size === items.length
        ? new Set()
        : new Set(items.map((item) => item.copyId)),
    );
  }

  async function generatePdf() {
    if (selected.size === 0) {
      setMessage("Pilih setidaknya satu label.");
      return;
    }

    setGenerating(true);
    setPdfReady(false);
    setMessage("Menyusun PDF sesuai ukuran fisik…");
    try {
      const response = await fetch("/api/labels/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          copyIds: Array.from(selected),
          format,
          layout,
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { message?: string };
        setMessage(result.message ?? "PDF tidak dapat dibuat.");
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `scanlib-label-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setPdfReady(true);
      setMessage(
        "PDF diunduh. Cetak pada skala 100%, lalu konfirmasi setelah label benar-benar tercetak.",
      );
    } catch {
      setMessage("Unduhan terputus. Coba buat PDF kembali.");
    } finally {
      setGenerating(false);
    }
  }

  async function markPrinted() {
    setMarking(true);
    const result = await markLabelsPrintedAction({ copyIds: Array.from(selected) });
    setMarking(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage(`${result.data.count} label ditandai sudah dicetak.`);
    setSelected(new Set());
    setPdfReady(false);
  }

  return (
    <div className="label-workbench">
      <section className="label-options surface" aria-labelledby="label-options-title">
        <div>
          <h2 id="label-options-title">Format cetak</h2>
          <p>Pilih kode dan kertas sebelum membuat PDF.</p>
        </div>

        <fieldset className="choice-group">
          <legend>Jenis kode</legend>
          <label>
            <input type="radio" name="format" value="qr" checked={format === "qr"} onChange={() => { setFormat("qr"); setPdfReady(false); }} />
            QR Code
          </label>
          <label>
            <input type="radio" name="format" value="code128" checked={format === "code128"} onChange={() => { setFormat("code128"); setPdfReady(false); }} />
            Code 128
          </label>
        </fieldset>

        <fieldset className="choice-group">
          <legend>Ukuran kertas</legend>
          <label>
            <input type="radio" name="layout" value="a4_grid" checked={layout === "a4_grid"} onChange={() => { setLayout("a4_grid"); setPdfReady(false); }} />
            Grid A4
          </label>
          <label>
            <input type="radio" name="layout" value="thermal_50x30" checked={layout === "thermal_50x30"} onChange={() => { setLayout("thermal_50x30"); setPdfReady(false); }} />
            Thermal 50 × 30 mm
          </label>
        </fieldset>

        <div className="label-preview" aria-live="polite">
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/barcode?value=${encodeURIComponent(preview.copyCode)}&format=${format}`}
                alt={`${format === "qr" ? "QR Code" : "Code 128"} ${preview.copyCode}`}
                width={156}
                height={156}
              />
              <strong className="code">{preview.copyCode}</strong>
              <span>{preview.title}</span>
              <small>Rak {preview.rackCode}</small>
            </>
          ) : (
            <>
              <QrCode aria-hidden="true" size={28} />
              <span>Pilih label untuk melihat pratinjau.</span>
            </>
          )}
        </div>

        <div className="label-options__actions">
          <button
            className="button button--primary"
            type="button"
            onClick={generatePdf}
            disabled={generating || selected.size === 0}
            aria-busy={generating}
          >
            {generating ? <span className="spinner" aria-hidden="true" /> : <Download aria-hidden="true" size={18} />}
            {generating ? "Membuat PDF" : "Unduh PDF"}
          </button>
          <button
            className="button"
            type="button"
            onClick={markPrinted}
            disabled={!pdfReady || marking}
            aria-busy={marking}
            title={!pdfReady ? "Unduh PDF terlebih dahulu" : undefined}
          >
            {marking ? <span className="spinner" aria-hidden="true" /> : <Check aria-hidden="true" size={18} />}
            {marking ? "Menyimpan" : "Tandai sudah dicetak"}
          </button>
        </div>
        <p className="label-message" aria-live="polite">{message}</p>
      </section>

      <section className="label-queue" aria-labelledby="queue-title">
        <div className="label-queue__heading">
          <div>
            <h2 id="queue-title">Antrean label</h2>
            <p className="num">{selected.size} dari {items.length} dipilih</p>
          </div>
          <button className="button button--quiet" type="button" onClick={toggleAll}>
            {selected.size === items.length ? "Batalkan semua" : "Pilih semua"}
          </button>
        </div>
        <div className="table-wrap">
          <table className="data-table label-table">
            <thead>
              <tr>
                <th><span className="visually-hidden">Pilih</span></th>
                <th>copy_code</th>
                <th>Judul</th>
                <th>Rak</th>
                <th>Riwayat cetak</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.copyId}>
                  <td data-label="Pilih">
                    <input
                      type="checkbox"
                      checked={selected.has(item.copyId)}
                      onChange={() => toggle(item.copyId)}
                      aria-label={`Pilih label ${item.copyCode}`}
                    />
                  </td>
                  <td data-label="copy_code" className="code">{item.copyCode}</td>
                  <td data-label="Judul">
                    <span className="table-title">
                      <span>{item.title}</span>
                      <span className="muted">{item.author || "Penulis tidak tercatat"}</span>
                    </span>
                  </td>
                  <td data-label="Rak">{item.rackCode}</td>
                  <td data-label="Riwayat cetak">
                    {item.isLabelPrinted ? (
                      <span className="status-chip status-chip--accent">{item.printCount} kali</span>
                    ) : (
                      <span className="status-chip">Belum dicetak</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
