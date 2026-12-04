# Scanlib

Sistem inventaris dan sirkulasi perpustakaan berbasis pemindaian untuk mencatat judul, melacak setiap eksemplar fisik, mencetak label QR atau Code 128, serta melayani peminjaman. Implementasi mencakup Fase 1 dan Fase 2 dari PRD di repositori ini.

## Fitur MVP

- Kamera browser untuk QR, EAN-13, dan Code 128
- Scanner USB: ISBN lengkap dicari otomatis, dengan atau tanpa akhiran `Enter`
- Normalisasi ISBN-10 ke ISBN-13
- Pencarian ISBN dari katalog lokal, SLiMS (opsional), Open Library, dan Google Books; formulir manual tersedia setelah tiga detik tanpa menghentikan pencarian
- Input manual dan peringatan judul serupa
- Pemisahan judul (`books`) dan eksemplar (`book_copies`)
- `copy_code` atomik dengan format `KATEGORI-YY-NNNN`
- Katalog, filter stok, kondisi, lokasi, dan status; admin dapat mengoreksi metadata dan menghapus judul kosong atau eksemplar tanpa riwayat pinjam.
- PDF Grid A4 atau thermal 50 × 30 mm
- Supabase Auth, RLS, dan tiga peran: `admin`, `staff`, `member`
- Manifest PWA dan antarmuka responsif berbahasa Indonesia

## Stack

- Next.js 16 App Router dan React 19
- Tailwind CSS 4 dan komponen shadcn/ui lokal (`components/ui/`)
- Supabase PostgreSQL dan Auth
- ZXing untuk pembacaan barcode
- bwip-js dan pdf-lib untuk label
- Vitest dan Playwright

## Alur penerimaan buku

