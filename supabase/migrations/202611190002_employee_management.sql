-- Jalankan sekali setelah migration awal pada Supabase project yang dituju.
-- Penonaktifan mempertahankan riwayat; belum mengubah akses di bot WhatsApp.
begin;
alter table public.employees add column if not exists active boolean not null default true;
create table public.employee_events (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  actor_id uuid not null references public.employees(id),
  action text not null check (action in ('registered', 'deactivated')),
  created_at timestamptz not null default now()
);
alter table public.employee_events enable row level security;
create policy employee_events_finance_read on public.employee_events for select to authenticated
  using ((select private.current_employee_role()) = 'finance');
grant select on public.employee_events to authenticated;

create or replace function private.current_employee_id() returns uuid language sql stable security definer set search_path = '' as $$
  select p.employee_id from public.profiles p join public.employees e on e.id = p.employee_id
  where p.auth_user_id = (select auth.uid()) and p.active and e.active
$$;
create or replace function private.current_employee_role() returns text language sql stable security definer set search_path = '' as $$
  select e.role from public.profiles p join public.employees e on e.id = p.employee_id
  where p.auth_user_id = (select auth.uid()) and p.active and e.active
$$;

create function public.register_employee(p_name text, p_wa_number text, p_position text, p_department text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_id uuid;
begin
  -- Serialize management actions with deactivations to recheck active Finance access.
  perform pg_catalog.pg_advisory_xact_lock(709261102);
  v_actor := private.current_employee_id();
  if v_actor is null or private.current_employee_role() is distinct from 'finance' then
    raise exception 'Akses hanya untuk Finance aktif' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 or
     p_position is null or char_length(btrim(p_position)) not between 1 and 80 or
     p_wa_number is null or p_wa_number !~ '^[1-9][0-9]{7,14}$' or
     (p_department is not null and char_length(btrim(p_department)) > 80) then
    raise exception 'Data karyawan tidak valid' using errcode = '22023';
  end if;
  insert into public.employees(name, wa_number, position, department, role)
    values (btrim(p_name), p_wa_number, btrim(p_position), nullif(btrim(p_department), ''), 'staff') returning id into v_id;
  insert into public.employee_events(employee_id, actor_id, action) values (v_id, v_actor, 'registered');
  return v_id;
end;
$$;

create function public.deactivate_employee(p_employee_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_changed uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(709261102);
  v_actor := private.current_employee_id();
  if v_actor is null or private.current_employee_role() is distinct from 'finance' then
    raise exception 'Akses hanya untuk Finance aktif' using errcode = '42501';
  end if;
  if p_employee_id = v_actor then raise exception 'Tidak dapat menonaktifkan akun sendiri' using errcode = '22023'; end if;
  update public.employees set active = false where id = p_employee_id and active returning id into v_changed;
  if v_changed is null then raise exception 'Karyawan tidak ditemukan atau tidak dapat dinonaktifkan' using errcode = '22023'; end if;
  insert into public.employee_events(employee_id, actor_id, action) values (v_changed, v_actor, 'deactivated');
end;
$$;
revoke all on function public.register_employee(text,text,text,text) from public, anon;
revoke all on function public.deactivate_employee(uuid) from public, anon;
grant execute on function public.register_employee(text,text,text,text) to authenticated;
grant execute on function public.deactivate_employee(uuid) to authenticated;
commit;
