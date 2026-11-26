-- A deleted Auth account leaves its registration request as audit history.
-- Only pending requests and currently linked accounts should block reuse.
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
    where r.status = 'pending'
      and (pg_catalog.lower(pg_catalog.btrim(r.email)) = v_email or r.wa_number = v_wa)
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
      where r.status = 'pending'
        and pg_catalog.lower(pg_catalog.btrim(r.email)) = v_email
    ) or exists (
      select 1 from public.admin_accounts a
      where pg_catalog.lower(pg_catalog.btrim(a.email)) = v_email
    ),
    exists (
      select 1 from public.registration_requests r
      where r.status = 'pending' and r.wa_number = v_wa
    ) or exists (
      select 1 from public.employees e
      join public.profiles p on p.employee_id = e.id
      where e.wa_number = v_wa
    );
end;
$$;
revoke all on function public.check_registration_duplicates(text, text) from public;
grant execute on function public.check_registration_duplicates(text, text) to anon, authenticated;

commit;
