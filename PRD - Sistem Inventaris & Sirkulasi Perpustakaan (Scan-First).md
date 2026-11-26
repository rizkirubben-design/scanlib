# **Product Requirements Document (PRD): Sistem Inventaris & Sirkulasi Perpustakaan (Scan-First)**

**Status Dokumen:** Final v1.0 (Siap Pengembangan)  
**Tanggal:** 23 November 2026  
**Target Platform:** Web App / PWA (Next.js App Router \+ Tailwind CSS \+ Supabase)  
**Mode Input Utama:** Kamera Smartphone (Browser) & USB Barcode Scanner

# **1\. Ringkasan Eksekutif & Latar Belakang**

Pengelolaan inventaris perpustakaan skala kecil hingga menengah sering terhambat oleh proses pendataan buku yang masih manual (mengetik judul, penulis, dan penerbit satu per satu di spreadsheet). Hal ini memicu inkonsistensi data, duplikasi entri, dan sulitnya melacak status fisik setiap buku saat dipinjam.  
Sistem ini dirancang dengan pendekatan Scan-First: petugas cukup memindai barcode ISBN di sampul belakang buku agar metadata tertarik otomatis dari API publik. Untuk buku lokal, diktat, atau buku lama yang tidak memiliki ISBN atau tidak terdaftar di API, sistem menyediakan alur input manual cepat yang langsung menghasilkan kode unik eksemplar beserta label QR / Barcode internal siap cetak.

# **2\. Tujuan Produk & Metrik Keberhasilan**

* **Mempercepat Input Katalog:** Mengurangi waktu pendataan buku ber-ISBN dari sekitar 2 menit (ketik manual) menjadi di bawah 15 detik per buku.  
* **Akurasi Stok Fisik (1:1):** Memisahkan metadata judul buku dengan eksemplar fisiknya sehingga setiap kopi buku memiliki identitas, lokasi rak, kondisi, dan status pelacakan masing-masing.  
* **Cakupan 100% Koleksi:** Memastikan buku non-ISBN, diktat, atau terbitan lokal tetap terdata rapi dan memiliki label pindai standar.

# **3\. Target Pengguna (User Personas)**

1. **Admin / Pustakawan Utama:** Bertanggung jawab atas input massal buku baru, manajemen kategori/rak, cetak stiker label massal, pengaturan kebijakan perpustakaan, dan audit stok opname.  
2. **Petugas Meja Sirkulasi:** Melayani peminjaman, pengembalian, dan pengecekan status ketersediaan buku dengan cepat menggunakan scanner USB atau kamera.  
3. **Anggota / Pengunjung (Fase 2):** Melihat katalog buku yang tersedia melalui halaman OPAC ringan.

# **4\. Arsitektur Data Inti (Pemisahan Katalog & Eksemplar)**

Sistem **tidak boleh** menjadikan ISBN sebagai primary key stok karena satu judul buku (satu ISBN) dapat memiliki banyak kopi fisik. Data dipisahkan menjadi tiga tabel utama (plus tabel konfigurasi):

| Entitas / Tabel | Fungsi | Kolom Kunci |
| :---- | :---- | :---- |
| **books** (Master Judul) | Menyimpan metadata bibliografi buku. | `id` (UUID), `isbn_13` (Nullable, Unique jika terisi), `title`, `author`, `publisher`, `publish_year`, `cover_url`, `category_code`, `is_manual_entry`, `created_at` |
| **book\_copies** (Eksemplar Fisik) | Menyimpan setiap unit fisik buku di rak. | `id` (UUID), `book_id` (FK ke `books`), `copy_code` (Unique, misal `PSI-26-0001`), `rack_location`, `condition` (`baik` / `rusak_ringan` / `rusak_berat`), `status` (`tersedia` / `dipinjam` / `hilang`), `is_label_printed` (boolean) |
| **loans** (Sirkulasi \- Fase 2\) | Mencatat riwayat peminjaman & pengembalian. | `id` (UUID), `copy_id` (FK ke `book_copies`), `borrower_name`, `borrower_contact`, `borrowed_at`, `due_date`, `returned_at`, `status` (`aktif` / `selesai` / `terlambat`) |
| **library\_settings** (Pengaturan) | Menyimpan konfigurasi dinamis agar tidak perlu mengubah kode. | `library_name`, `label_prefix`, `default_loan_days`, `max_books_per_borrower`, `label_format` (`qr` / `code128`) |

# **5\. Ruang Lingkup Fitur (Scope)**

