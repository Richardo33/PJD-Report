-- Registration approval and admin access. Run once after the employee migration.
begin;

create type public.account_role as enum ('super_admin', 'staff');
create type public.registration_status as enum ('pending', 'approved', 'rejected');

create table public.admin_accounts (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  role public.account_role not null default 'staff',
  active boolean not null default true,
  last_login_at timestamptz,
  display_name text not null,
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Deliberately no auth.users FK: rejection history survives Auth hard deletion.
create table public.registration_requests (
  auth_user_id uuid primary key,
  email text not null,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 80),
  wa_number text not null check (wa_number ~ '^[1-9][0-9]{7,14}$'),
  position text not null check (char_length(btrim(position)) between 1 and 80),
  department text check (department is null or char_length(btrim(department)) <= 80),
  status public.registration_status not null default 'pending',
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  auth_deleted_at timestamptz
);
create index registration_requests_status_date_idx
  on public.registration_requests(status, requested_at desc);

create or replace function private.current_account_role()
returns public.account_role language sql stable security definer set search_path = '' as $$
  select a.role from public.admin_accounts a
  where a.auth_user_id = (select auth.uid()) and a.active
$$;
revoke all on function private.current_account_role() from public, anon;
grant execute on function private.current_account_role() to authenticated;

create or replace function public.assert_super_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.assert_super_admin() from public, anon;
grant execute on function public.assert_super_admin() to authenticated;

create or replace function public.capture_registration_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text; v_wa text; v_position text; v_department text;
begin
  -- Auth users provisioned administratively are outside the public signup flow.
  if new.raw_user_meta_data ->> 'pjd_registration' is distinct from 'true' then return new; end if;
  v_name := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_wa := pg_catalog.regexp_replace(coalesce(new.raw_user_meta_data ->> 'wa_number', ''), '[^0-9]', '', 'g');
  if pg_catalog.left(v_wa, 1) = '0' then v_wa := '62' || pg_catalog.substr(v_wa, 2); end if;
  v_position := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'position'), '');
  v_department := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'department'), '');
  if v_name is null or pg_catalog.char_length(v_name) > 80 or
     v_wa !~ '^[1-9][0-9]{7,14}$' or v_position is null or
     pg_catalog.char_length(v_position) > 80 or pg_catalog.char_length(coalesce(v_department, '')) > 80 then
    raise exception 'Data pendaftaran tidak valid' using errcode = '22023';
  end if;
  insert into public.registration_requests(auth_user_id, email, full_name, wa_number, position, department)
  values (new.id, coalesce(new.email, ''), v_name, v_wa, v_position, v_department);
  return new;
end;
$$;
revoke all on function public.capture_registration_request() from public, anon, authenticated;
create trigger auth_user_registration_request
  after insert on auth.users for each row execute function public.capture_registration_request();

create or replace function public.sync_admin_last_login()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.admin_accounts set last_login_at = new.last_sign_in_at
      where auth_user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_admin_last_login() from public, anon, authenticated;
create trigger auth_user_admin_last_login
  after update of last_sign_in_at on auth.users for each row execute function public.sync_admin_last_login();

alter table public.admin_accounts enable row level security;
alter table public.registration_requests enable row level security;
create policy admin_accounts_self_or_super_read on public.admin_accounts for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select private.current_account_role()) = 'super_admin');
create policy registration_request_self_or_super_read on public.registration_requests for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select private.current_account_role()) = 'super_admin');
grant select on public.admin_accounts, public.registration_requests to authenticated;
revoke insert, update, delete on public.admin_accounts, public.registration_requests from public, anon, authenticated;

create or replace function public.resolve_registration(p_auth_user_id uuid, p_decision public.registration_status)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_request public.registration_requests%rowtype; v_employee_id uuid;
begin
  v_actor := auth.uid();
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Keputusan tidak valid' using errcode = '22023';
  end if;
  if p_auth_user_id = v_actor then raise exception 'Tidak dapat memutuskan permintaan sendiri' using errcode = '22023'; end if;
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
    raise exception 'Akun sudah memiliki role admin' using errcode = '23505';
  end if;
  insert into public.employees(name, wa_number, position, department, role)
    values (v_request.full_name, v_request.wa_number, v_request.position, v_request.department, 'staff')
    returning id into v_employee_id;
  insert into public.profiles(auth_user_id, employee_id, active)
    values (p_auth_user_id, v_employee_id, true);
  insert into public.admin_accounts(auth_user_id, role, active, display_name, email)
    values (p_auth_user_id, 'staff', true, v_request.full_name, v_request.email);
  update public.registration_requests set status = 'approved', decided_at = now(), decided_by = v_actor
    where auth_user_id = p_auth_user_id;
  return v_employee_id;
end;
$$;
revoke all on function public.resolve_registration(uuid, public.registration_status) from public, anon;
grant execute on function public.resolve_registration(uuid, public.registration_status) to authenticated;

create or replace function public.set_admin_account_active(p_auth_user_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_role public.account_role;
begin
  v_actor := auth.uid();
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_auth_user_id = v_actor then raise exception 'Tidak dapat mengubah status akun sendiri' using errcode = '22023'; end if;
  select role into v_role from public.admin_accounts where auth_user_id = p_auth_user_id for update;
  if v_role is null then raise exception 'Akun tidak ditemukan' using errcode = 'P0002'; end if;
  if v_role = 'super_admin' then raise exception 'Akun Super Admin dilindungi' using errcode = '42501'; end if;
  update public.admin_accounts set active = p_active, updated_at = now() where auth_user_id = p_auth_user_id;
  update public.profiles set active = p_active where auth_user_id = p_auth_user_id;
end;
$$;
revoke all on function public.set_admin_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_admin_account_active(uuid, boolean) to authenticated;

commit;
