-- Jalankan sekali setelah 202611200001_admin_registration.sql.
-- Pendaftar hanya mengirim identitas dasar; Super Admin mengisi jabatan/departemen setelah akun disetujui.
begin;

-- Keep legacy columns for compatibility; new pending rows contain no job metadata.
alter table public.registration_requests
  alter column position set default '',
  drop constraint if exists registration_requests_position_check,
  add constraint registration_requests_position_check
    check (char_length(btrim(position)) <= 80);

update public.registration_requests
set position = '', department = null
where status = 'pending';

drop policy if exists employees_read on public.employees;
create policy employees_read on public.employees for select to authenticated using (
  id = (select private.current_employee_id()) or
  (select private.current_employee_role()) in ('finance','direktur') or
  (select private.current_account_role()) = 'super_admin' or
  exists (select 1 from public.trips t where t.employee_id = employees.id and t.supervisor_id = (select private.current_employee_id()))
);

create or replace function public.capture_registration_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text; v_wa text;
begin
  if new.raw_user_meta_data ->> 'pjd_registration' is distinct from 'true' then return new; end if;
  v_name := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_wa := pg_catalog.regexp_replace(coalesce(new.raw_user_meta_data ->> 'wa_number', ''), '[^0-9]', '', 'g');
  if pg_catalog.left(v_wa, 1) = '0' then v_wa := '62' || pg_catalog.substr(v_wa, 2); end if;
  if v_name is null or pg_catalog.char_length(v_name) > 80 or v_wa !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Data pendaftaran tidak valid' using errcode = '22023';
  end if;
  insert into public.registration_requests(auth_user_id, email, full_name, wa_number, position, department)
  values (new.id, coalesce(new.email, ''), v_name, v_wa, '', null);
  return new;
end;
$$;

create or replace function public.update_employee_profile_details(
  p_employee_id uuid,
  p_position text,
  p_department text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_position is null or pg_catalog.char_length(pg_catalog.btrim(p_position)) > 80 or
     (p_department is not null and pg_catalog.char_length(pg_catalog.btrim(p_department)) > 80) then
    raise exception 'Jabatan atau departemen tidak valid' using errcode = '22023';
  end if;
  update public.employees
  set position = pg_catalog.btrim(p_position),
      department = nullif(pg_catalog.btrim(p_department), '')
  where id = p_employee_id and active;
  if not found then raise exception 'Karyawan aktif tidak ditemukan' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.update_employee_profile_details(uuid,text,text) from public, anon;
grant execute on function public.update_employee_profile_details(uuid,text,text) to authenticated;

commit;
