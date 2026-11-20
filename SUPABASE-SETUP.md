# Supabase PJD - panduan development

Dashboard membaca Supabase dan tidak menggunakan data contoh dari file frontend. Seeder tetap tersimpan pada tabel bisnis yang ada; data API bot disimpan terpisah pada `bot_api_records` lalu digabung di UI berdasarkan ID bot. Web memakai Supabase Auth dan kebijakan akses database; operasi PJD masih hanya baca.

## 1. Konfigurasi

Migration `supabase/migrations/202611190001_pjd.sql` dijalankan satu kali pada project kosong. Jika sudah sukses, **jangan jalankan lagi**. Isi `.env.local` dengan Project URL dan publishable key sesuai `.env.example`; jangan masukkan secret/service-role key. Restart server Next.js setiap kali env berubah.

## 2. Isi sampel development

Di SQL Editor **project development**, jalankan `supabase/seed-dev.sql`. Script memakai ID berawalan DEMO dan UUID khusus, tidak membuat akun/password, serta tidak mengubah baris yang sudah memiliki ID seed. Nomor WA pada seed adalah angka fiktif, bukan nomor untuk dihubungi. Jika ada konflik unik dengan data yang sudah ada, transaksi dibatalkan; jangan hapus atau timpa data tersebut untuk memaksa seed. Jangan jalankan seed pada database produksi. Data dibuat pada November 2026; daftar perjalanan menampilkan semua periode, tetapi rekap dan grafik bulan berjalan memerlukan pemilihan November 2026.

## 3. Pendaftaran, persetujuan, dan role admin

Pendaftaran publik meminta lima data wajib: email, nama lengkap, nomor WhatsApp, kata sandi, dan konfirmasi kata sandi. Jabatan dan departemen belum diisi saat mendaftar; Super Admin dapat mengatur atau mengubahnya dari detail karyawan. Nama, email, dan nomor WhatsApp menjadi identitas tetap. Sebelum signup, UI memberi peringatan spesifik apakah email, nomor WhatsApp, atau keduanya sudah terdaftar. Database juga memeriksa ulang saat signup untuk mencegah duplikasi, termasuk ketika ada dua pendaftaran bersamaan. Permintaan lama yang masih tersimpan tetap memesan email dan nomor tersebut. Pendaftar dapat memakai data lain atau menghubungi admin. Trigger database membuat permintaan `pending` dari metadata Auth yang ditandai oleh form. Role tidak pernah diterima dari input pengguna. Setelah Super Admin menyetujui, server membuat identitas employee operasional `finance`, profile Auth aktif, dan `admin_accounts.role = finance`. Akun Finance dan Super Admin dapat membaca seluruh pengajuan; hanya Super Admin yang mengelola akun Finance dan master karyawan. Persetujuan juga menandai email Auth sebagai terverifikasi supaya akun bisa digunakan. Saat ditolak, database menandai permintaan ditolak lalu Edge Function menghapus Auth user; permintaan tetap tersimpan sebagai riwayat. Jika penghapusan Auth gagal, baris permintaan menyediakan tombol **Ulangi hapus Auth**.

Sebelum alur ini aktif, jalankan langkah berikut satu kali pada project Supabase yang benar:

1. Pastikan migration `202611190001_pjd.sql`, `202611190002_employee_management.sql`, dan `202611200001_admin_registration.sql` sudah dijalankan. Di SQL Editor, jalankan berurutan `supabase/migrations/202611200002_registration_profile_edit.sql`, `supabase/migrations/202611200003_unique_registration_and_employee_admin.sql`, `supabase/migrations/202611200004_registration_duplicate_check.sql`, `supabase/migrations/202611200005_finance_account_access.sql`, lalu `supabase/migrations/202611200006_bot_api_mirror.sql`.
2. Buka Authentication > Users dan salin UUID Auth akun Anda yang sudah terhubung ke profile serta employee aktif. Ganti `REPLACE_WITH_EXISTING_AUTH_USER_UUID` di `supabase/bootstrap-super-admin.sql` dengan UUID itu, lalu jalankan SQL tersebut satu kali. Script menolak UUID yang belum ada atau belum memiliki profile employee aktif; tidak ada promosi otomatis berdasarkan email maupun urutan pendaftaran.
3. Deploy `supabase/functions/admin-registration/index.ts` sebagai Edge Function bernama `admin-registration`. Dengan Supabase CLI, dari root frontend jalankan `supabase functions deploy admin-registration` setelah menghubungkan CLI ke project yang benar. Bisa juga deploy lewat Supabase Dashboard > Edge Functions. Fungsi memakai `SUPABASE_SERVICE_ROLE_KEY` dari secret bawaan runtime Supabase; jangan menyalinnya ke `.env.local`, browser, atau file repo.
4. Setelah migration, bootstrap, dan function pendaftaran terpasang, pendaftar dapat menggunakan **Daftar**. Pendaftar baru perlu menunggu keputusan pada tab **Manajemen admin** di sidebar Super Admin.
5. Deploy `supabase/functions/bot-data-sync/index.ts` sebagai Edge Function bernama `bot-data-sync`. Atur secret `BOT_API_BASE_URL` (origin HTTPS bot, tanpa `/api/v1`) dan `BOT_API_KEY` melalui Supabase Function Secrets; gunakan `supabase/functions/.env.example` sebagai nama variabel saja. Jangan taruh API key di `.env.local` atau browser. Setelah URL dan key diberikan tim bot, buka tab Perjalanan dinas atau Reimburse dan klik **Sinkronkan bot**. Setiap klik memproses satu batch per jenis data; bila masih ada halaman berikutnya, klik lagi sampai selesai. API key hanya dipakai oleh Edge Function.

