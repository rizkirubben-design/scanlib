# Uji perangkat di meja perpustakaan

Gunakan dua tahap: **baca kode contoh** tanpa mengubah inventaris, lalu **cetak dan pindai eksemplar sungguhan** di database uji (staging). Jangan gunakan akun atau data produksi untuk percobaan. Unduhan PDF belum membuktikan bahwa label sudah tercetak.

## 1. Cetak bahan uji dan periksa alat

| Berkas | Isi |
| --- | --- |
| [Lembar A4](lembar-a4.pdf) | Halaman 1: dua QR dan satu ISBN EAN-13. Halaman 2: dua Code 128. Ada garis ukur 50 mm. |
| [Label thermal 50 × 30 mm](label-thermal-50x30.pdf) | Satu label per halaman. Halaman 1–2: QR, halaman 3–4: Code 128, dengan urutan kode yang sama. |

- Pilih printer dan ukuran media yang sesuai; cetak pada **Ukuran asli / 100%**, bukan *Fit*. Periksa dengan penggaris: garis A4 harus 50 mm, dan setiap halaman thermal harus keluar di satu label 50 × 30 mm. Tidak boleh ada batang, kotak QR, atau tulisan yang terpotong.
- Untuk **scanner USB**, buka editor teks kosong dan atur scanner ke mode keyboard (HID). Pindai ISBN: hasilnya harus `9780306406157`. Pindai label kiri dan kanan: hasilnya harus `UJI-00-0001` dan `UJI-00-0002`, bukan ISBN. Scanner 1D dapat menguji EAN-13 dan Code 128; QR memerlukan scanner 2D atau kamera.
- Untuk **kamera**, buka `/scan` sebagai admin di `localhost` atau HTTPS. Pilih **Kamera → Mulai kamera**. Tolak izin, periksa pesan penolakan, lalu izinkan kamera di pengaturan situs dan coba lagi. Arahkan ke **satu** kode setiap kali. Ulangi pada Android Chrome dan iPhone Safari yang dipakai petugas.
- Di mode demo dengan katalog kosong, pemindaian label contoh memang menghasilkan **“Kode eksemplar belum terdaftar.”** Ini berbeda dari “Kode bukan ISBN-10, ISBN-13, atau kode eksemplar yang dikenali.” Jangan tempel label contoh pada buku. Untuk menguji hasil *ditemukan*, gunakan kode yang dibuat di tahap 2.
- Di `/scan` mode **USB**, fokuskan kolom kode, pindai ISBN, lalu pilih **Pindai ulang**. Ulangi dengan akhiran Enter dinyalakan dan dimatikan pada scanner. Masing-masing harus menghasilkan satu pencarian, tanpa klik **Cari**. Jika metadata tidak ditemukan, ISBN tetap terisi. Jangan simpan dulu.

## Opsional: periksa kamera desktop dari Playwright

Pada komputer Windows dengan Chrome, kamera tersambung, dan `npm install` selesai, tutup aplikasi lain yang memakai kamera dan arahkan kamera ke bidang polos. Jalankan dari PowerShell:

```powershell
$env:SCANLIB_TEST_CAMERA = '1'
try { npm run test:e2e -- tests/e2e/physical-camera.spec.ts --project=chromium }
finally { Remove-Item Env:SCANLIB_TEST_CAMERA }
```

Tes ini memeriksa penolakan izin, percobaan ulang setelah izin diberikan, aliran video nyata, dan pelepasan kamera di `/scan` pada localhost. Tidak mengambil tangkapan layar, audio, atau rekaman video. Tanpa variabel tersebut, tes perangkat fisik dilewati. Tes ini bukan pengganti pemindaian kertas.

## 2. Cocokkan dua eksemplar di staging

1. Masuk sebagai **admin** pada aplikasi dengan database staging, bukan mode demo. Catat angka awal pada **Ringkasan**. Selama uji, hindari transaksi dari akun lain agar selisihnya dapat diperiksa.
2. Pilih **Input manual**, biarkan ISBN kosong, isi judul uji yang unik, pilih kategori dan rak, lalu set **Jumlah kopi = 2**. Simpan. Catat kedua kode yang dibuat; keduanya harus berbeda. Ringkasan harus bertambah **1 judul, 2 eksemplar, 2 tersedia, dan 2 label belum dicetak**. Jumlah dipinjam tidak berubah.
3. Buka **Antrean label → Batalkan semua** bila semua terpilih, lalu pilih **hanya dua kode tadi**, format **QR Code**, dan media yang akan dipakai. Unduh PDF dan cetak pada 100%. Mengunduh saja tidak boleh mengurangi jumlah label belum dicetak.
4. Tempel label A dan B pada dua buku uji. Pindai A dan B satu per satu di `/scan`. Cocokkan **kode yang tampil** dengan kode pada masing-masing label; judul dan rak harus sama, kode harus berbeda. Baru pilih **Tandai sudah dicetak** untuk dua label tersebut. Jumlah label belum dicetak harus kembali ke angka awal.
5. Jika ingin memeriksa sirkulasi, pinjam **A** dengan identitas peminjam uji. Pastikan **A** berstatus dipinjam dan **B** tetap tersedia. Kembalikan **A**. Untuk buku ber-ISBN, simpan satu judul uji ber-ISBN lalu pindai ISBN yang sama lagi: pilihan yang benar adalah menambah eksemplar pada judul yang sama, bukan membuat judul baru.
6. Di detail katalog, pilih **Edit data judul** dan perbaiki judul uji. Kode A dan B harus tetap sama. Setelah A dikembalikan, tombol **Hapus eksemplar** untuk A harus nonaktif dengan alasan riwayat peminjaman. Konfirmasi penghapusan hanya untuk B yang belum pernah dipinjam: B hilang, tetapi judul, A, dan riwayat A tetap ada. Untuk menguji **Hapus judul**, gunakan judul uji terpisah yang semua eksemplarnya belum pernah dipinjam; hapus eksemplarnya satu per satu, lalu konfirmasi penghapusan judul. Jangan menghapus data penerimaan sungguhan untuk percobaan ini.

Catat model perangkat, browser, jenis kertas, kode yang diharapkan/dibaca, dan hasil **lulus / gagal / belum diuji** per langkah. Jika gagal, bedakan masalah baca alat (editor teks atau kamera), masalah ukuran cetak (garis ukur), dan masalah pencarian (kode terbaca benar tetapi tidak terdaftar).