# **A. Fase 1: MVP (Inventaris, Pelabelan & Pencarian)**

## **1\. Pemindai Universal (Dual Input)**

* **Kamera Smartphone/Tablet:** Pemindaian langsung di browser (mendukung QR Code untuk label internal dan EAN-13/ISBN-10 untuk buku penerbit).  
* **USB Barcode Scanner:** Mode input cepat dengan auto-focus pada kolom input sehingga scanner langsung mengisi string dan mengeksekusi pencarian saat menerima karakter `Enter`.

## **2\. Auto-Lookup & Normalisasi ISBN**

* Jika buku dipindai menggunakan ISBN-10, sistem otomatis mengonversinya ke format ISBN-13 agar konsisten.  
* Sistem mengecek database lokal terlebih dahulu. Jika judul sudah ada, tampilkan kartu buku dan tombol cepat **"Tambah Eksemplar Baru"** tanpa mengetik ulang metadata.  
* Jika belum ada di database lokal, sistem memanggil Open Library API dengan fallback Google Books API untuk mengisi judul, penulis, penerbit, tahun terbit, dan URL sampul.

## **3\. Alur Fallback Manual & Pencegahan Duplikasi**

* Jika ISBN tidak ditemukan di API atau buku tidak ber-ISBN, sistem membuka form input manual cepat (kolom ISBN opsional).  
* Dilengkapi **Live Search Kemiripan Judul** saat petugas mengetik judul baru untuk mencegah entri ganda pada buku non-ISBN yang sama.

## **4\. Generator Kode & Antrean Cetak Label Massal**

* Setiap unit pada `book_copies` otomatis mendapatkan `copy_code` unik dengan format default `[KODE_KATEGORI]-[TAHUN_2DIGIT]-[URUTAN_4DIGIT]` (contoh: `PSI-26-0042`).  
* Mendukung render **QR Code** (default, lebih tahan baca di kamera HP) dan **Code 128** (opsional untuk scanner laser 1D).  
* **Antrean Cetak (Print Queue):** Buku yang baru ditambahkan (dan berstatus `is_label_printed = false`) masuk ke daftar cetak. Petugas dapat mengekspor PDF siap cetak dalam layout Grid A4 (untuk kertas stiker HVS \+ selotip pelindung) atau ukuran label thermal, lalu menandai label telah dicetak. Mendukung cetak ulang jika stiker rusak.

## **5\. Manajemen Katalog & Stok Opname Cepat**

* Pencarian instan berdasarkan judul, penulis, ISBN, atau `copy_code`.  
* Filter berdasarkan kategori, lokasi rak, kondisi fisik, dan status ketersediaan.

# **B. Fase 2: Pengembangan (Sirkulasi & Katalog Publik)**

* **Scan-to-Borrow & Scan-to-Return:** Petugas scan `copy_code` pada label buku, isi nama/kontak peminjam, dan sistem mencatat transaksi berdasarkan aturan default di `library_settings` (misal: durasi 7 hari, maks 2 buku).  
* **Pemantauan Keterlambatan:** Penanda otomatis untuk transaksi aktif yang melewati `due_date`.  
* **Katalog Publik (OPAC Ringan):** Halaman *read-only* tanpa login bagi pengunjung untuk mengecek ketersediaan buku dan lokasi raknya.

---

# **6\. Spesifikasi Halaman & UI (Screen Map)**

1. `/dashboard`: Ringkasan total judul, total eksemplar, status ketersediaan (tersedia/dipinjam), serta jumlah label yang belum dicetak.  
2. `/scan`: Halaman kerja utama dengan toggle Kamera / USB Scanner, auto-lookup ISBN, form konfirmasi cepat, dan tombol fallback manual.  
3. `/catalog` & `/catalog/[id]`: Daftar seluruh buku dengan pencarian/filter, serta halaman detail judul yang menampilkan daftar seluruh eksemplar fisik (`book_copies`) beserta tombol tambah kopi atau ubah kondisi.  
4. `/labels`: Halaman Antrean Cetak Label untuk memilih eksemplar, memilih format (QR / Code 128\) dan ukuran kertas (Grid A4 / Thermal), lalu mengunduh PDF siap cetak.  
5. `/settings`: Pengaturan nama perpustakaan, daftar kode kategori rak, format kode label, serta kebijakan pinjam default (Fase 2).

---

# **7\. Alur Pengguna Utama (User Flows)**

# **Flow 1: Input Buku Baru (Scan-to-Catalog)**

