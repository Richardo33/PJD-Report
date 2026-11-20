# Indotek Finance — Frontend

Frontend Next.js App Router + TypeScript strict + Tailwind CSS v4 untuk dashboard Finance Reimburse & Perjalanan Dinas Indotek. Aplikasi memakai Supabase Auth/database dan dapat menarik mirror read-only dari API bot melalui Supabase Edge Function. Lihat `SUPABASE-SETUP.md` untuk migration, secrets, dan deployment.

## Menjalankan

```sh
cd frontend
npm ci
npm run dev
```

Buka http://localhost:3000. `/` dan `/dashboard` membuka workspace setelah login; `/login` membuka halaman masuk/daftar. Gunakan akun development yang sudah terdaftar di Supabase.

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
# Alternatif jika Chrome sudah tersedia:
PLAYWRIGHT_CHROME_CHANNEL=chrome npm run test:e2e
npm run format:check
```

Build static berada di `out/`; dapat disajikan oleh static hosting. `npm start` bukan server untuk output export; gunakan static server untuk `out/` atau `npm run dev` untuk development.

## Struktur

- `src/app`: halaman dan metadata Server Components, error/loading boundaries.
- `src/features/dashboard`: workspace dan section UI, tabel, dialog detail, login/registrasi.
- `src/components/ui.tsx`: Button, Badge, EmptyState, dialog Radix aksesibel.
- `src/constants`: identitas perusahaan dan konfigurasi navigasi.
- `src/types`: kontrak data frontend.
- `src/lib/finance.ts`: formatting, filter, aturan simulasi, ekspor XLSX secara lazy.
- `tests`: unit, component, E2E desktop/mobile.
- `public/fonts`: font Plus Jakarta Sans dari Google Fonts beserta OFL.

## Interaksi

- Navigasi section via hash, sidebar drawer mobile, skip link, modal dengan pengelolaan fokus Radix.
- KPI/grafik dihitung dari gabungan baris seeder Supabase dan mirror API bot yang sudah disinkronkan.
- Detail PJD F-16/F-17 dan reimburse ditampilkan read-only dari Supabase; tindakan approve/reject menunggu API tulis terpisah.
- Rekap XLSX dibuat dari data yang tersedia di Supabase sesuai periode.
- Sinkronisasi manual API bot di tab PJD/Reimburse, pencarian audit, notifikasi dan panduan, logout.
- API key bot disimpan sebagai Supabase Edge Function secret dan tidak dikirim ke browser.

## Batas integrasi

API bot v1 hanya menyediakan baca. Persetujuan dan tindakan Finance belum tersedia dari web. API key bot hanya digunakan pada Edge Function; API bot dan bot SQLite tetap sumber kebenaran sedangkan `bot_api_records` adalah mirror Supabase untuk UI.

Standar Next.js terbaru dari pengguna diterapkan pada frontend. Bot Flask/SQLite existing tetap menjadi rencana backend sesuai PRD. Tidak membuat Node backend, Prisma, atau PostgreSQL. Dashboard operasional diberi `noindex` dan robots disallow; sitemap publik, canonical produksi, dan structured data bisnis tidak dibuat untuk halaman berisi data Finance.

URL `#overview`, `#reimburse`, `#pjd`, `#reports`, `#users`, `#audit` merupakan navigasi workspace. Nilai Core Web Vitals p75 membutuhkan pengukuran pengguna nyata; belum diklaim terpenuhi oleh build lokal.

## Hasil verifikasi

Pada lingkungan pengembangan ini: lint dan TypeScript lulus; 7 unit/component test lulus; 8 skenario E2E desktop/mobile lulus menggunakan Google Chrome lokal. Cakupan E2E meliputi alasan penolakan, keputusan demo, pencarian/empty state, unduh XLSX, pelunasan yang terpisah dari persetujuan, Escape/pemulihan fokus dialog, dan tidak ada overflow horizontal halaman. Screenshot overview dibuat pada direktori `test-results/` yang diabaikan Git.

Build produksi static berhasil. Pengujian browser bukan pengganti audit WCAG menyeluruh atau pengukuran Core Web Vitals di produksi.
