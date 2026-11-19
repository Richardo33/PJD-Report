# API-WEB.md — Spesifikasi API Bot Reimburse untuk Integrasi Web

**Status: REIMBURSE SUDAH DIIMPLEMENTASIKAN & TERUJI (18 Nov 2026);
PJD menyusul.**
Dokumen ini dibuat 18 Nov 2026 atas permintaan tim web (IBK Alvin)
agar report dari Bot WhatsApp PT Indotek Buana Karya bisa diterima
dan ditampilkan di web.

Implementasi reimburse: modul `web_api.py` (Blueprint `/api/v1`,
read-only, auth `X-API-Key` dari env `WEB_API_KEY` — sudah dibuat &
terpasang di `.env` server, nilainya disampaikan lewat jalur aman
terpisah), data lewat `store.list_receipts_api()` +
`get_receipt()`/`list_audit()`/`month_summary_all()`/
`month_category_totals()`. Test: `tests/test_web_api_receipts.py`
15 test — gagal/error di kode lama, lulus setelah implementasi;
suite penuh **117/117 lulus** (sebelumnya 102). API aktif begitu bot
di-deploy ke server publik; base URL mengikuti §2.

Bahasa kerja project: **Bahasa Indonesia**.

---

## 1. Hal terpenting (baca dulu)

1. **Web TIDAK memerlukan API WhatsApp (Meta).** Token WhatsApp adalah
   kredensial rahasia server bot — tidak dibagikan ke pihak mana pun,
   termasuk tim web. Siapa pun yang memegang token itu bisa mengirim
   pesan atas nama nomor bot.
2. Yang web butuhkan adalah **API data milik bot sendiri** (dokumen
   ini): endpoint JSON read-only untuk menarik data reimburse, PJD
   F-16/F-17, kasbon, user, dan rekap.
3. **Sumber kebenaran tunggal adalah database SQLite bot.** Google
   Sheets hanyalah cermin pelaporan dan Google Drive hanyalah arsip
   file — API ini membaca data yang sama dengan yang dipakai bot dan
   dashboard internal (lewat `store.py`, tanpa SQL baru di sisi web).
4. **v1 bersifat READ-ONLY.** Web hanya membaca. Pengajuan baru tetap
   lewat WhatsApp, dan keputusan (setuju/tolak) tetap lewat WhatsApp
   atau dashboard internal. Aksi tulis dari web adalah fase terpisah
   dan butuh kesepakatan + aturan audit tambahan (§9).

### Identitas publik app (aman dibagikan, bukan kredensial)

| Item | Nilai |
|---|---|
| App Meta | "Bot Reimburse Indotek" |
| App ID | `1128181506234128` |
| WhatsApp Business Account ID | `29190000960611232` |
| Phone Number ID | `1425468470649314` |

---

## 2. Base URL & lingkungan

```
https://<DOMAIN-BOT>/api/v1
```

- Domain mengikuti domain webhook bot yang sama (satu server, satu
  sertifikat HTTPS). **Domain final diisi setelah deploy ke server
  produksi (Oracle Cloud) selesai** — saat dokumen ini ditulis belum
  ada server publik, jadi belum ada URL yang bisa diuji web.
- Semua akses wajib HTTPS. HTTP ditolak/redirect.
- Format: JSON, UTF-8, `Content-Type: application/json`.

---

## 3. Autentikasi

API memakai **API key khusus web**, terpisah dari semua kredensial
lain (bukan token WhatsApp, bukan App Secret, bukan Verify Token).

- Header pada setiap request:

  ```
  X-API-Key: <WEB_API_KEY>
  ```

- Satu key per lingkungan (produksi / pengujian). Key disampaikan ke
  tim web lewat jalur aman terpisah setelah API live — **tidak pernah
  ditulis di dokumen ini, chat, atau repository**.
- Key bisa dirotasi/dicabut dari sisi bot tanpa mengganggu bot
  WhatsApp.
- Respons bila key tidak ada/salah: `401 Unauthorized`; key benar
  tetapi di luar hak akses: `403 Forbidden`.
- Rate limit usulan: 120 request/menit per key (kebutuhan report jauh
  di bawah ini).

---

## 4. Konvensi data

