# AGENT.md — Dashboard Web Bot Reimburse Indotek

Dokumen ini adalah brief kerja untuk **menambahkan dashboard web di
samping bot WhatsApp yang sudah ada** (keputusan user, 18 Nov 2026).
Bot WhatsApp tetap menjadi pintu masuk pengajuan; dashboard adalah
layar kerja tambahan untuk melihat, menyetujui, dan merekap data yang
sama. Baca dokumen ini sebelum menyentuh kode.

Bahasa kerja project: **Bahasa Indonesia**.

---

## 1. Sistem yang sudah ada (jangan dibangun ulang)

Bot WhatsApp reimbursement + perjalanan dinas untuk **PT Indotek Buana
Karya**, sudah selesai dan teruji lokal (pytest **102/102**):

- **Reimburse**: staf kirim foto struk → OCR Tesseract → konfirmasi /
  koreksi / BATAL → Finance `SETUJU`/`TOLAK` (wajib ID; TOLAK wajib
  alasan) → bill PDF → arsip Drive + sinkron Sheets.
- **PJD F-16**: pengajuan anggaran sebelum berangkat; rantai atasan
  "Mengetahui" (`KETAHUI`) → Direktur (`SETUJUIPJD`); PDF format resmi
  HR-IBK-F-16 dibuat **sebelum** status berubah.
- **PJD F-17 + kasbon**: Finance mencatat `KASBON` (pencairan bertahap)
  dan `PELUNASAN`; realisasi bisa dari struk terkait maupun bukti
  non-struk / nominal asumsi (wajib jenis bukti + catatan); rantai
  `VERIFIKASILAPORAN` (Finance) → `KETAHUILAPORAN` (atasan) →
  `SETUJUILAPORAN` (Direktur); selisih Kurang/Lebih dihitung sistem;
  status `LUNAS` terpisah dari persetujuan.
- **Keamanan webhook**: verifikasi HMAC `X-Hub-Signature-256`, dedup
  `wamid`, antrean pemrosesan foto di SQLite, `audit_log` pada setiap
  perubahan status.
- **Google**: Sheets = cermin pelaporan (upsert per ID, worksheet per
  bulan pengajuan) via service account; Drive = arsip foto & PDF via
  **OAuth pemilik folder** (service account tidak punya kuota Drive —
  lihat `DRIVE-OAUTH.md`).

Dokumentasi per tahap ada di root project: `PHASE2.md` … `PHASE6.md`,
`PJD-F16.md`, `PJD-F17.md`, `DRIVE-OAUTH.md`. Baca yang relevan sebelum
mengubah area terkait.

### Stack (terkunci — jangan diganti tanpa alasan teknis + persetujuan user)

Python 3.10+, Flask, SQLite (sumber kebenaran tunggal), WhatsApp Cloud
API, Tesseract, fpdf2, gspread, requests + google-auth, gunicorn
(1 worker × 4 thread — disengaja: worker OCR in-process + SQLite),
nginx, Oracle Cloud Always Free. Dashboard **memakai stack yang sama**.

### Peta file

| File | Isi |
|---|---|
| `app.py` | Webhook WhatsApp, routing perintah, orkestrasi alur |
| `config.py` | Konfigurasi dari environment + `.env` (`_load_dotenv`) |
| `store.py` | Satu-satunya lapisan akses SQLite (transaksi, WAL, ID atomik) |
| `wa.py` | Pengiriman pesan WhatsApp (Graph API) |
| `ocr_receipt.py` | OCR + parser struk |
| `pdf_bill.py` / `pdf_pjd.py` | Pembuatan PDF bill, F-16, F-17 |
| `sheets_sync.py` / `drive_sync.py` | Sinkron Sheets / arsip Drive (fail-soft) |
| `recap.py` | Rekap bulanan Finance (teks + xlsx) |
| `tests/` + `conftest.py` | Suite pytest; `test_simulate.py` simulasi alur WA |
| `deploy/` | Paket deploy Oracle (systemd, nginx, backup) |
| `credentials/` | File kredensial (0600, gitignored) — **jangan pernah dicetak/di-commit** |

### Aturan bisnis yang tidak boleh dilanggar dashboard

1. **Total selalu dihitung sistem** dari pos/item — tidak pernah
   percaya total manual (form asli F-16 terbukti salah hitung Rp300rb).
