-- Let an existing Bot employee request dashboard access without duplicating
-- the employee identity; approval links the Auth profile to that employee.
begin;

create or replace function public.capture_registration_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_wa text;
  v_email text;
begin
  if new.raw_user_meta_data ->> 'pjd_registration' is distinct from 'true' then
    return new;
  end if;
  v_name := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_wa := pg_catalog.regexp_replace(coalesce(new.raw_user_meta_data ->> 'wa_number', ''), '[^0-9]', '', 'g');
  if pg_catalog.left(v_wa, 1) = '0' then v_wa := '62' || pg_catalog.substr(v_wa, 2); end if;
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));
  if v_name is null or pg_catalog.char_length(v_name) > 80 or v_email = '' or v_wa !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Data pendaftaran tidak valid' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(709261103);
  if exists (
    select 1 from public.registration_requests r
    where pg_catalog.lower(pg_catalog.btrim(r.email)) = v_email
       or (r.wa_number = v_wa and r.status = 'pending')
  ) or exists (
    select 1 from public.admin_accounts a
    where pg_catalog.lower(pg_catalog.btrim(a.email)) = v_email
  ) or exists (
    select 1 from public.employees e
    join public.profiles p on p.employee_id = e.id
    where e.wa_number = v_wa
  ) then
    raise exception 'Email atau nomor WhatsApp sudah terhubung ke akun aplikasi' using errcode = '23505';
  end if;

  insert into public.registration_requests(auth_user_id, email, full_name, wa_number, position, department)
  values (new.id, v_email, v_name, v_wa, '', null);
  return new;
end;
$$;

create or replace function public.check_registration_duplicates(p_email text, p_wa_number text)
returns table(email_used boolean, whatsapp_used boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_wa text;
begin
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_wa := pg_catalog.regexp_replace(coalesce(p_wa_number, ''), '[^0-9]', '', 'g');
  if pg_catalog.left(v_wa, 1) = '0' then v_wa := '62' || pg_catalog.substr(v_wa, 2); end if;
  if v_email = '' or v_wa !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Email atau nomor WhatsApp tidak valid' using errcode = '22023';
  end if;

  return query select
    exists (
      select 1 from public.registration_requests r
      where pg_catalog.lower(pg_catalog.btrim(r.email)) = v_email
    ) or exists (
      select 1 from public.admin_accounts a
      where pg_catalog.lower(pg_catalog.btrim(a.email)) = v_email
    ),
    exists (
      select 1 from public.registration_requests r
      where r.wa_number = v_wa and r.status = 'pending'
    ) or exists (
      select 1 from public.employees e
      join public.profiles p on p.employee_id = e.id
      where e.wa_number = v_wa
    );
end;
$$;
revoke all on function public.check_registration_duplicates(text, text) from public;
grant execute on function public.check_registration_duplicates(text, text) to anon, authenticated;

create or replace function public.resolve_registration(
  p_auth_user_id uuid,
  p_decision public.registration_status
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request public.registration_requests%rowtype;
  v_employee_id uuid;
begin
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
    update public.registration_requests
      set status = 'rejected', decided_at = now(), decided_by = v_actor
      where auth_user_id = p_auth_user_id;
    return null;
  end if;
  if exists (select 1 from public.admin_accounts where auth_user_id = p_auth_user_id) then
    raise exception 'Akun sudah memiliki akses aplikasi' using errcode = '23505';
  end if;

  select e.id into v_employee_id from public.employees e
    where e.wa_number = v_request.wa_number and e.active for update;
  if v_employee_id is null then
    if exists (select 1 from public.employees e where e.wa_number = v_request.wa_number) then
      raise exception 'Identitas karyawan nonaktif; hubungi Super Admin' using errcode = '23505';
    end if;
    insert into public.employees(name, wa_number, position, department, role)
      values (v_request.full_name, v_request.wa_number, v_request.position, v_request.department, 'finance')
      returning id into v_employee_id;
  end if;

  insert into public.profiles(auth_user_id, employee_id, active)
    values (p_auth_user_id, v_employee_id, true);
  insert into public.admin_accounts(auth_user_id, role, active, display_name, email)
    values (p_auth_user_id, 'finance', true, v_request.full_name, v_request.email);
  update public.registration_requests
    set status = 'approved', decided_at = now(), decided_by = v_actor
    where auth_user_id = p_auth_user_id;
  return v_employee_id;
end;
$$;

commit;