| Hal | Aturan |
|---|---|
| Uang | Integer rupiah, tanpa desimal. Contoh: `250000` = Rp250.000. Total SELALU dihitung sistem dari pos/item — web menampilkan apa adanya, tidak menghitung ulang dari total manual mana pun. |
| Tanggal | `YYYY-MM-DD`. Contoh: `"2026-03-31"` |
| Tanggal-waktu | `YYYY-MM-DD HH:MM:SS`, zona **Asia/Jakarta**, sesuai yang tersimpan di bot. Contoh: `"2026-11-18 20:15:00"` |
| ID reimburse | `RMB-YYYY-MM-NNNN`, contoh `RMB-2026-11-0007` |
| ID PJD | `PJD-YYYY-MM-NNNN`, contoh `PJD-2026-11-0003` |
| Nilai kosong | `null` (bukan string kosong) |
| Pagination | Query `?page=1&limit=50`; `limit` maks 100. Urutan default: terbaru dulu (`created_at` DESC), kecuali dinyatakan lain. |
| Sinkronisasi inkremental | Query `?since=<YYYY-MM-DD HH:MM:SS>` mengembalikan hanya baris yang dibuat/diubah sejak waktu itu (berdasarkan `updated_at` bila ada, selain itu `created_at`/`decided_at`). Web cukup polling berkala dengan `since` terakhir yang berhasil diproses. |

### Envelope respons

Sukses:

```json
{
  "data": [ ],
  "meta": { "page": 1, "limit": 50, "total": 123 }
}
```

Detail (satu objek): `"data": { ... }` tanpa `meta` pagination.

Gagal:

```json
{
  "error": { "code": "not_found", "message": "Receipt RMB-2026-11-9999 tidak ditemukan" }
}
```

Kode HTTP: `200` sukses, `400` parameter tidak valid, `401`/`403`
autentikasi, `404` tidak ditemukan, `500` kesalahan server.

---

## 5. Endpoint v1 (read-only)

### 5.1 Reimburse

#### `GET /api/v1/receipts`

Daftar pengajuan reimburse. Filter (semua opsional, bisa digabung):

| Query | Arti |
|---|---|
| `month=YYYY-MM` | Bulan pengajuan (`created_at`) |
| `status=` | `Menunggu` / `Disetujui` / `Ditolak` (draf & `Dibatalkan` tidak pernah dikirim API) |
| `wa_number=` | Nomor WA pengaju, format digit internasional tanpa `+`, contoh `62812xxxxxxx` |
| `category=` | Kategori reimburse |
| `trip_id=` | Hanya struk yang terkait PJD tertentu |
| `since=` | Sinkronisasi inkremental (§4) |
| `page`, `limit` | Pagination |

Contoh item:

```json
{
  "id": "RMB-2026-11-0007",
  "wa_number": "62812xxxxxxx",
  "name": "Nama Pengaju",
  "receipt_date": "2026-11-17",
  "vendor": "Pertamina",
  "category": "Transportasi",
  "purpose": "Bensin perjalanan dinas",
  "items": [
    { "name": "Pertamax", "qty": 1, "price": 200000 }
  ],
  "total": 200000,
  "status": "Disetujui",
  "finance_note": null,
  "approved_by": "6283163616086",
  "created_at": "2026-11-18 09:12:00",
  "decided_at": "2026-11-18 10:03:00",
  "trip_id": "PJD-2026-11-0003",
  "photo_url": "https://drive.google.com/file/d/<id>/view",
  "bill_url": "https://drive.google.com/file/d/<id>/view"
}
```

Catatan:

- `items[].price` adalah harga per item hasil OCR/koreksi pengaju;
  `total` adalah total resmi dari sistem.
- `photo_url` / `bill_url` adalah link Google Drive (arsip). Bila
  file belum terarsip ke Drive, nilainya `null` — web menampilkan
  "bukti belum tersedia", bukan error.
- `approved_by` = nomor WA Finance yang memutuskan; nama/jabatannya
  diambil dari data master user (§5.4).

#### `GET /api/v1/receipts/{id}`

Satu pengajuan lengkap (format sama seperti item daftar).

#### `GET /api/v1/receipts/{id}/audit`

Riwayat audit pengajuan: siapa melakukan apa, kapan.

```json
{
  "data": [
    { "ts": "2026-11-18 09:12:00", "actor": "62812xxxxxxx",
      "action": "confirm", "receipt_id": "RMB-2026-11-0007", "detail": null },
    { "ts": "2026-11-18 10:03:00", "actor": "6283163616086",
      "action": "status:Disetujui", "receipt_id": "RMB-2026-11-0007", "detail": null }
  ]
}
```

### 5.2 PJD — F-16 (pengajuan) & F-17 (laporan)

#### `GET /api/v1/trips`

Daftar perjalanan dinas. Filter: `month=YYYY-MM`, `status=`,
`report_status=`, `wa_number=`, `since=`, `page`, `limit`.

Nilai `status` (F-16): `Menunggu Atasan`, `Menunggu Direktur`,
`Disetujui`, `Ditolak`, `Dibatalkan` (draf tidak dikirim API).
Nilai `report_status` (F-17): `null` (belum ada laporan),
`Menunggu Verifikasi`, `Menunggu Atasan`, `Menunggu Direktur`,
`Disetujui`, `Ditolak`.

