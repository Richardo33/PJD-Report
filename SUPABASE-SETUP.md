# Supabase PJD - panduan development

Dashboard membaca Supabase dan tidak menggunakan data contoh dari file frontend. Web memakai Supabase Auth dan kebijakan akses database; operasi PJD masih hanya baca. Bot WhatsApp dan penyimpanan Google Drive belum tersinkronisasi ke Supabase.

## 1. Konfigurasi

Migration `supabase/migrations/202611190001_pjd.sql` dijalankan satu kali pada project kosong. Jika sudah sukses, **jangan jalankan lagi**. Isi `.env.local` dengan Project URL dan publishable key sesuai `.env.example`; jangan masukkan secret/service-role key. Restart server Next.js setiap kali env berubah.

## 2. Isi sampel development

Di SQL Editor **project development**, jalankan `supabase/seed-dev.sql`. Script memakai ID berawalan DEMO dan UUID khusus, tidak membuat akun/password, serta tidak mengubah baris yang sudah memiliki ID seed. Nomor WA pada seed adalah angka fiktif, bukan nomor untuk dihubungi. Jika ada konflik unik dengan data yang sudah ada, transaksi dibatalkan; jangan hapus atau timpa data tersebut untuk memaksa seed. Jangan jalankan seed pada database produksi. Data dibuat pada November 2026; daftar perjalanan menampilkan semua periode, tetapi rekap dan grafik bulan berjalan memerlukan pemilihan November 2026.

## 3. Buat akun dan hubungkan ke karyawan

1. Pada Supabase Dashboard > Authentication > Users, buat akun development dengan email dan password yang disediakan secara aman oleh administrator. Tidak ada registrasi publik pada web.
2. Salin **UUID user Auth** yang baru dibuat. Jangan kirim password atau token ke chat.
3. Buka `supabase/link-dev-finance.sql`, ganti UUID serba nol dengan UUID user tersebut, kemudian jalankan script di SQL Editor. Script menghubungkan akun itu dengan karyawan **Finance Demo** yang dibuat seeder. Pastikan benar karena akun tersebut akan bisa melihat seluruh data PJD sesuai RLS. Script tidak menimpa profil yang sudah ada; kesalahan unique/FK perlu diperiksa oleh administrator.
4. Buka web lalu masuk memakai akun tersebut. Akun yang tidak mempunyai profil aktif tidak dapat membaca data. Role ditentukan di master `employees` oleh administrator, tidak oleh metadata yang dapat diubah pengguna.

## 4. Bukti

Seeder menyimpan referensi untuk tiga ilustrasi **lokal** lama, hanya untuk ID DEMO dan ditandai sebagai ilustrasi. SQL tidak mengunggah file ke Supabase Storage. Bukti nyata harus diunggah ke bucket private `pjd-evidence` menggunakan Storage API oleh integrasi server tepercaya, lalu ditautkan lewat baris `trip_evidence` dengan `storage_path` yang sama. Web membaca gambar dengan signed URL satu jam. Proses upload, pengelolaan file, PDF, dan sinkronisasi bot belum diimplementasikan.

## Batas saat ini

- Aksi verifikasi, penolakan, kasbon, dan pelunasan belum terhubung. Tidak ada pendaftaran publik.
- UI membaca daftar dan pos anggaran dari Supabase; realisasi, saldo dan status lunas belum dihitung/ditampilkan sebagai data nyata. Total anggaran dihitung dari item yang terbaca.
- Data dari bot tidak otomatis masuk ke Supabase; kerja integrasi dan rekonsiliasi sumber kebenaran masih perlu disepakati dengan pengembang bot.
- Pembacaan dibatasi 1.000 baris per jenis; aplikasi menolak hasil yang mencapai batas untuk mencegah laporan parsial. Pagination perlu ditambahkan sebelum skala tersebut.
- Jangan bagikan `.env.local`, password, secret key, token bot, atau sesi pengguna. Publishable key boleh dipakai di browser bersama RLS; tidak boleh diganti dengan service-role/secret key.

## 5. Pengelolaan karyawan

Setelah migration awal, jalankan `supabase/migrations/202611190002_employee_management.sql` satu kali di SQL Editor. Jangan ulangi migration pertama. Sampai migration baru dijalankan, aplikasi tidak dapat membaca kolom status karyawan yang baru.

Finance yang aktif dapat menambahkan karyawan (peran awal staff) dan menonaktifkan pengguna lain. Nomor WhatsApp unik, termasuk nomor yang pernah dinonaktifkan. Penonaktifan tidak menghapus riwayat perjalanan; akun web terkait kehilangan akses data, dan Finance tidak dapat menonaktifkan dirinya sendiri. Pencatatan dilakukan di tabel `employee_events`. Akses bot WhatsApp **tidak** berubah otomatis karena integrasi bot belum dibuat.