6. Petugas membuka `/scan` dan memindai barcode belakang buku (atau menembak dengan scanner USB).  
7. **Skenario A (ISBN ada di database lokal):** Muncul konfirmasi buku sudah terdaftar \-\> Petugas cukup isi lokasi rak & jumlah kopi \-\> Klik Simpan \-\> Eksemplar baru dibuat dan masuk ke antrean cetak.  
8. **Skenario B (ISBN ada di API):** Form terisi otomatis \-\> Petugas pilih kategori, lokasi rak & jumlah kopi \-\> Klik Simpan \-\> Data masuk ke `books` dan `book_copies` \-\> Masuk ke antrean cetak.  
9. **Skenario C (ISBN tidak ada di API / Non-ISBN):** Petugas klik Input Manual \-\> Ketik judul (sistem menampilkan sugesti judul mirip) \-\> Isi penulis, kategori, rak \-\> Klik Simpan \-\> Sistem menghasilkan `copy_code` dan QR Code internal \-\> Masuk ke antrean cetak.

# **Flow 2: Cetak & Tempel Label**

1. Petugas membuka `/labels` untuk melihat daftar eksemplar yang belum dicetak.  
2. Memilih semua atau sebagian buku, memilih format QR Code / Code 128 dan layout Grid A4 / Thermal.  
3. Klik **Generate PDF & Print**, menempelkan stiker ke punggung/pojok buku, lalu mengonfirmasi "Tandai Sudah Dicetak".

# **8\. Kebutuhan Non-Fungsional & Aturan Konfigurasi Default**

* **Stack Teknis:** Next.js (App Router \+ Tailwind CSS) sebagai frontend/PWA, Supabase (PostgreSQL \+ Auth \+ Storage) sebagai backend.  
* **Performa Lookup:** Timeout API eksternal dibatasi maksimal 3 detik dengan fallback otomatis ke mode manual agar petugas tidak menunggu lama saat koneksi lambat.  
* **Keamanan & Akses:** Seluruh rute manajemen (`/dashboard`, `/scan`, `/labels`, `/settings`) dilindungi Supabase Auth; hanya halaman OPAC publik (Fase 2\) yang dapat diakses tanpa login.  
* **Konfigurasi Default Awal** (dapat diubah kapan saja di `/settings`):  
  * Prefix label default: `LIB` atau kode kategori 3 huruf (mis. `UMU`, `PSI`, `REF`).  
  * Jenis label default: QR Code.  
  * Kebijakan sirkulasi default (Fase 2): Durasi pinjam 7 hari, maksimal 2 buku per peminjam.

# **9\. Risiko Operasional & Mitigasi**

1. 

| Risiko | Dampak | Mitigasi dalam Desain Sistem |
| :---- | :---- | :---- |
| **Buku lokal tidak ditemukan di API global** | Proses input terhenti jika sistem mewajibkan API berhasil. | Jadikan API sebagai *helper* (auto-fill) dengan timeout 3 detik; sediakan tombol skip ke form manual kapan saja. |
| **Duplikasi entri pada buku non-ISBN** | Satu buku tercatat sebagai dua judul terpisah. | Terapkan *live search* pencocokan judul sebelum menyimpan entri baru. |
| **Tinta label thermal cepat pudar** | Stiker tidak terbaca setelah beberapa bulan. | Sediakan layout Grid Stiker HVS A4 (untuk dilapisi selotip bening) sebagai opsi cetak utama selain thermal. |
| **Salah cetak atau stiker rusak** | Buku tidak bisa dipindai saat stok opname. | Sediakan fitur cetak ulang (Reprint Label) pada detail setiap eksemplar di `/catalog/[id]`. |

# **10\. Kriteria Penerimaan (Acceptance Criteria) MVP**

2. Petugas dapat memindai ISBN melalui kamera HP maupun USB scanner dan melihat metadata terisi otomatis dalam waktu kurang dari 3 detik (jika tersedia di API).  
3. Petugas dapat menginput buku tanpa ISBN, mendapat copy\_code unik otomatis, dan melihat pratinjau QR Code/Barcode-nya.  
4. Pemindaian ISBN yang sama untuk kedua kalinya tidak membuat baris baru di tabel books, melainkan menambah baris baru di tabel book\_copies.  
5. Halaman /labels dapat menghasilkan file PDF Grid A4 berisi QR Code dan copy\_code yang terbaca jelas saat diuji pindai ulang dengan kamera HP.