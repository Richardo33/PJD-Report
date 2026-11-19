-- Hanya untuk Supabase DEVELOPMENT. Semua baris berawalan DEMO; jangan jalankan di produksi.
-- Script dapat dijalankan ulang. Tidak membuat akun Auth atau password.
begin;
insert into public.employees (id, wa_number, name, position, department, role) values
('dd000000-0000-4000-8000-000000000001','999000000001','Andi Pratama','Staf','Operasional','staff'),
('dd000000-0000-4000-8000-000000000002','999000000002','Sari Wulandari','Staf','Pengembangan Bisnis','staff'),
('dd000000-0000-4000-8000-000000000003','999000000003','Rizky Saputra','Staf','Teknik','staff'),
('dd000000-0000-4000-8000-000000000004','999000000004','Putera','Staf','Project Management','staff'),
('dd000000-0000-4000-8000-000000000005','999000000005','Syaidan','Staf','Business Development','staff'),
('dd000000-0000-4000-8000-000000000006','999000000006','Fauzi','Staf','Engineering','staff'),
('dd000000-0000-4000-8000-000000000007','999000000007','Finance Demo','Finance','Finance','finance')
on conflict (id) do nothing;

insert into public.trips (id, external_id, employee_id, destination, agenda, depart_date, return_date, status, report_status, created_at, updated_at) values
('dd100000-0000-4000-8000-000000000001','DEMO-PJD-2026-11-0001','dd000000-0000-4000-8000-000000000001','Bandung','Kunjungan proyek','2026-11-20','2026-11-21','Menunggu Atasan',null,'2026-11-18 09:00:00+07','2026-11-18 09:00:00+07'),
('dd100000-0000-4000-8000-000000000002','DEMO-PJD-2026-11-0002','dd000000-0000-4000-8000-000000000002','Jakarta','Pertemuan klien','2026-11-19','2026-11-20','Disetujui','Menunggu Verifikasi','2026-11-17 09:00:00+07','2026-11-17 09:00:00+07'),
('dd100000-0000-4000-8000-000000000003','DEMO-PJD-2026-11-0003','dd000000-0000-4000-8000-000000000003','Semarang','Inspeksi lapangan','2026-11-19','2026-11-21','Disetujui',null,'2026-11-16 09:00:00+07','2026-11-16 09:00:00+07'),
('dd100000-0000-4000-8000-000000000004','DEMO-PJD-2611-018','dd000000-0000-4000-8000-000000000004','Bandung','Supervisi proyek','2026-11-19','2026-11-20','Disetujui','Menunggu Verifikasi','2026-11-18 08:00:00+07','2026-11-18 08:00:00+07'),
('dd100000-0000-4000-8000-000000000005','DEMO-PJD-2611-017','dd000000-0000-4000-8000-000000000005','Surabaya','Pertemuan klien','2026-11-19','2026-11-21','Disetujui',null,'2026-11-16 08:00:00+07','2026-11-16 08:00:00+07'),
('dd100000-0000-4000-8000-000000000006','DEMO-PJD-2611-016','dd000000-0000-4000-8000-000000000006','Semarang','Inspeksi lapangan','2026-11-18','2026-11-20','Menunggu Atasan',null,'2026-11-14 08:00:00+07','2026-11-14 08:00:00+07')
on conflict (id) do nothing;

