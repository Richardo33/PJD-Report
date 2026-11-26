-- Configurable, server-enforced workspace permissions for Finance and Super Admin.
begin;

create table public.role_access (
  role text primary key check (role in ('finance', 'super_admin')),
  permissions jsonb not null check (jsonb_typeof(permissions) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.role_access(role, permissions) values
  ('finance', '{
    "overview.view": true, "pjd.view": true, "pjd.review": true,
    "pjd.settlement": true, "pjd.documents": true,
    "reimburse.view": true, "reimburse.review": true,
    "reimburse.pay": true, "reimburse.documents": true,
    "reports.view": true, "audit.view": true, "bot.sync": true,
    "employees.view": true, "employees.create": false,
    "employees.update": false, "employees.delete": false,
    "admins.manage": false
  }'::jsonb),
  ('super_admin', '{
    "overview.view": true, "pjd.view": true, "pjd.review": true,
    "pjd.settlement": true, "pjd.documents": true,
    "reimburse.view": true, "reimburse.review": true,
    "reimburse.pay": true, "reimburse.documents": true,
    "reports.view": true, "audit.view": true, "bot.sync": true,
    "employees.view": true, "employees.create": true,
    "employees.update": true, "employees.delete": true,
    "admins.manage": true
  }'::jsonb)
on conflict (role) do nothing;

alter table public.role_access enable row level security;
create policy role_access_active_accounts_read on public.role_access
  for select to authenticated using (
    role = (select private.current_account_role())::text or
    (select private.current_account_role()) = 'super_admin'
  );
revoke all on public.role_access from public, anon, authenticated;
grant select on public.role_access to authenticated;

create or replace function private.role_has_access(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((a.permissions ->> p_permission)::boolean, false)
  from public.role_access a
  where a.role = (select private.current_account_role())::text
$$;
revoke all on function private.role_has_access(text) from public, anon;
grant execute on function private.role_has_access(text) to authenticated;

create or replace function public.can_access(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and private.role_has_access(p_permission)
$$;
revoke all on function public.can_access(text) from public, anon;
grant execute on function public.can_access(text) to authenticated;

create or replace function public.set_role_access(p_role text, p_permissions jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_allowed constant text[] := array[
    'overview.view','pjd.view','pjd.review','pjd.settlement','pjd.documents',
    'reimburse.view','reimburse.review','reimburse.pay','reimburse.documents',
    'reports.view','audit.view','bot.sync','employees.view','employees.create',
    'employees.update','employees.delete','admins.manage'
  ];
  v_key text;
begin
  if auth.uid() is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('finance','super_admin') or jsonb_typeof(p_permissions) is distinct from 'object' then
    raise exception 'Pengaturan role tidak valid' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_permissions) loop
    if not (v_key = any(v_allowed)) or jsonb_typeof(p_permissions -> v_key) is distinct from 'boolean' then
      raise exception 'Izin tidak dikenal atau nilainya bukan boolean' using errcode = '22023';
    end if;
  end loop;
  if exists (select 1 from unnest(v_allowed) as allowed(key) where jsonb_typeof(p_permissions -> allowed.key) is distinct from 'boolean') then
    raise exception 'Semua izin wajib memiliki nilai boolean' using errcode = '22023';
  end if;
  if coalesce((p_permissions ->> 'employees.create')::boolean, false)
     or coalesce((p_permissions ->> 'employees.update')::boolean, false)
     or coalesce((p_permissions ->> 'employees.delete')::boolean, false) then
    if not coalesce((p_permissions ->> 'employees.view')::boolean, false) then
      raise exception 'Akses lihat karyawan harus aktif selama izin perubahan karyawan aktif' using errcode = '22023';
    end if;
  end if;
  if p_role = 'finance' then p_permissions := p_permissions || '{"admins.manage": false}'::jsonb; end if;
  if p_role = 'super_admin' then
    p_permissions := p_permissions || '{"admins.manage": true}'::jsonb;
  end if;
  if not coalesce((p_permissions ->> 'pjd.view')::boolean, false) and (
    coalesce((p_permissions ->> 'pjd.review')::boolean, false) or
    coalesce((p_permissions ->> 'pjd.settlement')::boolean, false) or
    coalesce((p_permissions ->> 'pjd.documents')::boolean, false)
  ) then raise exception 'Akses lihat PJD harus aktif selama izin PJD lain aktif' using errcode = '22023'; end if;
  if not coalesce((p_permissions ->> 'reimburse.view')::boolean, false) and (
    coalesce((p_permissions ->> 'reimburse.review')::boolean, false) or
    coalesce((p_permissions ->> 'reimburse.pay')::boolean, false) or
    coalesce((p_permissions ->> 'reimburse.documents')::boolean, false)
  ) then raise exception 'Akses lihat reimburse harus aktif selama izin reimburse lain aktif' using errcode = '22023'; end if;
  if not coalesce((p_permissions ->> 'bot.sync')::boolean, false) and (
    coalesce((p_permissions ->> 'employees.create')::boolean, false) or
    coalesce((p_permissions ->> 'employees.update')::boolean, false) or
    coalesce((p_permissions ->> 'employees.delete')::boolean, false) or
    coalesce((p_permissions ->> 'pjd.review')::boolean, false) or
    coalesce((p_permissions ->> 'pjd.settlement')::boolean, false) or
    coalesce((p_permissions ->> 'reimburse.review')::boolean, false) or
    coalesce((p_permissions ->> 'reimburse.pay')::boolean, false)
  ) then raise exception 'Sinkronisasi bot harus aktif agar hasil perubahan dapat diperbarui di dashboard' using errcode = '22023'; end if;
  insert into public.role_access(role, permissions, updated_at, updated_by)
    values (p_role, p_permissions, now(), auth.uid())
  on conflict (role) do update set permissions = excluded.permissions,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;
revoke all on function public.set_role_access(text,jsonb) from public, anon;
grant execute on function public.set_role_access(text,jsonb) to authenticated;

drop policy if exists employees_read on public.employees;
create policy employees_read on public.employees for select to authenticated using (
  id = (select private.current_employee_id()) or
  (select private.role_has_access('employees.view')) or
  (select private.role_has_access('pjd.view')) or
  (select private.role_has_access('reimburse.view'))
);

drop policy if exists trips_read on public.trips;
create policy trips_read on public.trips for select to authenticated using (
  (select private.role_has_access('pjd.view'))
);

drop policy if exists employee_events_finance_read on public.employee_events;
create policy employee_events_finance_read on public.employee_events for select to authenticated using (
  (select private.role_has_access('employees.view'))
);

drop policy if exists bot_api_records_finance_read on public.bot_api_records;
create policy bot_api_records_role_read on public.bot_api_records for select to authenticated using (
  (entity = 'trip' and (select private.role_has_access('pjd.view'))) or
  (entity = 'receipt' and (select private.role_has_access('reimburse.view'))) or
  (entity = 'user' and (select private.role_has_access('employees.view'))) or
  (entity = 'trip_audit' and (select private.role_has_access('pjd.view')) and (select private.role_has_access('audit.view'))) or
  (entity = 'receipt_audit' and (select private.role_has_access('reimburse.view')) and (select private.role_has_access('audit.view'))) or
  (entity = 'summary' and (select private.role_has_access('overview.view')) and
    (select private.role_has_access('pjd.view')) and (select private.role_has_access('reimburse.view')))
);

drop policy if exists bot_api_files_finance_read on storage.objects;
create policy bot_api_files_configured_read on storage.objects for select to authenticated using (
  bucket_id = 'pjd-evidence' and name like 'bot/%' and (
    (name like 'bot/trips/%' and (select private.role_has_access('pjd.documents'))) or
    (name like 'bot/receipts/%' and (select private.role_has_access('reimburse.documents')))
  )
);

drop policy if exists evidence_objects_read on storage.objects;
create policy evidence_objects_read on storage.objects for select to authenticated using (
  bucket_id = 'pjd-evidence' and name not like 'bot/%' and exists (
    select 1 from public.trip_evidence e where e.storage_path = storage.objects.name
  ) and (select private.role_has_access('pjd.documents'))
);

drop policy if exists audit_read on public.trip_audit;
create policy audit_read on public.trip_audit for select to authenticated using (
  (select private.role_has_access('pjd.view')) and (select private.role_has_access('audit.view'))
);

-- Drive/API file links must never bypass the per-role Storage download permission.
create or replace function private.strip_bot_file_urls(p_value jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  case jsonb_typeof(p_value)
    when 'object' then
      return (select coalesce(jsonb_object_agg(entry.key, private.strip_bot_file_urls(entry.value)), '{}'::jsonb)
        from jsonb_each(p_value) as entry(key, value)
        where lower(entry.key) <> 'url' and right(lower(entry.key), 4) <> '_url');
    when 'array' then
      return (select coalesce(jsonb_agg(private.strip_bot_file_urls(item.value)), '[]'::jsonb)
        from jsonb_array_elements(p_value) as item(value));
    when 'string' then
      return to_jsonb(regexp_replace(p_value #>> '{}', 'https?://drive[.]google[.]com/[^[:space:]"<>]+', '[tautan Drive disimpan sebagai cadangan]', 'gi'));
    else
      return p_value;
  end case;
end;
$$;
revoke all on function private.strip_bot_file_urls(jsonb) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.strip_bot_file_urls(jsonb) to service_role;
create or replace function private.sanitize_bot_api_record_links()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.payload := private.strip_bot_file_urls(new.payload);
  return new;
end;
$$;
revoke all on function private.sanitize_bot_api_record_links() from public, anon, authenticated;
drop trigger if exists sanitize_bot_api_record_links on public.bot_api_records;
create trigger sanitize_bot_api_record_links before insert or update of payload on public.bot_api_records
  for each row execute function private.sanitize_bot_api_record_links();
update public.bot_api_records set payload = private.strip_bot_file_urls(payload)
  where payload::text ~* 'drive[.]google[.]com|"[a-z_]*_url"';

create or replace function public.register_employee(
  p_name text, p_wa_number text, p_position text, p_department text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(709261102);
  v_actor := private.current_employee_id();
  if v_actor is null or not private.role_has_access('employees.create') then
    raise exception 'Akses menambahkan karyawan tidak tersedia untuk role ini' using errcode = '42501';
  end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 80 or
     p_position is null or pg_catalog.char_length(pg_catalog.btrim(p_position)) not between 1 and 80 or
     p_wa_number is null or p_wa_number !~ '^[1-9][0-9]{7,14}$' or
     (p_department is not null and pg_catalog.char_length(pg_catalog.btrim(p_department)) > 80) then
    raise exception 'Data karyawan tidak valid' using errcode = '22023';
  end if;
  insert into public.employees(name, wa_number, position, department, role)
    values (pg_catalog.btrim(p_name), p_wa_number, pg_catalog.btrim(p_position), nullif(pg_catalog.btrim(p_department), ''), 'staff') returning id into v_id;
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
  if v_actor is null or not private.role_has_access('employees.delete') then
    raise exception 'Akses menghapus karyawan tidak tersedia untuk role ini' using errcode = '42501';
  end if;
  if p_employee_id = v_actor then raise exception 'Tidak dapat menghapus karyawan sendiri' using errcode = '22023'; end if;
  update public.employees set active = false where id = p_employee_id and active returning id into v_changed;
  if v_changed is null then raise exception 'Karyawan tidak ditemukan atau sudah tidak aktif' using errcode = '22023'; end if;
  insert into public.employee_events(employee_id, actor_id, action) values (v_changed, v_actor, 'deactivated');
end;
$$;

create or replace function public.update_employee_profile_details(p_employee_id uuid, p_position text, p_department text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.role_has_access('employees.update') then
    raise exception 'Akses mengubah karyawan tidak tersedia untuk role ini' using errcode = '42501';
  end if;
  if p_position is null or pg_catalog.char_length(pg_catalog.btrim(p_position)) not between 1 and 80 or
     (p_department is not null and pg_catalog.char_length(pg_catalog.btrim(p_department)) > 80) then
    raise exception 'Jabatan atau departemen tidak valid' using errcode = '22023';
  end if;
  update public.employees set position = pg_catalog.btrim(p_position), department = nullif(pg_catalog.btrim(p_department), '')
    where id = p_employee_id and active;
  if not found then raise exception 'Karyawan aktif tidak ditemukan' using errcode = 'P0002'; end if;
end;
$$;

-- All web employee writes go through bot-data-write so the bot DB remains primary.
revoke all on function public.register_employee(text,text,text,text) from authenticated;
revoke all on function public.deactivate_employee(uuid) from authenticated;
revoke all on function public.update_employee_profile_details(uuid,text,text) from authenticated;

commit;