Role akun aplikasi `finance/super_admin` memakai enum tersendiri dari role operasional employee (`staff/finance/direktur/atasan`). Persetujuan memberi role akun dan identitas employee operasional `finance`. Akun lama ber-role `staff` otomatis dimigrasikan menjadi `finance`. Kedua role aplikasi dapat membaca semua pengajuan. Hanya Finance boleh memproses atau memutuskan PJD/reimburse; Super Admin tidak boleh menyetujui, menolak, atau mencatat tindakan Finance. Sebaliknya, hanya Super Admin dapat menyetujui pendaftaran, mengatur akun Finance, dan mengelola master karyawan. Setiap RPC/API tindakan bisnis wajib memeriksa `admin_accounts.role = 'finance'` di backend; role employee atau pembatasan tombol di UI tidak cukup sebagai otorisasi. Data user bot dapat dicerminkan dengan fungsi sinkronisasi manual; penambahan, perubahan, atau penonaktifan user bot belum dapat ditulis kembali karena API v1 read-only. Tanggal login terakhir ditulis oleh trigger Auth ke database, tanpa membuka kredensial admin Auth ke browser.

Untuk akun Finance demo development, `supabase/link-dev-finance.sql` tetap menghubungkan UUID akun ke karyawan Finance Demo. Jangan gunakan script itu untuk bootstrap Super Admin produksi kecuali akun tersebut memang terverifikasi dan employee-nya aktif.

## 4. Bukti

Seeder menyimpan referensi untuk tiga ilustrasi **lokal** lama, hanya untuk ID DEMO dan ditandai sebagai ilustrasi. SQL tidak mengunggah file ke Supabase Storage. Bukti yang berasal dari seed Supabase dibaca dari bucket private `pjd-evidence` menggunakan signed URL satu jam. Bukti dari API bot saat ini tetap berupa tautan Drive dari payload; file belum disalin ke bucket Supabase karena API v1 tidak menyediakan endpoint unduh file langsung.

## Batas saat ini

- Aksi verifikasi laporan, kasbon, pelunasan, serta persetujuan/penolakan reimburse belum terhubung. Saat menambahkan endpoint aksi, izinkan hanya role akun `finance`; `super_admin` harus ditolak oleh backend meski dapat membaca semua data. Pendaftaran, persetujuan akses dan pengelolaan role sudah disediakan lewat Supabase Auth, SQL/RLS, dan Edge Function.
- Sinkronisasi bot memerlukan URL publik HTTPS dan API key dari tim bot; kredensial itu belum tersedia di project ini. Sinkronisasi berjalan saat tombol ditekan, bukan terjadwal otomatis. Data mirror menyimpan payload API mentah, sedangkan bukti dari API masih berupa tautan Google Drive dan belum disalin ke bucket Storage Supabase.
- Data PJD F-16/F-17, reimburse, user, audit, dan ringkasan bot disimpan sebagai payload mirror dan ditampilkan setelah sinkronisasi manual. Data seeder tetap dibaca dari tabel bisnis Supabase dan digabung berdasarkan ID pengajuan.
- Sinkronisasi belum dijadwalkan otomatis. Satu klik memproses satu batch per endpoint; klik ulang selama fungsi memberi tahu bahwa halaman lanjutan masih tersedia.
- Kasbon, realisasi, dan settlement yang berasal dari payload API ditampilkan pada detail PJD. Tabel seed `trip_ledger` dan `trip_realizations` belum dipetakan ke UI.
- Pembacaan dibatasi 1.000 baris per jenis; aplikasi menolak hasil yang mencapai batas untuk mencegah laporan parsial. Pagination perlu ditambahkan sebelum skala tersebut.
- Jangan bagikan `.env.local`, password, secret key, token bot, atau sesi pengguna. Publishable key boleh dipakai di browser bersama RLS; tidak boleh diganti dengan service-role/secret key.

## 5. Pengelolaan karyawan

Setelah migration awal, jalankan `supabase/migrations/202611190002_employee_management.sql` satu kali di SQL Editor. Jangan ulangi migration pertama. Sampai migration baru dijalankan, aplikasi tidak dapat membaca kolom status karyawan yang baru.

Super Admin aktif dapat menambah, mengubah jabatan/departemen, dan menonaktifkan karyawan lokal Supabase. Penonaktifan mempertahankan riwayat perjalanan dan bukan penghapusan permanen. Nomor WhatsApp tetap dianggap sudah terdaftar setelah penonaktifan. Pencatatan dilakukan di tabel `employee_events`. User yang datang dari API bot ditampilkan sebagai data bot read-only; perubahan ke database bot belum didukung API v1.