2. **Nama, jabatan, dan peran hanya dari data master** (`users`:
   nomor WA, nama, jabatan, role staff/finance/direktur) — bukan teks
   bebas.
3. Keputusan persetujuan mengikuti aturan yang sama persis dengan
   WhatsApp: wajib ID, TOLAK wajib alasan, **PDF dibuat sebelum status
   berubah**, dan setiap keputusan menulis `audit_log` dengan identitas
   pengambil keputusan (`approved_by` / `decided_by`).
4. Perubahan status hanya lewat fungsi di `store.py` / jalur keputusan
   di `app.py` — dashboard **tidak menulis SQL sendiri** dan tidak
   menduplikasi logika bisnis.
5. Sheets dan Drive adalah cermin/arsip; **SQLite adalah sumber
   kebenaran** yang dibaca dashboard.

---

## 2. Tugas: dashboard web (baru)

### Tujuan

Memberi Finance, Direktur, dan atasan layar web untuk memantau dan
memutuskan pengajuan tanpa harus mengetik perintah WhatsApp, dengan
data dan aturan yang sama persis seperti bot.

### Bentuk integrasi

- Modul baru `dashboard.py` sebagai **Flask Blueprint** di aplikasi
  yang sama (proses gunicorn yang sama), prefix URL `/dashboard`.
- Template Jinja server-rendered di `templates/`, aset statis minimal
  di `static/` — tanpa framework frontend, tanpa build step.
- Membaca dan bertindak **hanya** lewat `store.py` dan fungsi keputusan
  yang sudah ada; bila sebuah aksi belum punya fungsi bersama, ekstrak
  dulu dari `app.py` menjadi fungsi yang dipakai WhatsApp dan web
  bersama — jangan membuat jalur kedua.

### Cakupan v1 (usulan — kerjakan per fitur, satu per satu)

1. **Login** (lihat keputusan terbuka §3).
2. **Beranda ringkasan**: jumlah pengajuan per status (Menunggu /
   Disetujui / Ditolak), PJD menunggu per tahap, total nominal bulan
   berjalan.
3. **Daftar reimburse**: filter status / bulan / pengguna; halaman
   detail menampilkan foto struk (tautan Drive bila ada), rincian item,
   total sistem, riwayat audit; aksi Finance **Setujui / Tolak** pada
   pengajuan Menunggu.
4. **Daftar PJD**: F-16 dan F-17 dengan tahap rantainya; detail pos
   anggaran vs realisasi, kasbon & pelunasan, selisih; aksi sesuai
   peran — `KETAHUI`/`SETUJUIPJD`/`TOLAKPJD` dan
   `VERIFIKASILAPORAN`/`KETAHUILAPORAN`/`SETUJUILAPORAN`/
   `TOLAKLAPORAN`; pencatatan `KASBON`/`PELUNASAN` oleh Finance.
5. **Rekap**: rekap bulanan (memakai `recap.py`) + unduh xlsx.
6. **Pengguna**: daftar pengguna terdaftar; Finance dapat mendaftarkan
   pengguna baru (padanan `DAFTARKAN`: nomor, nama, jabatan, role).
7. **Audit log**: penampil riwayat per pengajuan/PJD.

Pengajuan baru (reimburse maupun PJD) **tetap lewat WhatsApp** di v1;
dashboard tidak membuat pengajuan.

### Keamanan dashboard (wajib)

- Tidak ada halaman data tanpa login. Pendaftaran akun Auth dari halaman publik
  diperbolehkan, tetapi sesi pendaftar langsung ditutup dan akun belum mendapat
  akses sampai administrator menghubungkan UUID Auth ke profil karyawan aktif.
  Pendaftaran tidak menentukan role atau employee ID dari input pengguna.
- Identitas pengguna web = baris `users` yang sama (peran dari data
  master). Aksi dibatasi peran: staf hanya melihat miliknya, Finance
  memutuskan reimburse + kasbon, Direktur/atasan memutuskan tahapnya.
- Session cookie `HttpOnly` + `SameSite=Lax` (Secure di balik HTTPS),
  token CSRF pada semua form aksi, dan setiap aksi web tercatat di
  `audit_log` dengan penanda kanal web.
