# Supabase PJD - panduan development

Dashboard membaca Supabase dan tidak menggunakan data contoh dari file frontend. Web memakai Supabase Auth dan kebijakan akses database; operasi PJD masih hanya baca. Bot WhatsApp dan penyimpanan Google Drive belum tersinkronisasi ke Supabase.

## 1. Konfigurasi

Migration `supabase/migrations/202611190001_pjd.sql` dijalankan satu kali pada project kosong. Jika sudah sukses, **jangan jalankan lagi**. Isi `.env.local` dengan Project URL dan publishable key sesuai `.env.example`; jangan masukkan secret/service-role key. Restart server Next.js setiap kali env berubah.

## 2. Isi sampel development

Di SQL Editor **project development**, jalankan `supabase/seed-dev.sql`. Script memakai ID berawalan DEMO dan UUID khusus, tidak membuat akun/password, serta tidak mengubah baris yang sudah memiliki ID seed. Nomor WA pada seed adalah angka fiktif, bukan nomor untuk dihubungi. Jika ada konflik unik dengan data yang sudah ada, transaksi dibatalkan; jangan hapus atau timpa data tersebut untuk memaksa seed. Jangan jalankan seed pada database produksi. Data dibuat pada November 2026; daftar perjalanan menampilkan semua periode, tetapi rekap dan grafik bulan berjalan memerlukan pemilihan November 2026.

## 3. Pendaftaran, persetujuan, dan role admin

Pendaftaran publik meminta lima data wajib: email, nama lengkap, nomor WhatsApp, kata sandi, dan konfirmasi kata sandi. Jabatan dan departemen belum diisi saat mendaftar; Super Admin dapat mengatur atau mengubahnya dari detail karyawan. Nama, email, dan nomor WhatsApp menjadi identitas tetap. Sebelum signup, UI memberi peringatan spesifik apakah email, nomor WhatsApp, atau keduanya sudah terdaftar. Database juga memeriksa ulang saat signup untuk mencegah duplikasi, termasuk ketika ada dua pendaftaran bersamaan. Permintaan lama yang masih tersimpan tetap memesan email dan nomor tersebut. Pendaftar dapat memakai data lain atau menghubungi admin. Trigger database membuat permintaan `pending` dari metadata Auth yang ditandai oleh form. Role tidak pernah diterima dari input pengguna. Setelah Super Admin menyetujui, server membuat employee dengan role operasional `staff`, profile Auth aktif, dan `admin_accounts.role = staff`. Persetujuan juga menandai email Auth sebagai terverifikasi supaya akun bisa digunakan. Saat ditolak, database menandai permintaan ditolak lalu Edge Function menghapus Auth user; permintaan tetap tersimpan sebagai riwayat. Jika penghapusan Auth gagal, baris permintaan menyediakan tombol **Ulangi hapus Auth**.

Sebelum alur ini aktif, jalankan langkah berikut satu kali pada project Supabase yang benar:

1. Pastikan migration `202611190001_pjd.sql`, `202611190002_employee_management.sql`, dan `202611200001_admin_registration.sql` sudah dijalankan. Di SQL Editor, jalankan berurutan `supabase/migrations/202611200002_registration_profile_edit.sql`, `supabase/migrations/202611200003_unique_registration_and_employee_admin.sql`, lalu `supabase/migrations/202611200004_registration_duplicate_check.sql`.
2. Buka Authentication > Users dan salin UUID Auth akun Anda yang sudah terhubung ke profile serta employee aktif. Ganti `REPLACE_WITH_EXISTING_AUTH_USER_UUID` di `supabase/bootstrap-super-admin.sql` dengan UUID itu, lalu jalankan SQL tersebut satu kali. Script menolak UUID yang belum ada atau belum memiliki profile employee aktif; tidak ada promosi otomatis berdasarkan email maupun urutan pendaftaran.
3. Deploy `supabase/functions/admin-registration/index.ts` sebagai Edge Function bernama `admin-registration`. Dengan Supabase CLI, dari root frontend jalankan `supabase functions deploy admin-registration` setelah menghubungkan CLI ke project yang benar. Bisa juga deploy lewat Supabase Dashboard > Edge Functions. Fungsi memakai `SUPABASE_SERVICE_ROLE_KEY` dari secret bawaan runtime Supabase; jangan menyalinnya ke `.env.local`, browser, atau file repo.
4. Setelah migration, bootstrap, dan function terpasang, pendaftar dapat menggunakan **Daftar**. Pendaftar baru perlu menunggu keputusan pada tab **Manajemen admin** di sidebar Super Admin.

