-- Bersihkan hanya fixture yang identitasnya tercatat di seed development.
-- Satu DO block menghindari tabel sementara yang dapat hilang antar-eksekusi SQL Editor.
-- Akun Auth/admin, permintaan pendaftaran web, mirror bot, dan karyawan terkait web aman.
do $$
declare
  v_cleanup_employee_ids uuid[];
  v_demo_trip_count integer;
begin
  select count(*) into v_demo_trip_count
  from public.trips t
  join (values
    ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
    ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
    ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
    ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
    ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
    ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
  ) as d(id, external_id) on t.id = d.id and t.external_id = d.external_id;

  -- Jangan hapus employee demo yang telah dipakai akun/permintaan web, atau
  -- yang direferensikan oleh data PJD non-demo.
  select coalesce(array_agg(e.id), '{}'::uuid[]) into v_cleanup_employee_ids
  from public.employees e
  join (values
    ('dd000000-0000-4000-8000-000000000001'::uuid, '999000000001'::text),
    ('dd000000-0000-4000-8000-000000000002'::uuid, '999000000002'::text),
    ('dd000000-0000-4000-8000-000000000003'::uuid, '999000000003'::text),
    ('dd000000-0000-4000-8000-000000000004'::uuid, '999000000004'::text),
    ('dd000000-0000-4000-8000-000000000005'::uuid, '999000000005'::text),
    ('dd000000-0000-4000-8000-000000000006'::uuid, '999000000006'::text),
    ('dd000000-0000-4000-8000-000000000007'::uuid, '999000000007'::text)
  ) as d(id, wa_number) on e.id = d.id and e.wa_number = d.wa_number
  where not exists (select 1 from public.profiles p where p.employee_id = e.id)
    and not exists (select 1 from public.registration_requests r where r.wa_number = e.wa_number)
    and not exists (
      select 1 from public.trips t
      where e.id in (t.employee_id, t.supervisor_id, t.report_verified_by,
        t.report_acknowledged_by, t.report_approved_by, t.acknowledged_by, t.approved_by)
        and not exists (
          select 1 from (values
            ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
            ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
            ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
            ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
            ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
            ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
          ) as seed_trip(id, external_id)
          where seed_trip.id = t.id and seed_trip.external_id = t.external_id
        )
    )
    and not exists (
      select 1 from public.trip_realizations r join public.trips t on t.id = r.trip_id
      where r.created_by = e.id and not exists (
        select 1 from (values
          ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
          ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
          ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
          ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
          ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
          ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
        ) as seed_trip(id, external_id)
        where seed_trip.id = t.id and seed_trip.external_id = t.external_id
      )
    )
    and not exists (
      select 1 from public.trip_ledger l join public.trips t on t.id = l.trip_id
      where l.recorded_by = e.id and not exists (
        select 1 from (values
          ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
          ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
          ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
          ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
          ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
          ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
        ) as seed_trip(id, external_id)
        where seed_trip.id = t.id and seed_trip.external_id = t.external_id
      )
    )
    and not exists (
      select 1 from public.trip_audit a join public.trips t on t.id = a.trip_id
      where a.actor_id = e.id and not exists (
        select 1 from (values
          ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
          ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
          ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
          ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
          ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
          ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
        ) as seed_trip(id, external_id)
        where seed_trip.id = t.id and seed_trip.external_id = t.external_id
      )
    );

  raise notice 'Perjalanan demo yang akan dihapus: %', v_demo_trip_count;
  raise notice 'Karyawan demo tanpa akun/riwayat non-demo yang akan dihapus: %', cardinality(v_cleanup_employee_ids);

  delete from public.trips t
  using (values
    ('dd100000-0000-4000-8000-000000000001'::uuid, 'DEMO-PJD-2026-11-0001'::text),
    ('dd100000-0000-4000-8000-000000000002'::uuid, 'DEMO-PJD-2026-11-0002'::text),
    ('dd100000-0000-4000-8000-000000000003'::uuid, 'DEMO-PJD-2026-11-0003'::text),
    ('dd100000-0000-4000-8000-000000000004'::uuid, 'DEMO-PJD-2611-018'::text),
    ('dd100000-0000-4000-8000-000000000005'::uuid, 'DEMO-PJD-2611-017'::text),
    ('dd100000-0000-4000-8000-000000000006'::uuid, 'DEMO-PJD-2611-016'::text)
  ) as d(id, external_id)
  where t.id = d.id and t.external_id = d.external_id;

  delete from public.employee_events ev
  where ev.employee_id = any(v_cleanup_employee_ids)
     or ev.actor_id = any(v_cleanup_employee_ids);

  delete from public.employees e
  where e.id = any(v_cleanup_employee_ids);
end;
$$;

-- Storage tidak dapat dihapus lewat SQL; hapus file demo melalui Storage API/UI.