1. Di **Pindai buku**, gunakan scanner USB atau pilih **Kamera → Mulai kamera**. Kode dibaca di perangkat; gambar kamera tidak dikirim ke penyedia metadata. ISBN dicocokkan dengan katalog lokal, lalu indeks SIBI jika aktif, dan SLiMS utama jika dikonfigurasi. Dengan UNEJ sebagai SLiMS utama, UNIMED menjadi cadangan bawaan. Katalog SLiMS tambahan bisa digunakan bersama [Open Library](https://openlibrary.org/dev/docs/api/books) dan Google Books.
2. ISBN juga dapat dimasukkan di formulir **Input manual**. Jika respons lambat, setelah tiga detik Anda dapat mengisi formulir sambil menunggu. Pencarian eksternal berhenti paling lambat setelah 12 detik. Hasil eksternal hanya melengkapi kolom kosong; bila ISBN sudah terdaftar, metadata katalog lokal digunakan untuk menambah eksemplar. Jika metadata tidak tersedia, ISBN tetap tersimpan di formulir. Untuk buku tanpa ISBN, biarkan kolom ISBN kosong.
3. Jika edisi belum cocok, pilih **Cari judul di katalog** dari draf untuk membandingkan hasil tanpa mengulang pemindaian. Periksa tahun, penerbit, dan edisi sebelum memilih hasil.
4. Setelah disimpan, setiap eksemplar memperoleh `copy_code` dan QR unik. Pilih **Buka antrean label QR** untuk mengunduh PDF. QR berisi kode eksemplar, bukan ISBN buatan; pindai kembali untuk inventaris atau sirkulasi.

### Mengoreksi katalog

Di **Katalog → Buka**, admin dapat memilih **Edit data judul** untuk memperbaiki judul, penulis, penerbit, tahun, ISBN, atau kategori. Perubahan berlaku ke semua eksemplar tanpa mengganti kode atau sumber metadata. ISBN yang sudah dipakai judul lain ditolak, bukan digabungkan. Rak, kondisi, dan status dikelola per eksemplar; peminjaman/pengembalian tetap melalui sirkulasi.

**Hapus eksemplar** meminta konfirmasi yang menampilkan kode eksemplar dan tidak menghapus judul atau kopi lain. Eksemplar yang sedang atau pernah dipinjam tidak dapat dihapus. **Hapus judul** baru tersedia setelah tidak ada eksemplar dan memerlukan konfirmasi terpisah. Terapkan `supabase/migrations/202611250007_catalog_edits_and_deletes.sql` sebelum memakai fitur ini.

## Menjalankan secara lokal

1. Salin `.env.example` menjadi `.env.local`.
2. Isi URL dan publishable key dari Supabase Project Settings.
3. Terapkan migrasi database.
4. Jalankan aplikasi.

```bash
npm install
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
npm run dev
```

Kamera browser memerlukan `localhost` atau HTTPS. Untuk melihat empty state tanpa Supabase pada mesin lokal, jalankan dengan `SCANLIB_DEMO_MODE=true`. Mode ini hanya aktif di development dan tidak menyimpan data.

## Konfigurasi Supabase Auth

1. Nonaktifkan public sign-up di Supabase Auth.
2. Atur Site URL sesuai `NEXT_PUBLIC_SITE_URL`.
3. Tambahkan `https://domain-anda/auth/callback` pada Redirect URLs.
4. Buat atau undang akun admin pertama melalui Auth Users di Supabase Dashboard. Jadikan akun tersebut admin melalui SQL Editor:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users where email = 'admin@example.com'
);
```

Trigger migrasi otomatis membuat baris `profiles` untuk setiap pengguna baru dengan peran `member`; metadata Auth tidak dapat memberikan akses petugas.

### Menambah akun dari Pengaturan

1. Ambil secret key `sb_secret_...` dari proyek Supabase yang sama. Setel `SUPABASE_SECRET_KEY` di server (misalnya di `.env.local` atau di environment deployment), lalu mulai ulang server atau deploy ulang. Jangan gunakan awalan `NEXT_PUBLIC_`. Tanpa key ini, penambahan akun dari aplikasi dinonaktifkan, tetapi pengelolaan peran dan status tetap tersedia.
2. Masuk sebagai admin dan buka **Pengaturan → Akun dan peran → Tambah akun**. Masukkan nama lengkap, alamat email yang kepemilikannya sudah diverifikasi, dan kata sandi awal. Aplikasi mengonfirmasi email saat membuat akun dan tidak mengirim undangan otomatis.
3. Akun langsung muncul sebagai **Anggota**. Jika diperlukan, gunakan **Simpan akses** pada akun tersebut untuk mengubah peran. Bagikan kata sandi awal melalui saluran aman; pengguna dapat menggantinya melalui **Lupa kata sandi?** setelah pemulihan email dikonfigurasi.

## RBAC: tiga peran sesuai persona PRD

| Akses | `admin` — Pustakawan utama | `staff` — Petugas sirkulasi | `member` — Anggota/pengunjung |
| --- | --- | --- | --- |
| Ringkasan (`/dashboard`) | Baca | Baca | Tidak |
| Katalog internal dan detail stok (`/catalog`) | Baca dan kelola | Baca saja | Tidak |
| Input buku, tambah kopi, kondisi/rak (`/scan`) | Ya | Tidak | Tidak |
| Cetak dan konfirmasi label (`/labels`) | Ya | Tidak | Tidak |
| Pinjam, kembali, riwayat/keterlambatan (`/circulation`) | Ya | Ya | Tidak |
| Kategori, rak, kebijakan, akses akun (`/settings`) | Ya | Tidak | Tidak |
| OPAC read-only (`/opac`) | Ya | Ya | Ya, juga tanpa login |
| Halaman awal setelah masuk | `/dashboard` | `/circulation` | `/opac` |

Peran diambil dari `profiles` pada setiap permintaan, bukan dari metadata pengguna atau klaim peran JWT. Akun nonaktif, profil hilang, atau peran tidak dikenal tidak mendapat akses manajemen. Semua halaman, DAL, Server Actions, dan API memverifikasi izin; API mengembalikan `401` tanpa sesi dan `403` bila peran tidak sesuai. RLS dan RPC database tetap melindungi akses PostgREST langsung. Anggota tidak dapat membaca riwayat/kontak peminjam, konfigurasi internal, atau profil pengguna lain.

Hanya admin aktif yang dapat mengubah peran/status akun melalui RPC `update_user_access`. Update langsung ke `profiles` dari client ditolak. Admin tidak dapat menurunkan peran atau menonaktifkan akun sendiri; minimal satu admin aktif dipertahankan. Perubahan akses diserialisasi dan diverifikasi ulang di database. Pemulihan kata sandi tersedia untuk semua peran akun aktif.

### Menerapkan migrasi RBAC

Terapkan kedua migrasi berikut **sebelum** menjalankan versi aplikasi ini:

- `supabase/migrations/202611250003_add_member_role.sql`
- `supabase/migrations/202611250004_role_based_access.sql`

```bash
npx supabase@latest db push
```

Penambahan enum dan kebijakan dipisahkan agar nilai enum `member` sudah di-commit sebelum digunakan PostgreSQL. Peran admin/staff yang sudah ada dipertahankan; akun baru default anggota. Perubahan hak staff berlaku segera: inventaris dan label kini khusus admin.

Untuk preview RBAC lokal/E2E, cookie `scanlib-demo-role` dapat berisi `admin`, `staff`, `member`, atau `anonymous` **hanya ketika** `SCANLIB_DEMO_MODE=true` di non-production. Cookie ini tidak dibaca saat memakai Supabase atau di production, dan demo tidak menyimpan data.

## Variabel lingkungan

| Nama | Wajib | Fungsi |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Ya | URL proyek Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Ya | Publishable key yang tunduk pada RLS |
| `NEXT_PUBLIC_SITE_URL` | Ya | URL aplikasi dan callback pemulihan kata sandi |
| `SUPABASE_SECRET_KEY` | Hanya untuk tambah akun | Key `sb_secret_...`, hanya di server; dipakai untuk membuat akun melalui Supabase Auth Admin |
| `SLIMS_OPAC_URL` | Tidak | URL OPAC publik SLiMS untuk pencarian ISBN dan judul; hanya dibaca di server. Pencarian judul memakai OPAC SLiMS publik bawaan (UNIMED) jika tidak disetel; setel kosong untuk menonaktifkan SLiMS. Pencarian ISBN hanya memakai SLiMS yang dikonfigurasi. |
| `SLIMS_FALLBACK_URLS` | Tidak | Maksimal empat URL OPAC cadangan untuk ISBN dan judul, dipisahkan koma. Jika tidak disetel, UNIMED menjadi cadangan bawaan untuk UNEJ. Setel kosong untuk menonaktifkan seluruh cadangan. |
| `SLIMS_ISBN_FALLBACK_URL`, `SLIMS_TITLE_FALLBACK_URL` | Tidak | Pengaturan lama untuk satu cadangan per jenis pencarian; hanya digunakan jika `SLIMS_FALLBACK_URLS` tidak disetel. |
| `SIBI_TITLE_SEARCH_ENABLED` | Tidak | Setel `true` setelah migrasi SIBI diterapkan; mengaktifkan pengisian otomatis dari indeks ISBN SIBI dan menambah dua katalog SIBI untuk pencarian judul. |
| `GOOGLE_BOOKS_API_KEY` | Tidak | Kuota fallback Google Books yang lebih stabil |
| `SCANLIB_DEMO_MODE` | Tidak | Empty-state lokal tanpa koneksi database |

### Mengaktifkan pencarian ISBN dan judul dari SLiMS

1. Gunakan OPAC SLiMS 9 Bulian yang dapat diakses server Scanlib tanpa login. Pastikan hasil pencarian JSON-LD aktif (pengaturan SLiMS `jsonld_result`). Tidak perlu akses MySQL atau API key SLiMS.
2. Terapkan migrasi hingga `supabase/migrations/202611250006_preserve_slims_without_isbn.sql` dengan `npx supabase@latest db push` agar sumber metadata SLiMS tersimpan, termasuk untuk buku tanpa ISBN.
3. Contoh konfigurasi memakai [Perpustakaan Universitas Jember (UNEJ)](https://library.unej.ac.id/): `SLIMS_OPAC_URL=https://library.unej.ac.id/`. Simpan di `.env.local` dan mulai ulang server, atau setel di Vercel Project Settings → Environment Variables dan deploy ulang. `.env.local` lokal tidak ikut terkirim ke Vercel, jadi variabel ini perlu diatur terpisah di Vercel. URL HTTPS OPAC SLiMS lain dapat digunakan jika mendukung JSON-LD tanpa redirect; biarkan kosong untuk menonaktifkan SLiMS. Jika tidak disetel, pencarian judul tetap mencoba OPAC SLiMS publik bawaan (UNIMED).
4. Uji dengan *Laut Bercerita* karya Leila S. Chudori: [ISBN `9786024246945` di UNEJ](https://library.unej.ac.id/index.php?search=Search&JSONLD=true&isbn=9786024246945). Respons kecocokan berupa JSON dengan `@graph`, bukan halaman HTML. Satu ISBN dapat menunjuk ke lebih dari satu rekaman; periksa edisinya.
5. Jika pindai ISBN tidak menemukan edisi yang benar, atau buku tidak memiliki ISBN, buka **Pindai buku → Input manual**. Ketik sebagian judul (minimal tiga karakter), klik **Cari judul di katalog**, dan gunakan **Berikutnya** untuk melihat halaman lain. Cocokkan penulis, penerbit, tahun dan ISBN sebelum memilih hasil. ISBN dari katalog yang kosong, tidak valid, atau ambigu tidak disalin. Pemilihan hasil hanya mengisi formulir; buku baru dicatat saat admin menekan **Simpan buku**.

**Untuk SDIT dan TKIT:** pilih OPAC yang memiliki koleksi buku cerita anak, buku pelajaran SD, atau bacaan Islam anak. [Perpustakaan KPK](https://perpustakaan.kpk.go.id/) punya koleksi dongeng dan pendidikan karakter; [Perpustakaan UNJ](https://lib.unj.ac.id/slims2/) punya koleksi pendidikan anak dan bacaan anak. Keduanya ada di konfigurasi contoh bersama [UNIMED](https://library.unimed.ac.id/). Bila OPAC sekolah atau jaringan sekolah memiliki koleksi paling relevan, jadikan katalog utama lewat `SLIMS_OPAC_URL`.

```dotenv
SLIMS_OPAC_URL=https://library.unej.ac.id/
SLIMS_FALLBACK_URLS=https://perpustakaan.kpk.go.id/,https://lib.unj.ac.id/slims2/,https://library.unimed.ac.id/
```

Uji setiap OPAC dari server dengan menambahkan `index.php?search=Search&JSONLD=true&title=Dongeng` setelah URL dasarnya (atau tambahkan hanya bagian kueri jika URL sudah berakhir dengan `index.php`). Pastikan responsnya JSON dengan `@graph` tanpa redirect. Uji juga beberapa judul dan ISBN dari koleksi nyata sekolah sebelum mengaktifkan katalog. URL duplikat dan entri dengan format URL tidak valid dilewati.

- **Pemindaian ISBN:** katalog lokal didahulukan, lalu indeks SIBI (jika aktif). Jika belum cocok, katalog SLiMS utama mendapat prioritas hingga dua detik. Jika belum cocok, semua SLiMS cadangan mulai dicari bersama Open Library, tanpa membatalkan katalog utama. Google Books tetap dicoba jika belum ada hasil. Scanlib memakai kecocokan ISBN pertama dan tidak menggabungkan metadata antarkatalog. Semua sumber eksternal berbagi batas total 12 detik.
- **Pencarian judul:** Scanlib mencoba katalog utama lalu cadangan sesuai urutan jika hasil kosong, tidak valid, atau katalog lambat. Pencarian berhenti di katalog pertama yang memberi hasil, dalam batas total 12 detik. Gunakan pilihan **Katalog** untuk mencari langsung di katalog lain jika edisi yang tepat belum muncul. Tombol halaman tetap memakai katalog yang dipilih.

### Mengaktifkan SIBI untuk ISBN dan pencarian judul

1. Terapkan migrasi sampai `supabase/migrations/202611250009_preserve_sibi_without_isbn.sql` dengan `npx supabase@latest db push`.
2. Setel `SIBI_TITLE_SEARCH_ENABLED=true` di `.env.local` lalu mulai ulang server, atau di Environment Variables Vercel lalu deploy ulang. SIBI memakai API publik [SIBI Kemendikdasmen](https://buku.kemendikdasmen.go.id/) tanpa API key dan tidak masuk ke daftar URL SLiMS.
3. Di **Pindai buku**, pindai atau masukkan ISBN. Jika ISBN cocok persis di indeks SIBI, formulir terisi tanpa mengetik judul. Coba `9786021101254` (*Kring! Kring!*) atau `9786233881340` (*Bahasa Indonesia: Bergerak Bersama untuk SD/MI Kelas V (Edisi Revisi)*). Jika buku sudah terdaftar, data lokal tetap dipakai. Periksa data sebelum menekan **Simpan buku**.
4. Jika ISBN tidak cocok atau buku tidak punya ISBN, gunakan **Cari judul di katalog** di formulir. Pilih **SIBI Buku Nonteks** atau **SIBI Buku Teks SD/MI**. Keduanya juga dicoba otomatis setelah katalog SLiMS jika belum ada hasil.

Indeks SIBI mencakup metadata edisi PDF buku nonteks (termasuk koleksi transisi PAUD–SD) dan buku teks SD/MI. ISBN yang tidak valid atau digunakan untuk judul berbeda dilewati. Scan memakai snapshot `lib/books/data/sibi-isbn.json` dan tidak menghubungi API SIBI. Untuk penyegaran berkala, jalankan `npm run sync:sibi-isbn`, tinjau dan commit perubahan snapshot, lalu deploy ulang. Jika sinkronisasi gagal, snapshot sebelumnya tetap dipakai. Sinkronisasi ini tidak menambahkan buku atau eksemplar ke inventaris.

### Evaluasi 50 buku penerimaan

Gunakan [lembar 50 buku](docs/uji-perangkat/evaluasi-50-buku.csv) untuk **50 buku fisik berikutnya yang benar-benar diterima**, termasuk yang ISBN-nya hilang atau keliru. Satu baris per buku. Catat ISBN pada buku jika ada, judul/edisi, dan apakah **edisi di tangan** ditemukan oleh Scanlib (`ya`, `tidak`, atau `ragu`; catat sumbernya). Jika belum cocok, Anda dapat membuka situs LONTAR UI secara terpisah dan memeriksa halaman detailnya. Hasil yang hanya mirip judulnya bukan kecocokan. Biarkan kolom LONTAR kosong jika tidak diperiksa.

Setelah 50 baris terisi, hitung **jumlah edisi tepat yang tidak ditemukan Scanlib tetapi terkonfirmasi di LONTAR**: `COUNTIFS(D2:D51,"tidak",F2:F51,"ya")` pada lembar tersebut. Laporkan hasil dari 50 buku dan dari jumlah yang tidak ditemukan Scanlib (`COUNTIF(D2:D51,"tidak")`). Laporkan kasus ragu terpisah. Angka entri katalog mencakup tesis, jurnal, dan rekaman ganda; bukan jumlah buku ber-ISBN atau pengganti pengujian ini. Lembar awal tidak berisi hasil uji.

### Mengapa publishable key, bukan secret key?

`NEXT_PUBLIC_` berarti nilai dapat dimasukkan ke JavaScript browser saat `next build`; ini bukan tempat menyimpan rahasia. `lib/supabase/client.ts`, `lib/supabase/server.ts`, dan `lib/supabase/proxy.ts` menggunakan publishable key yang sama, dengan sesi pengguna dari Supabase Auth.

- **Publishable key (`sb_publishable_...`)** mengidentifikasi aplikasi, bukan memberikan hak admin. Tanpa sesi, permintaan memakai role database `anon`; dengan JWT pengguna yang valid, permintaan memakai `authenticated`. Grants, RLS, dan pemeriksaan izin RPC tetap membatasi akses. Peran bisnis `admin`/`staff`/`member` berasal dari `profiles`, bukan dari API key.
- **Secret key (`sb_secret_...`)** memberikan akses backend dengan role `service_role` yang melewati RLS. Key ini hanya untuk proses administratif tepercaya yang memiliki otorisasi sendiri, bukan untuk browser atau client SSR yang berjalan atas nama pengguna. Key legacy `service_role` juga tidak boleh dipakai di variabel publik.
- Hanya fitur **Tambah akun** yang menggunakan secret key, melalui client Auth Admin terpisah di server setelah izin admin diverifikasi. `next.config.ts` dan `lib/env.ts` tetap menolak key selain `sb_publishable_...` untuk konfigurasi publik.
- Publishable key aman diekspos **karena izin database dan RLS dikonfigurasi dengan benar**, bukan karena key disembunyikan. Jangan menonaktifkan RLS untuk mengatasi masalah koneksi.
- Jika secret/service-role key pernah dimasukkan ke `NEXT_PUBLIC_`, repository, atau bundle yang dideploy, **rotasi/revoke key tersebut di Supabase**; mengganti variabel lalu redeploy saja tidak mencabut key yang sudah bocor.

Referensi: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) dan [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables).

## Database

Migrasi berada di `supabase/migrations/`. Semua tabel publik memakai RLS. Fungsi `create_book_with_copies` menjalankan pembuatan judul, penguncian urutan, dan pembuatan beberapa eksemplar dalam satu transaksi. ISBN dan `copy_code` juga dilindungi constraint unik database.

Kategori dan rak awal hanyalah konfigurasi yang dapat diganti di `/settings`. Migrasi tidak menambahkan buku atau angka katalog contoh.

## Pemeriksaan kualitas

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e
```

[**Paket uji kamera, scanner USB, dan printer**](docs/uji-perangkat/README.md) berisi PDF siap cetak (A4 dan thermal 50 × 30 mm), kode pembanding, serta langkah menerima dan memindai dua eksemplar di staging.

Sebelum produksi, lakukan pengujian fisik berikut:

- ISBN penerbit dengan Android Chrome dan iPhone Safari
- Label QR dan Code 128 dengan kamera serta scanner USB
- PDF dicetak pada skala 100% di A4 dan printer thermal target
- Izin kamera diterima, ditolak, lalu dipulihkan
- Open Library lambat atau tidak tersedia sehingga form manual terbuka
- Pemindaian ISBN yang sama menambah eksemplar, bukan judul baru

## Deployment

Rekomendasi deployment adalah Vercel dan Supabase pada region terdekat. Terapkan migrasi sebelum versi aplikasi yang memakainya, simpan environment variables di platform, aktifkan backup Supabase, batasi Google Books API key, dan jalankan `npm run check` pada CI.

### Deploy ke Vercel

1. **Commit dan push implementasi aplikasi**, bukan hanya commit awal Create Next App. Periksa `git status --short` dan `git diff --cached --name-only`: folder `app/`, `components/`, `features/`, `lib/`, `supabase/`, `tests/`, `public/`, `proxy.ts`, konfigurasi, `package.json`, dan lockfile harus ikut commit. Sertakan `.env.example`, tetapi **jangan** `.env.local`, key rahasia, `node_modules/`, `.next*`, atau state/log `.pi/`.
2. Di Vercel Project Settings, pastikan repository benar, **Production Branch** adalah `main`, **Root Directory** adalah root repository ini (folder yang berisi `package.json`), dan **Framework Preset** adalah **Next.js**. Gunakan Build Command `npm run build` dan biarkan Output Directory pada default framework. Jangan arahkan deployment ke `public/` atau memakai static export: aplikasi memerlukan Server Actions, cookies, dan Proxy. `SCANLIB_DIST_DIR` hanya untuk build/test lokal terisolasi; tidak perlu diatur di Vercel.
3. Tambahkan variabel berikut ke environment **Production** (dan **Preview** jika digunakan) sebelum build:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_replace_me
   NEXT_PUBLIC_SITE_URL=https://scanlib-sooty.vercel.app
   SLIMS_OPAC_URL=https://library.unej.ac.id/
   SLIMS_FALLBACK_URLS=https://perpustakaan.kpk.go.id/,https://lib.unj.ac.id/slims2/,https://library.unimed.ac.id/
   ```

   `.env.local` di komputer tidak otomatis dikirim oleh deployment berbasis Git. Mengubah `NEXT_PUBLIC_` memerlukan build/deployment baru karena nilainya dimasukkan saat build. Tambahkan `SUPABASE_SECRET_KEY` sebagai variabel sensitif di environment tepercaya jika ingin mengaktifkan **Tambah akun**. Aktifkan `SIBI_TITLE_SEARCH_ENABLED=true` hanya setelah migrasi SIBI diterapkan.
4. Di Supabase Auth URL Configuration, atur Site URL ke URL produksi dan izinkan `https://scanlib-sooty.vercel.app/auth/callback` sebagai Redirect URL. Terapkan seluruh migrasi dan siapkan akun admin sesuai bagian Supabase Auth di atas. Site URL dipakai untuk tautan Auth/pemulihan kata sandi, bukan untuk mengganti routing `/` aplikasi.
5. Setelah push ke `main`, periksa deployment baru di Vercel: commit SHA harus sesuai `git rev-parse HEAD`, build harus sukses, dan deployment harus menjadi **Production** untuk domain tersebut. Redeploy commit starter yang sama tetap menghasilkan halaman starter; pastikan sumbernya sudah berubah terlebih dahulu.

### Jika domain masih menampilkan halaman default Next.js/Vercel

Halaman berjudul **Create Next App** dengan tombol **Deploy Now** adalah output starter, bukan redirect Auth Scanlib. Periksa status dan header respons:

```bash
curl -I https://scanlib-sooty.vercel.app/
curl -I https://scanlib-sooty.vercel.app/login
git log -1 --oneline
git status --short
```

Jika `/` mengembalikan `200` dengan halaman starter, sedangkan `/login` dan `/opac` mengembalikan `404`, domain kemungkinan masih memakai deployment starter atau sumber/root directory yang salah. Bandingkan commit deployment dengan commit yang sudah berisi implementasi. Tidak perlu menambahkan rewrite ke Vercel atau mengganti Supabase key untuk memperbaiki sumber deployment yang salah.

Perilaku implementasi `app/page.tsx` yang benar adalah `/` → `/login` tanpa sesi, `/dashboard` untuk admin, `/circulation` untuk staff, dan `/opac` untuk member. `/opac` juga dapat diakses publik. Setelah deployment, buka `/` tanpa sesi dan pastikan halaman **Masuk | Scanlib** muncul, lalu verifikasi `/opac` tidak lagi `404`.

## Fase 2: sirkulasi dan OPAC

- `/circulation`: scan QR / Code 128 melalui kamera, scanner USB, atau input kode untuk peminjaman dan pengembalian.
- Nama dan kontak peminjam wajib. Kontak adalah identitas batas peminjaman: pakai nomor telepon atau email yang sama untuk orang yang sama. Spasi/tanda baca nomor dan kapitalisasi email dinormalisasi; `0812…` dan `62812…` tetap kontak berbeda, jadi gunakan format konsisten.
- Durasi pinjam dan maksimal buku aktif diambil dari `/settings` saat transaksi dibuat. Mengubah durasi tidak mengubah jatuh tempo pinjaman lama; pinjaman terlambat tetap dihitung dalam batas aktif.
- Checkout mengunci kontak dan eksemplar dalam satu transaksi; satu eksemplar hanya boleh memiliki satu pinjaman aktif. Eksemplar hilang atau rusak berat tidak dapat dipinjam.
- Pengembalian memerlukan konfirmasi penerimaan buku. Transaksi dan ketersediaan berubah atomik; pengembalian berulang tidak menutup pinjaman baru.
- `loan_records` menghitung penanda terlambat saat dibaca berdasarkan `due_date` dan waktu database, tanpa cron. Muat ulang halaman untuk memperbarui penanda.
- `/opac`: katalog publik read-only tanpa login, pencarian judul/penulis/ISBN, filter tersedia, jumlah eksemplar dan kode rak tersedia. Halaman publik tidak menampilkan kontak peminjam, riwayat, atau data petugas.

### Menerapkan migrasi Fase 2

Terapkan `supabase/migrations/202611250002_circulation_and_opac.sql` sebelum menjalankan versi aplikasi ini:

```bash
npx supabase@latest db push
```

Jika inventaris Fase 1 memiliki eksemplar yang ditandai `dipinjam` secara manual, migrasi berhenti agar riwayat peminjam tidak dibuat-buat. Rekonsiliasi dan catat data peminjam terlebih dahulu; gunakan aplikasi lama untuk mengubah status, lalu buat transaksi sirkulasi setelah migrasi. Status `dipinjam` selanjutnya hanya dikelola melalui transaksi, bukan dropdown inventaris atau update langsung.

### Pengujian Fase 2

`npm run test` menjalankan pengujian unit, UI, serta seluruh migrasi pada PostgreSQL WASM (PGlite), termasuk RLS/izin anonim, batas peminjam, duplikasi checkout, pengembalian berulang, keterlambatan, matriks tiga peran, pencegahan eskalasi akses, dan revokasi akun. Tidak membutuhkan Docker atau database produksi. Playwright menguji peran admin/staff/member/anonim, redirect, dan API pada desktop/mobile menggunakan mode demo dan direktori `.next-e2e` terpisah agar server development utama tidak perlu dihentikan.

Sebelum produksi, uji peminjaman serentak dari dua sesi pada Supabase staging dan pindai label dengan kamera/scanner fisik. Database staging harus diverifikasi dengan role `anon`, anggota, petugas aktif/nonaktif, dan admin; uji juga perubahan peran dan penonaktifan dari sesi admin kedua.
