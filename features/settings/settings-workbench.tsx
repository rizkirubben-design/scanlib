"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import {
  addCategoryAction,
  addRackAction,
  toggleReferenceAction,
  updateSettingsAction,
} from "@/app/actions/inventory";
import type {
  Category,
  LabelFormat,
  LabelLayout,
  LibrarySettings,
  RackLocation,
} from "@/lib/domain";

export function SettingsWorkbench({
  initialSettings,
  categories,
  racks,
}: {
  initialSettings: LibrarySettings;
  categories: Category[];
  racks: RackLocation[];
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [categoryCode, setCategoryCode] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryMessage, setCategoryMessage] = useState("");
  const [rackCode, setRackCode] = useState("");
  const [rackName, setRackName] = useState("");
  const [rackMessage, setRackMessage] = useState("");

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await updateSettingsAction(settings);
    setPending(false);
    setMessage(result.ok ? "Pengaturan tersimpan." : result.message);
  }

  async function addCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await addCategoryAction({ code: categoryCode, name: categoryName });
    setCategoryMessage(result.ok ? "Kategori ditambahkan. Muat ulang untuk melihat daftar terbaru." : result.message);
    if (result.ok) {
      setCategoryCode("");
      setCategoryName("");
    }
  }

  async function addRack(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await addRackAction({ code: rackCode, name: rackName.trim() || null });
    setRackMessage(result.ok ? "Rak ditambahkan. Muat ulang untuk melihat daftar terbaru." : result.message);
    if (result.ok) {
      setRackCode("");
      setRackName("");
    }
  }

  async function toggle(type: "category" | "rack", id: string, active: boolean) {
    const result = await toggleReferenceAction({ type, id, active });
    const setter = type === "category" ? setCategoryMessage : setRackMessage;
    setter(result.ok ? "Status diperbarui. Muat ulang untuk menyegarkan daftar." : result.message);
  }

  return (
    <div className="settings-workbench">
      <form className="settings-form surface--paper" onSubmit={saveSettings}>
        <div className="settings-section-heading">
          <h2>Identitas dan kode</h2>
          <p>Perubahan awalan hanya berlaku pada eksemplar baru.</p>
        </div>
        <div className="form-grid">
          <div className="field form-grid__wide">
            <label htmlFor="library-name">Nama perpustakaan</label>
            <input
              id="library-name"
              value={settings.libraryName}
              onChange={(event) => setSettings((current) => ({ ...current, libraryName: event.target.value }))}
              required
              minLength={2}
              maxLength={120}
            />
            <p className="field__help">Nama ini tercetak pada label inventaris.</p>
          </div>
          <div className="field">
            <label htmlFor="label-prefix">Awalan label</label>
            <input
              id="label-prefix"
              className="code"
              value={settings.labelPrefix}
              onChange={(event) => setSettings((current) => ({ ...current, labelPrefix: event.target.value.toUpperCase() }))}
              pattern="[A-Z0-9]{2,8}"
              minLength={2}
              maxLength={8}
              required
            />
            <p className="field__help">Dua sampai delapan huruf atau angka.</p>
          </div>
          <div className="field checkbox-field">
            <span className="field__label">Sumber awalan</span>
            <label>
              <input
                type="checkbox"
                checked={settings.codeUsesCategory}
                onChange={(event) => setSettings((current) => ({ ...current, codeUsesCategory: event.target.checked }))}
              />
              Gunakan kode kategori
            </label>
            <p className="field__help">Jika dimatikan, semua kode baru memakai awalan label.</p>
          </div>
          <div className="field">
            <label htmlFor="timezone">Zona waktu kode</label>
            <select
              id="timezone"
              value={settings.timezone}
              onChange={(event) => setSettings((current) => ({ ...current, timezone: event.target.value }))}
            >
              <option value="Asia/Jakarta">Asia/Jakarta</option>
              <option value="Asia/Makassar">Asia/Makassar</option>
              <option value="Asia/Jayapura">Asia/Jayapura</option>
              <option value="UTC">UTC</option>
            </select>
            <p className="field__help">Menentukan dua digit tahun pada copy_code.</p>
          </div>
        </div>

        <div className="settings-section-heading settings-section-heading--ruled">
          <h2>Label dan kebijakan</h2>
          <p>Format default dapat diubah lagi saat mencetak.</p>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="default-format">Jenis label default</label>
            <select
              id="default-format"
              value={settings.defaultLabelFormat}
              onChange={(event) => setSettings((current) => ({ ...current, defaultLabelFormat: event.target.value as LabelFormat }))}
            >
              <option value="qr">QR Code</option>
              <option value="code128">Code 128</option>
            </select>
            <p className="field__help">QR lebih mudah dibaca kamera ponsel.</p>
          </div>
          <div className="field">
            <label htmlFor="default-layout">Kertas default</label>
            <select
              id="default-layout"
              value={settings.defaultLabelLayout}
              onChange={(event) => setSettings((current) => ({ ...current, defaultLabelLayout: event.target.value as LabelLayout }))}
            >
              <option value="a4_grid">Grid A4</option>
              <option value="thermal_50x30">Thermal 50 × 30 mm</option>
            </select>
            <p className="field__help">PDF harus dicetak pada skala 100%.</p>
          </div>
          <div className="field">
            <label htmlFor="loan-days">Durasi pinjam default</label>
            <input
              id="loan-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={90}
              value={settings.defaultLoanDays}
              onChange={(event) => setSettings((current) => ({ ...current, defaultLoanDays: Number(event.target.value) }))}
            />
            <p className="field__help">Berlaku untuk transaksi baru; jatuh tempo pinjaman aktif tidak berubah.</p>
          </div>
          <div className="field">
            <label htmlFor="max-books">Maksimal buku per peminjam</label>
            <input
              id="max-books"
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              value={settings.maxBooksPerBorrower}
              onChange={(event) => setSettings((current) => ({ ...current, maxBooksPerBorrower: Number(event.target.value) }))}
            />
            <p className="field__help">Batas transaksi aktif berdasarkan kontak peminjam, termasuk pinjaman terlambat.</p>
          </div>
        </div>
        <div className="form-actions">
          <span className="settings-message" aria-live="polite">{message}</span>
          <button className="button button--primary" type="submit" disabled={pending} aria-busy={pending}>
            {pending ? <span className="spinner" aria-hidden="true" /> : <Check aria-hidden="true" size={18} />}
            {pending ? "Menyimpan" : "Simpan pengaturan"}
          </button>
        </div>
      </form>

      <section className="reference-section" aria-labelledby="category-title">
        <div className="reference-section__heading">
          <div>
            <h2 id="category-title">Kategori</h2>
            <p>Kode aktif dapat dipakai sebagai awalan copy_code.</p>
          </div>
        </div>
        <div className="reference-layout">
          <div className="reference-list">
            {categories.map((category) => (
              <div className="reference-row" key={category.id}>
                <span className="code">{category.code}</span>
                <span>{category.name}</span>
                <span className={`status-chip${category.is_active ? " status-chip--accent" : ""}`}>
                  {category.is_active ? "Aktif" : "Nonaktif"}
                </span>
                <button className="button button--quiet" type="button" onClick={() => toggle("category", category.id, !category.is_active)}>
                  {category.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </div>
            ))}
          </div>
          <form className="reference-form surface" onSubmit={addCategory}>
            <h3>Tambah kategori</h3>
            <div className="field">
              <label htmlFor="category-code">Kode</label>
              <input id="category-code" className="code" value={categoryCode} onChange={(event) => setCategoryCode(event.target.value.toUpperCase())} pattern="[A-Z0-9]{2,8}" required />
            </div>
            <div className="field">
              <label htmlFor="category-name">Nama</label>
              <input id="category-name" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required minLength={2} maxLength={80} />
            </div>
            <button className="button" type="submit"><Plus aria-hidden="true" size={17} />Tambah kategori</button>
            <p className="field__help" aria-live="polite">{categoryMessage}</p>
          </form>
        </div>
      </section>

      <section className="reference-section" aria-labelledby="rack-title">
        <div className="reference-section__heading">
          <div>
            <h2 id="rack-title">Lokasi rak</h2>
            <p>Gunakan kode singkat yang terlihat pada rak fisik.</p>
          </div>
        </div>
        <div className="reference-layout">
          <div className="reference-list">
            {racks.map((rack) => (
              <div className="reference-row" key={rack.id}>
                <span className="code">{rack.code}</span>
                <span>{rack.name || "Tanpa nama tambahan"}</span>
                <span className={`status-chip${rack.is_active ? " status-chip--accent" : ""}`}>
                  {rack.is_active ? "Aktif" : "Nonaktif"}
                </span>
                <button className="button button--quiet" type="button" onClick={() => toggle("rack", rack.id, !rack.is_active)}>
                  {rack.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </div>
            ))}
          </div>
          <form className="reference-form surface" onSubmit={addRack}>
            <h3>Tambah rak</h3>
            <div className="field">
              <label htmlFor="rack-code">Kode</label>
              <input id="rack-code" className="code" value={rackCode} onChange={(event) => setRackCode(event.target.value.toUpperCase())} pattern="[A-Z0-9][A-Z0-9-]{0,15}" required />
            </div>
            <div className="field">
              <label htmlFor="rack-name">Nama <span className="muted">(opsional)</span></label>
              <input id="rack-name" value={rackName} onChange={(event) => setRackName(event.target.value)} maxLength={80} />
            </div>
            <button className="button" type="submit"><Plus aria-hidden="true" size={17} />Tambah rak</button>
            <p className="field__help" aria-live="polite">{rackMessage}</p>
          </form>
        </div>
      </section>
    </div>
  );
}
