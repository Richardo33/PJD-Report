-- Hapus hanya data fixture yang dibuat oleh seed-dev.sql.
-- Data bot_api_records dan bot_api_sync_state sengaja tidak disentuh.
-- Jika akun masih tertaut ke employee fixture, script berhenti sebelum menghapus.
begin;

create temporary table pjd_demo_seed_employees (
  id uuid primary key,
  wa_number text not null
) on commit drop;
insert into pjd_demo_seed_employees (id, wa_number) values
  ('dd000000-0000-4000-8000-000000000001', '999000000001'),
  ('dd000000-0000-4000-8000-000000000002', '999000000002'),
  ('dd000000-0000-4000-8000-000000000003', '999000000003'),
  ('dd000000-0000-4000-8000-000000000004', '999000000004'),
  ('dd000000-0000-4000-8000-000000000005', '999000000005'),
  ('dd000000-0000-4000-8000-000000000006', '999000000006'),
  ('dd000000-0000-4000-8000-000000000007', '999000000007');

create temporary table pjd_demo_seed_trips (
  id uuid primary key,
  external_id text not null
) on commit drop;
insert into pjd_demo_seed_trips (id, external_id) values
  ('dd100000-0000-4000-8000-000000000001', 'DEMO-PJD-2026-11-0001'),
  ('dd100000-0000-4000-8000-000000000002', 'DEMO-PJD-2026-11-0002'),
  ('dd100000-0000-4000-8000-000000000003', 'DEMO-PJD-2026-11-0003'),
  ('dd100000-0000-4000-8000-000000000004', 'DEMO-PJD-2611-018'),
  ('dd100000-0000-4000-8000-000000000005', 'DEMO-PJD-2611-017'),
  ('dd100000-0000-4000-8000-000000000006', 'DEMO-PJD-2611-016');

do $$
begin
  if exists (
    select 1
    from public.profiles p
    join public.employees e on e.id = p.employee_id
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
  ) then
    raise exception 'Pembersihan dibatalkan: ada akun yang masih tertaut ke karyawan demo. Tautkan akun Finance/Super Admin ke identitas karyawan bot yang valid terlebih dahulu, lalu jalankan ulang.';
  end if;

  if exists (
    select 1
    from public.employees e
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
    join public.trips t on e.id in (
      t.employee_id, t.supervisor_id, t.report_verified_by,
      t.report_acknowledged_by, t.report_approved_by,
      t.acknowledged_by, t.approved_by
    )
    where not exists (
      select 1 from pjd_demo_seed_trips st
      where st.id = t.id and st.external_id = t.external_id
    )
  ) then
    raise exception 'Pembersihan dibatalkan: karyawan demo masih direferensikan oleh PJD non-demo. Periksa relasi tersebut sebelum menghapus fixture.';
  end if;

  if exists (
    select 1 from public.trip_realizations r
    join public.trips t on t.id = r.trip_id
    join public.employees e on e.id = r.created_by
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
    where not exists (
      select 1 from pjd_demo_seed_trips st
      where st.id = t.id and st.external_id = t.external_id
    )
  ) or exists (
    select 1 from public.trip_ledger l
    join public.trips t on t.id = l.trip_id
    join public.employees e on e.id = l.recorded_by
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
    where not exists (
      select 1 from pjd_demo_seed_trips st
      where st.id = t.id and st.external_id = t.external_id
    )
  ) or exists (
    select 1 from public.trip_audit a
    join public.trips t on t.id = a.trip_id
    join public.employees e on e.id = a.actor_id
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
    where not exists (
      select 1 from pjd_demo_seed_trips st
      where st.id = t.id and st.external_id = t.external_id
    )
  ) then
    raise exception 'Pembersihan dibatalkan: karyawan demo masih tercatat pada realisasi, kasbon, atau audit PJD non-demo. Periksa relasi tersebut sebelum menghapus fixture.';
  end if;
end;
$$;

-- Referensi foto demo memakai prefix khusus ini; tidak menghapus file bot.
delete from storage.objects
where bucket_id = 'pjd-evidence'
  and name in (
    'demo/DEMO-PJD-2026-11-0001/alfamart.svg',
    'demo/DEMO-PJD-2026-11-0001/pertamina.svg',
    'demo/DEMO-PJD-2026-11-0001/restoran.svg',
    'demo/DEMO-PJD-2026-11-0002/alfamart.svg',
    'demo/DEMO-PJD-2026-11-0002/pertamina.svg',
    'demo/DEMO-PJD-2026-11-0002/restoran.svg',
    'demo/DEMO-PJD-2026-11-0003/alfamart.svg',
    'demo/DEMO-PJD-2026-11-0003/pertamina.svg',
    'demo/DEMO-PJD-2026-11-0003/restoran.svg',
    'demo/DEMO-PJD-2611-018/alfamart.svg',
    'demo/DEMO-PJD-2611-018/pertamina.svg',
    'demo/DEMO-PJD-2611-018/restoran.svg',
    'demo/DEMO-PJD-2611-017/alfamart.svg',
    'demo/DEMO-PJD-2611-017/pertamina.svg',
    'demo/DEMO-PJD-2611-017/restoran.svg',
    'demo/DEMO-PJD-2611-016/alfamart.svg',
    'demo/DEMO-PJD-2611-016/pertamina.svg',
    'demo/DEMO-PJD-2611-016/restoran.svg'
  );

delete from public.trips t
using pjd_demo_seed_trips d
where t.id = d.id and t.external_id = d.external_id;

delete from public.employee_events ev
where ev.employee_id in (
    select e.id from public.employees e
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
  )
  or ev.actor_id in (
    select e.id from public.employees e
    join pjd_demo_seed_employees d on d.id = e.id and d.wa_number = e.wa_number
  );

delete from public.employees e
using pjd_demo_seed_employees d
where e.id = d.id and e.wa_number = d.wa_number;

commit;