#### `GET /api/v1/trips/{id}`

Detail lengkap satu PJD — **ini endpoint utama untuk halaman report
PJD di web**, karena F-16, kasbon, dan F-17 satu paket:

```json
{
  "id": "PJD-2026-11-0003",
  "wa_number": "62812xxxxxxx",
  "name": "Nama Pelaku Perjalanan",
  "destination": "Jakarta",
  "agenda": "Meeting klien",
  "depart_date": "2026-11-20",
  "return_date": "2026-11-21",
  "days": 2,
  "companion": "Nama Pendamping atau null",
  "items": [
    { "name": "Whoosh", "category": "Transportasi",
      "reimburse_category": "Transportasi", "amount": 500000 }
  ],
  "total_budget": 500000,
  "status": "Disetujui",
  "acknowledger": "62812xxxxxxx",
  "acknowledged_by": "62812xxxxxxx",
  "ack_at": "2026-11-18 11:00:00",
  "approved_by": "62812xxxxxxx",
  "decided_at": "2026-11-18 13:00:00",
  "reject_reason": null,
  "pdf_url": "https://drive.google.com/file/d/<id>/view",
  "report_status": "Disetujui",
  "report_pdf_url": "https://drive.google.com/file/d/<id>/view",
  "ledger": [
    { "id": 1, "kind": "PENCAIRAN", "amount": 740000,
      "note": "Kasbon awal", "recorded_by": "6283163616086",
      "created_at": "2026-11-19 08:00:00" },
    { "id": 2, "kind": "PELUNASAN", "amount": 50000,
      "note": "Kekurangan dibayar kantor", "recorded_by": "6283163616086",
      "created_at": "2026-11-22 09:00:00" }
  ],
  "realizations": [
    { "id": 1, "receipt_id": "RMB-2026-11-0010",
      "description": "Bensin", "category": "Transportasi",
      "amount": 300000, "evidence_type": "struk",
      "evidence_note": null, "is_assumption": false,
      "created_by": "62812xxxxxxx", "created_at": "2026-11-21 19:00:00" },
    { "id": 2, "receipt_id": null,
      "description": "eToll", "category": "Transportasi",
      "amount": 250000, "evidence_type": "asumsi",
      "evidence_note": "Top-up 300rb, terpakai dihitung 251.800, diklaim 250rb",
      "is_assumption": true,
      "created_by": "62812xxxxxxx", "created_at": "2026-11-21 19:05:00" }
  ],
  "linked_receipts": ["RMB-2026-11-0010"],
  "settlement": {
    "kasbon": 740000,
    "realisasi": 790000,
    "selisih": 50000,
    "pelunasan": 50000,
    "lunas": true
  },
  "created_at": "2026-11-18 08:00:00",
  "updated_at": "2026-11-22 09:00:00"
}
```

Aturan angka (penting untuk tampilan web):

- `total_budget` dihitung sistem dari `items` — abaikan total manual
  dari sumber mana pun.
- `settlement.selisih = realisasi − kasbon`. Positif = **Kurang**
  (kantor masih membayar ke pegawai); negatif = **Lebih** (pegawai
  mengembalikan). Baris Kasbon **tidak** ikut dijumlahkan ke total
  realisasi.
- `settlement.lunas = true` hanya bila laporan sudah `Disetujui` DAN
  pelunasan yang dicatat Finance menutup |selisih|.
- Realisasi dengan `is_assumption = true` wajib ditandai di web
  sebagai nominal asumsi/manual, dan realisasi yang punya
  `receipt_id` bisa ditelusuri ke foto struknya lewat endpoint
  receipts.

#### `GET /api/v1/trips/{id}/audit`

Riwayat audit PJD (aksi `trip_*` dan aksi laporan), format sama
dengan audit receipts.

### 5.3 Rekap / ringkasan

#### `GET /api/v1/summary?month=YYYY-MM`

Basis bulan = bulan pengajuan, sama persis dengan rekap Finance
(REKAPFIN) agar angka web dan angka bot selalu cocok.

```json
{
  "data": {
    "month": "2026-11",
    "receipts_by_status": {
      "Menunggu":  { "count": 3, "total": 450000 },
      "Disetujui": { "count": 12, "total": 3200000 },
      "Ditolak":   { "count": 1, "total": 100000 }
    },
    "approved_by_category": [
      { "category": "Transportasi", "count": 5, "total": 1500000 }
    ],
    "trips_waiting": {
      "atasan": 1, "direktur": 2,
      "report_finance": 1, "report_atasan": 0, "report_direktur": 1
    }
  }
}
```