insert into public.trip_budget_items (id, trip_id, name, category, amount) values
('dd200000-0000-4000-8000-000000000001','dd100000-0000-4000-8000-000000000001','Transportasi','Transportasi',500000),
('dd200000-0000-4000-8000-000000000002','dd100000-0000-4000-8000-000000000001','Akomodasi','Akomodasi',800000),
('dd200000-0000-4000-8000-000000000003','dd100000-0000-4000-8000-000000000001','Uang harian','Harian',400000),
('dd200000-0000-4000-8000-000000000004','dd100000-0000-4000-8000-000000000002','Transportasi','Transportasi',600000),
('dd200000-0000-4000-8000-000000000005','dd100000-0000-4000-8000-000000000002','Akomodasi','Akomodasi',900000),
('dd200000-0000-4000-8000-000000000006','dd100000-0000-4000-8000-000000000002','Uang harian','Harian',500000),
('dd200000-0000-4000-8000-000000000007','dd100000-0000-4000-8000-000000000003','Transportasi','Transportasi',750000),
('dd200000-0000-4000-8000-000000000008','dd100000-0000-4000-8000-000000000003','Akomodasi','Akomodasi',1000000),
('dd200000-0000-4000-8000-000000000009','dd100000-0000-4000-8000-000000000003','Uang harian','Harian',600000),
('dd200000-0000-4000-8000-000000000010','dd100000-0000-4000-8000-000000000004','Transportasi','Transportasi',950000),
('dd200000-0000-4000-8000-000000000011','dd100000-0000-4000-8000-000000000004','Akomodasi','Akomodasi',1800000),
('dd200000-0000-4000-8000-000000000012','dd100000-0000-4000-8000-000000000004','Uang harian','Harian',1000000),
('dd200000-0000-4000-8000-000000000013','dd100000-0000-4000-8000-000000000005','Transportasi','Transportasi',2600000),
('dd200000-0000-4000-8000-000000000014','dd100000-0000-4000-8000-000000000005','Akomodasi','Akomodasi',1800000),
('dd200000-0000-4000-8000-000000000015','dd100000-0000-4000-8000-000000000005','Uang harian','Harian',800000),
('dd200000-0000-4000-8000-000000000016','dd100000-0000-4000-8000-000000000006','Transportasi','Transportasi',1200000),
('dd200000-0000-4000-8000-000000000017','dd100000-0000-4000-8000-000000000006','Akomodasi','Akomodasi',1400000),
('dd200000-0000-4000-8000-000000000018','dd100000-0000-4000-8000-000000000006','Uang harian','Harian',600000)
on conflict (id) do nothing;

-- Contoh realisasi, kasbon dan riwayat; belum ada aksi tulis dari web.
insert into public.trip_realizations (id, trip_id, description, category, amount, evidence_type, created_by, created_at) values
('dd300000-0000-4000-8000-000000000001','dd100000-0000-4000-8000-000000000004','Transportasi perjalanan','Transportasi',950000,'struk','dd000000-0000-4000-8000-000000000004','2026-11-21 10:00:00+07')
on conflict (id) do nothing;
insert into public.trip_ledger (id, trip_id, kind, amount, note, recorded_by, created_at) values
('dd400000-0000-4000-8000-000000000001','dd100000-0000-4000-8000-000000000004','PENCAIRAN',1000000,'Kasbon contoh','dd000000-0000-4000-8000-000000000007','2026-11-19 08:00:00+07')
on conflict (id) do nothing;
insert into public.trip_audit (id, trip_id, actor_id, action, detail, channel, created_at) values
('dd500000-0000-4000-8000-000000000001','dd100000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000004','Mengirim laporan realisasi','Data contoh','WhatsApp','2026-11-21 10:00:00+07'),
('dd500000-0000-4000-8000-000000000002','dd100000-0000-4000-8000-000000000001','dd000000-0000-4000-8000-000000000001','Mengajukan perjalanan dinas','Data contoh','WhatsApp','2026-11-18 09:00:00+07')
on conflict (id) do nothing;

-- Referensi ilustrasi lokal, khusus data DEMO; file tidak berada di bucket.
insert into public.trip_evidence (trip_id, name, storage_path, kind)
select t.id, f.name, 'demo/' || t.external_id || '/' || f.file_name, 'foto'
from public.trips t
cross join (values ('Struk belanja operasional','alfamart.svg'), ('Struk bahan bakar','pertamina.svg'), ('Struk konsumsi','restoran.svg')) f(name, file_name)
where t.id in ('dd100000-0000-4000-8000-000000000001','dd100000-0000-4000-8000-000000000002','dd100000-0000-4000-8000-000000000003','dd100000-0000-4000-8000-000000000004','dd100000-0000-4000-8000-000000000005','dd100000-0000-4000-8000-000000000006')
on conflict (storage_path) do nothing;
commit;