Role akun `super_admin/staff` memakai enum tersendiri dari role operasional employee (`staff/finance/direktur/atasan`). Persetujuan otomatis memberikan role akun `staff` dan role employee operasional `staff`. Super Admin tidak bisa mengubah atau menonaktifkan role Super Admin lain; akun staff dapat diaktifkan/dinonaktifkan, yang mencabut akses web tanpa menghapus riwayat. Tanggal login terakhir ditulis oleh trigger Auth ke database, tanpa membuka kredensial admin Auth ke browser.

Untuk akun Finance demo development, `supabase/link-dev-finance.sql` tetap menghubungkan UUID akun ke karyawan Finance Demo. Jangan gunakan script itu untuk bootstrap Super Admin produksi kecuali akun tersebut memang terverifikasi dan employee-nya aktif.

## 4. Bukti

Seeder menyimpan referensi untuk tiga ilustrasi **lokal** lama, hanya untuk ID DEMO dan ditandai sebagai ilustrasi. SQL tidak mengunggah file ke Supabase Storage. Bukti nyata harus diunggah ke bucket private `pjd-evidence` menggunakan Storage API oleh integrasi server tepercaya, lalu ditautkan lewat baris `trip_evidence` dengan `storage_path` yang sama. Web membaca gambar dengan signed URL satu jam. Proses upload, pengelolaan file, PDF, dan sinkronisasi bot belum diimplementasikan.

## Batas saat ini

- Aksi verifikasi laporan, kasbon, dan pelunasan perjalanan dinas belum terhubung. Pendaftaran, persetujuan akses dan pengelolaan role sudah disediakan lewat Supabase Auth, SQL/RLS, dan Edge Function.
- UI membaca daftar dan pos anggaran dari Supabase; realisasi, saldo dan status lunas belum dihitung/ditampilkan sebagai data nyata. Total anggaran dihitung dari item yang terbaca.
- Data dari bot tidak otomatis masuk ke Supabase; kerja integrasi dan rekonsiliasi sumber kebenaran masih perlu disepakati dengan pengembang bot.
- Pembacaan dibatasi 1.000 baris per jenis; aplikasi menolak hasil yang mencapai batas untuk mencegah laporan parsial. Pagination perlu ditambahkan sebelum skala tersebut.
- Jangan bagikan `.env.local`, password, secret key, token bot, atau sesi pengguna. Publishable key boleh dipakai di browser bersama RLS; tidak boleh diganti dengan service-role/secret key.

## 5. Pengelolaan karyawan

Setelah migration awal, jalankan `supabase/migrations/202611190002_employee_management.sql` satu kali di SQL Editor. Jangan ulangi migration pertama. Sampai migration baru dijalankan, aplikasi tidak dapat membaca kolom status karyawan yang baru.

Finance aktif dapat menambahkan karyawan (peran awal staff). Hanya Super Admin aktif yang dapat menonaktifkan karyawan melalui tindakan **Hapus dari daftar**; ini menonaktifkan akses web dan mempertahankan riwayat perjalanan, bukan menghapus permanen. Nomor WhatsApp tetap dianggap sudah terdaftar setelah penonaktifan. Pencatatan dilakukan di tabel `employee_events`. Akses bot WhatsApp **tidak** berubah otomatis karena integrasi bot belum dibuat.