### 5.4 Data master user

#### `GET /api/v1/users`

Filter: `role=` (`staff` / `finance` / `direktur`).

```json
{
  "data": [
    { "wa_number": "62812xxxxxxx", "name": "Nama Lengkap",
      "position": "Jabatan", "role": "staff",
      "registered_at": "2026-11-18 08:00:00", "registered_by": "6283163616086" }
  ]
}
```

Nama, jabatan, dan role di semua report **wajib** diambil dari data
master ini — bukan teks bebas — sesuai aturan project (form asli
terbukti menulis nama/jabatan yang sama dengan ejaan berbeda-beda).

---

## 6. Pembaruan data: polling dulu, webhook menyusul

**v1: polling.** Web menarik data berkala (mis. tiap 1–5 menit)
dengan parameter `since` (§4). Sederhana, tidak butuh URL publik di
sisi web, dan cukup untuk report.

**Fase berikutnya (opsional, bila web butuh real-time): webhook
keluar dari bot ke web.**

- Bot `POST` ke URL callback yang didaftarkan tim web, setiap ada
  perubahan status.
- Header tanda tangan: `X-Bot-Signature: sha256=<HMAC-SHA256(body,
  WEB_EVENT_SECRET)>` — secret khusus event, terpisah dari API key.
- Event: `receipt.status_changed`, `trip.status_changed`,
  `report.status_changed`.
- Payload contoh:

  ```json
  {
    "event": "receipt.status_changed",
    "id": "RMB-2026-11-0007",
    "status": "Disetujui",
    "actor": "6283163616086",
    "ts": "2026-11-18 10:03:00"
  }
  ```

- Web membalas `200`; kegagalan dicoba ulang bot dengan jeda
  bertingkat, dan web tetap bisa menyusul lewat polling `since`
  (webhook tidak pernah jadi satu-satunya jalur kebenaran).

---

## 7. Yang TIDAK disediakan API ini

- Token/kredensial WhatsApp, Meta, Google — tidak ada endpoint-nya.
- Membuat pengajuan baru (reimburse/PJD tetap lewat WhatsApp).
- Mengubah/menghapus data, termasuk pengajuan yang sudah diputuskan.
- Akses langsung ke database (file SQLite) atau ke folder server.

---

## 8. Alternatif sementara (sudah live sekarang)

Sambil API dibangun, web sudah bisa membaca cermin **Google Sheets
"pjd-tracking"** (upsert per ID reimburse, worksheet per bulan
pengajuan, 16 kolom: ID, Tanggal Pengajuan, Nama, No WhatsApp,
Tanggal Struk, Toko, Kategori, Keperluan, Rincian, Total, Status,
Link Foto, Link Bill, Catatan Finance, Tanggal Keputusan, Disetujui
Oleh). Sheets hanya memuat reimburse — data PJD/kasbon/F-17 lengkap
hanya ada lewat API di dokumen ini.

---

## 9. Keputusan yang perlu disetujui sebelum kode dibangun

1. **Read-only v1** seperti §1.4 — setuju, atau web juga harus bisa
   menyetujui/menolak? (Aksi tulis = fase terpisah, butuh identitas
   pemutus per user web + audit per kanal.)
2. **Polling `since`** cukup untuk v1, atau webhook event (§6) harus
   masuk v1 juga?
3. **Satu API key bersama untuk web**, atau key per lingkungan saja
   sudah cukup?
4. Domain final mengikuti deploy produksi — web mulai dari
   spesifikasi + contoh JSON di dokumen ini (mock), integrasi nyata
   setelah server live.

---

## 10. Rencana implementasi (setelah §9 disetujui)

> Status 18 Nov 2026: bagian **reimburse SUDAH dikerjakan** persis
> mengikuti rencana di bawah (endpoint §5.1 + §5.3 versi reimburse).
> Sisa: endpoint PJD (§5.2), users (§5.4), dan webhook event (§6).

Modul baru `web_api.py` (Flask Blueprint `/api/v1`) di aplikasi yang
sama, membaca **hanya** lewat fungsi yang sudah ada di `store.py`
(`get_receipt`, `month_receipts`, `month_summary_all`,
`month_category_totals`, `get_trip`, `list_trip_ledger`,
`list_realizations`, `trip_settlement`, `list_audit`, daftar user) —
tanpa logika bisnis baru dan tanpa mengubah alur WhatsApp. Setiap
endpoint wajib punya test regresi di `tests/test_web_api_*.py`
(termasuk test: tanpa key = 401, draf/Dibatalkan tidak bocor, total
sesuai hitungan sistem).