- Dashboard hanya diekspos lewat HTTPS (nginx + sertifikat yang sama
  dengan webhook).

### Di luar cakupan

Mengganti alur WhatsApp; aplikasi mobile; multi-perusahaan; edit
pengajuan yang sudah diputuskan; menghapus data.

---

## 3. Keputusan terbuka (WAJIB persetujuan user sebelum dibangun)

1. **Metode login** — rekomendasi: kode sekali pakai (OTP) yang
   dikirim bot ke nomor WhatsApp terdaftar pengguna (identitas = nomor
   terdaftar; tanpa kata sandi baru). Alternatif: kata sandi per
   pengguna yang dibuat Finance.
2. **Siapa boleh masuk** — rekomendasi v1: Finance, Direktur, dan
   atasan saja; staf menyusul setelah v1 stabil.
3. **Aksi dari web** — rekomendasi: penuh seperti WhatsApp (termasuk
   persetujuan), karena aturan & auditnya sama. Alternatif aman:
   v1 hanya lihat (read-only), aksi tetap di WhatsApp.
4. **Alamat** — rekomendasi: path `/dashboard` di domain yang sama
   dengan webhook (satu sertifikat, satu layanan).

---

## 4. Cara kerja (protokol user — berlaku untuk semua fitur)

Untuk setiap fitur, secara berurutan:

1. Jelaskan pemahaman tentang fitur tersebut.
2. Sebutkan file yang akan diubah/dibuat.
3. Jelaskan pendekatan teknis dan dampaknya ke fitur lain.
4. Implementasikan, jalankan test yang relevan, laporkan hasilnya.
5. Dokumentasikan file yang berubah.

Aturan keras:

- **Jangan mengasumsikan hal yang belum didefinisikan — tanyakan
  dulu.** Keputusan terbuka §3 tidak boleh dijawab sendiri.
- **Jangan klaim fitur berjalan sebelum diuji.**
- **Setiap perbaikan/perilaku baru wajib punya test regresi** di suite
  pytest yang sama, dalam perubahan yang sama (test dinamai menurut
  perilaku yang dikunci; buktikan test gagal sebelum perubahan bila
  itu perbaikan bug). Test dashboard baru di `tests/test_dashboard_*.py`.
- Jangan mengganti teknologi utama tanpa alasan teknis dan
  persetujuan user. Tunggu persetujuan sebelum perubahan besar.
- Kredensial tidak pernah ditulis ke dokumen/chat/log: token Meta ada
  di `.env` (token permanen System User `botreimburse-admin`), kunci
  Google di `credentials/`. Nilai `.env` tidak dibagikan ke dashboard
  selain yang memang dibutuhkan proses yang sama.

## 5. Konteks operasional (fakta, per 18 Nov 2026)

- App Meta "Bot Reimburse Indotek" ID `1128181506234128`, portofolio
  Otomasipjd `1135747092165757`, WABA `29190000960611232`, Phone Number
  ID `1425468470649314`, nomor tes +1 (555) 163-8228. Penerima tes
  terverifikasi: user +6285111311548, Finance +6283163616086.
- Google Cloud project `bot-reimburse-indotek` (756663004171); akun
  pemilik aset: strataverainstitute@gmail.com. Spreadsheet & folder
  "pjd-tracking": ID di `.env` (`SHEET_ID`, `DRIVE_FOLDER_ID`).
- **Belum ada server publik**: webhook Meta belum terdaftar; target
  produksi Oracle Cloud Always Free (akun user belum dibuat; deploy
  oleh agent via SSH mengikuti `deploy/` + runbook `PHASE6.md`).
  Dashboard dirilis bersama deploy yang sama — tidak ada pekerjaan
  hosting terpisah untuk dashboard.
- `.env` project sudah lengkap & lolos `validate_config()` mode
  produksi; smoke test lokal (gunicorn, health, verifikasi webhook)
  lulus. Paket Windows di `~/workspace/your_files/` adalah jalur uji
  cepat dari laptop user.
- Tesseract **tidak tersedia di sandbox agent** — verifikasi OCR dan
  `test_simulate.py` bagian gambar hanya bisa di mesin tujuan (laptop
  via SETUP.bat / Oracle via setup-server.sh). Jangan menyatakan
  bagian itu rusak karenanya.
