-- Jalankan setelah 202611200002_registration_profile_edit.sql.
-- Lindungi identitas pendaftaran dan batasi penghapusan karyawan ke Super Admin.
begin;

create or replace function public.capture_registration_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text; v_wa text; v_email text;
begin
  if new.raw_user_meta_data ->> 'pjd_registration' is distinct from 'true' then return new; end if;
  v_name := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_wa := pg_catalog.regexp_replace(coalesce(new.raw_user_meta_data ->> 'wa_number', ''), '[^0-9]', '', 'g');
  if pg_catalog.left(v_wa, 1) = '0' then v_wa := '62' || pg_catalog.substr(v_wa, 2); end if;
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));
  if v_name is null or pg_catalog.char_length(v_name) > 80 or
     v_email = '' or v_wa !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Data pendaftaran tidak valid' using errcode = '22023';
  end if;

  -- Serialize signup and employee insertion so two simultaneous requests cannot pass the same check.
  perform pg_catalog.pg_advisory_xact_lock(709261103);
  if exists (
    select 1 from public.registration_requests r
    where pg_catalog.lower(pg_catalog.btrim(r.email)) = v_email or r.wa_number = v_wa
  ) or exists (
    select 1 from public.employees e where e.wa_number = v_wa
  ) or exists (
    select 1 from public.admin_accounts a
    where pg_catalog.lower(pg_catalog.btrim(a.email)) = v_email
  ) then
    raise exception 'Email atau nomor WhatsApp sudah terdaftar' using errcode = '23505';
  end if;

  insert into public.registration_requests(auth_user_id, email, full_name, wa_number, position, department)
  values (new.id, v_email, v_name, v_wa, '', null);
  return new;
end;
$$;

-- Also serialize legacy Finance-created employee rows against public signup checks.
create or replace function private.lock_employee_identity_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(709261103);
  return new;
end;
$$;
revoke all on function private.lock_employee_identity_write() from public, anon, authenticated;
drop trigger if exists employees_lock_identity_write on public.employees;
create trigger employees_lock_identity_write before insert on public.employees
  for each row execute function private.lock_employee_identity_write();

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
    raise exception 'Tidak dapat menghapus karyawan sendiri' using errcode = '22023';
  end if;
  update public.employees set active = false where id = p_employee_id and active returning id into v_changed;
  if v_changed is null then
    raise exception 'Karyawan tidak ditemukan atau sudah tidak aktif' using errcode = '22023';
  end if;
  insert into public.employee_events(employee_id, actor_id, action)
  values (v_changed, v_actor, 'deactivated');
end;
$$;
revoke all on function public.deactivate_employee(uuid) from public, anon;
grant execute on function public.deactivate_employee(uuid) to authenticated;

commit;
