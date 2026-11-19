-- PJD report: migration awal untuk project Supabase BARU. Tidak mengubah bot.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  wa_number text not null unique check (wa_number ~ '^[1-9][0-9]{7,14}$'),
  name text not null,
  position text not null,
  department text,
  role text not null default 'staff' check (role in ('staff','finance','direktur','atasan')),
  created_at timestamptz not null default now()
);
-- Hubungan Auth ke data master dibuat oleh administrator tepercaya, bukan metadata pendaftaran.
create table public.profiles (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  employee_id uuid not null unique references public.employees(id),
  active boolean not null default true
);
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique,
  employee_id uuid not null references public.employees(id),
  supervisor_id uuid references public.employees(id),
  destination text not null,
  agenda text not null,
  depart_date date not null,
  return_date date not null check (return_date >= depart_date),
  companion text,
  status text not null check (status in ('Menunggu Atasan','Menunggu Direktur','Disetujui','Ditolak','Dibatalkan')),
  report_status text check (report_status in ('Menunggu Verifikasi','Menunggu Atasan','Menunggu Direktur','Disetujui','Ditolak')),
  report_verified_by uuid references public.employees(id),
  report_verified_at timestamptz,
  report_acknowledged_by uuid references public.employees(id),
  report_acknowledged_at timestamptz,
  report_approved_by uuid references public.employees(id),
  report_decided_at timestamptz,
  report_reject_reason text,
  reject_reason text,
  acknowledged_by uuid references public.employees(id),
  acknowledged_at timestamptz,
  approved_by uuid references public.employees(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.trip_budget_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  category text not null,
  amount bigint not null check (amount >= 0)
);
create table public.trip_realizations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  description text not null,
  category text not null,
  amount bigint not null check (amount >= 0),
  evidence_type text not null,
  is_assumption boolean not null default false,
  evidence_note text,
  created_by uuid references public.employees(id),
  created_at timestamptz not null default now(),
  check (not is_assumption or nullif(btrim(evidence_note), '') is not null)
);
create table public.trip_ledger (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('PENCAIRAN','PELUNASAN')),
  amount bigint not null check (amount > 0),
  note text,
  recorded_by uuid not null references public.employees(id),
  created_at timestamptz not null default now()
);
-- storage_path adalah object name dalam bucket private, bukan public URL.
create table public.trip_evidence (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  realization_id uuid references public.trip_realizations(id),
  name text not null,
  storage_path text not null unique,
  kind text not null check (kind in ('foto','pdf_f16','pdf_f17','bukti_lain')),
  created_at timestamptz not null default now()
);
create table public.trip_audit (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  actor_id uuid references public.employees(id),
  action text not null,
  detail text,
  channel text not null,
  created_at timestamptz not null default now()
);
create index trips_owner_idx on public.trips(employee_id);
create index trips_supervisor_idx on public.trips(supervisor_id);
create index trips_created_idx on public.trips(created_at desc);
create index budget_trip_idx on public.trip_budget_items(trip_id);
create index realization_trip_idx on public.trip_realizations(trip_id);
create index ledger_trip_idx on public.trip_ledger(trip_id);
create index evidence_trip_idx on public.trip_evidence(trip_id);
create index audit_trip_idx on public.trip_audit(trip_id);

create function private.current_employee_id() returns uuid language sql stable security definer set search_path = '' as $$
  select p.employee_id from public.profiles p where p.auth_user_id = (select auth.uid()) and p.active
$$;
create function private.current_employee_role() returns text language sql stable security definer set search_path = '' as $$
  select e.role from public.profiles p join public.employees e on e.id = p.employee_id
  where p.auth_user_id = (select auth.uid()) and p.active
$$;
revoke all on function private.current_employee_id() from public;
revoke all on function private.current_employee_role() from public;
grant execute on function private.current_employee_id(), private.current_employee_role() to authenticated;

alter table public.employees enable row level security;
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_budget_items enable row level security;
alter table public.trip_realizations enable row level security;
alter table public.trip_ledger enable row level security;
alter table public.trip_evidence enable row level security;
alter table public.trip_audit enable row level security;
create policy profiles_read_self on public.profiles for select to authenticated using (auth_user_id = (select auth.uid()));
create policy employees_read on public.employees for select to authenticated using (
  id = (select private.current_employee_id()) or (select private.current_employee_role()) in ('finance','direktur')
  or exists (select 1 from public.trips t where t.employee_id = employees.id and t.supervisor_id = (select private.current_employee_id()))
);
create policy trips_read on public.trips for select to authenticated using (
  employee_id = (select private.current_employee_id()) or supervisor_id = (select private.current_employee_id())
  or (select private.current_employee_role()) in ('finance','direktur')
);
create policy budget_read on public.trip_budget_items for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id));
create policy realizations_read on public.trip_realizations for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id));
create policy ledger_read on public.trip_ledger for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id));
create policy evidence_read on public.trip_evidence for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id));
create policy audit_read on public.trip_audit for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id));
grant select on public.employees, public.profiles, public.trips, public.trip_budget_items, public.trip_realizations, public.trip_ledger, public.trip_evidence, public.trip_audit to authenticated;
-- Tidak ada kebijakan INSERT/UPDATE/DELETE ke data bisnis dari browser.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pjd-evidence', 'pjd-evidence', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf']);
create policy evidence_objects_read on storage.objects for select to authenticated using (
  bucket_id = 'pjd-evidence' and exists (
    select 1 from public.trip_evidence e where e.storage_path = storage.objects.name
  )
);
-- Upload dan penautan metadata dilakukan integrasi bot/server tepercaya di fase berikutnya.
commit;
