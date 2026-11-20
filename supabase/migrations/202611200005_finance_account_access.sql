-- Web accounts use Finance/Super Admin roles. Employee role remains the bot's operational role.
begin;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_enum e
    join pg_catalog.pg_type t on t.oid = e.enumtypid
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'account_role' and e.enumlabel = 'staff'
  ) and not exists (
    select 1 from pg_catalog.pg_enum e
    join pg_catalog.pg_type t on t.oid = e.enumtypid
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'account_role' and e.enumlabel = 'finance'
  ) then
    alter type public.account_role rename value 'staff' to 'finance';
  end if;
end;
$$;

alter table public.admin_accounts alter column role set default 'finance';
update public.admin_accounts set role = 'finance' where role::text = 'staff';
update public.employees e
set role = 'finance'
from public.profiles p
join public.admin_accounts a on a.auth_user_id = p.auth_user_id
where e.id = p.employee_id and a.role = 'finance' and e.role = 'staff';

drop policy if exists employees_read on public.employees;
create policy employees_read on public.employees for select to authenticated using (
  id = (select private.current_employee_id()) or
  (select private.current_account_role()) in ('finance','super_admin') or
  exists (
    select 1 from public.trips t
    where t.employee_id = employees.id and t.supervisor_id = (select private.current_employee_id())
  )
);

drop policy if exists trips_read on public.trips;
create policy trips_read on public.trips for select to authenticated using (
  employee_id = (select private.current_employee_id()) or
  supervisor_id = (select private.current_employee_id()) or
  (select private.current_account_role()) in ('finance','super_admin')
);

drop policy if exists employee_events_finance_read on public.employee_events;
create policy employee_events_finance_read on public.employee_events for select to authenticated using (
  (select private.current_account_role()) in ('finance','super_admin')
);

create or replace function public.resolve_registration(
  p_auth_user_id uuid,
  p_decision public.registration_status
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  v_request public.registration_requests%rowtype;
  v_employee_id uuid;
begin
  v_actor := auth.uid();
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Keputusan tidak valid' using errcode = '22023';
  end if;
  if p_auth_user_id = v_actor then
    raise exception 'Tidak dapat memutuskan permintaan sendiri' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(709261103);
  select * into v_request from public.registration_requests
    where auth_user_id = p_auth_user_id for update;
  if not found then raise exception 'Permintaan tidak ditemukan' using errcode = 'P0002'; end if;
  if v_request.status = 'rejected' and p_decision = 'rejected' then return null; end if;
  if v_request.status <> 'pending' then
    raise exception 'Permintaan sudah diputuskan' using errcode = '22023';
  end if;

  if p_decision = 'rejected' then
    update public.registration_requests set status = 'rejected', decided_at = now(), decided_by = v_actor
      where auth_user_id = p_auth_user_id;
    return null;
  end if;

  if exists (select 1 from public.admin_accounts where auth_user_id = p_auth_user_id) then
    raise exception 'Akun sudah memiliki akses aplikasi' using errcode = '23505';
  end if;
  if exists (select 1 from public.employees where wa_number = v_request.wa_number) then
    raise exception 'Nomor WhatsApp sudah terdaftar sebagai karyawan bot' using errcode = '23505';
  end if;

  -- Approved Finance accounts also receive an employee identity for the bot mirror.
  insert into public.employees(name, wa_number, position, department, role)
    values (v_request.full_name, v_request.wa_number, v_request.position, v_request.department, 'finance')
    returning id into v_employee_id;
  insert into public.profiles(auth_user_id, employee_id, active)
    values (p_auth_user_id, v_employee_id, true);
  insert into public.admin_accounts(auth_user_id, role, active, display_name, email)
    values (p_auth_user_id, 'finance', true, v_request.full_name, v_request.email);
  update public.registration_requests set status = 'approved', decided_at = now(), decided_by = v_actor
    where auth_user_id = p_auth_user_id;
  return v_employee_id;
end;
$$;

create or replace function public.register_employee(
  p_name text,
  p_wa_number text,
  p_position text,
  p_department text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(709261102);
  v_actor := private.current_employee_id();
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 80 or
     p_position is null or pg_catalog.char_length(pg_catalog.btrim(p_position)) not between 1 and 80 or
     p_wa_number is null or p_wa_number !~ '^[1-9][0-9]{7,14}$' or
     (p_department is not null and pg_catalog.char_length(pg_catalog.btrim(p_department)) > 80) then
    raise exception 'Data karyawan tidak valid' using errcode = '22023';
  end if;
  insert into public.employees(name, wa_number, position, department, role)
    values (pg_catalog.btrim(p_name), p_wa_number, pg_catalog.btrim(p_position),
      nullif(pg_catalog.btrim(p_department), ''), 'staff') returning id into v_id;
  insert into public.employee_events(employee_id, actor_id, action) values (v_id, v_actor, 'registered');
  return v_id;
end;
$$;

create or replace function public.deactivate_employee(p_employee_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_changed uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(709261102);
  v_actor := private.current_employee_id();
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_employee_id = v_actor then
    raise exception 'Tidak dapat menonaktifkan akun sendiri' using errcode = '22023';
  end if;
  update public.employees set active = false
    where id = p_employee_id and active returning id into v_changed;
  if v_changed is null then
    raise exception 'Karyawan tidak ditemukan atau sudah tidak aktif' using errcode = '22023';
  end if;
  insert into public.employee_events(employee_id, actor_id, action)
    values (v_changed, v_actor, 'deactivated');
end;
$$;

revoke all on function public.resolve_registration(uuid, public.registration_status) from public, anon;
grant execute on function public.resolve_registration(uuid, public.registration_status) to authenticated;
revoke all on function public.register_employee(text,text,text,text) from public, anon;
grant execute on function public.register_employee(text,text,text,text) to authenticated;
revoke all on function public.deactivate_employee(uuid) from public, anon;
grant execute on function public.deactivate_employee(uuid) to authenticated;

commit;
