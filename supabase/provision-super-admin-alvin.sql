-- Provision the invited Auth user as the primary Super Admin, linked to the
-- matching Bot API employee identity. Run only after the Auth user exists.
begin;

do $$
declare
  v_email constant text := 'alvinrikardo6@gmail.com';
  v_wa_number constant text := '6281993218599';
  v_auth_user_id uuid;
  v_auth_email text;
  v_bot_user jsonb;
  v_bot_role text;
  v_employee_id uuid;
  v_name text;
  v_position text;
  v_department text;
begin
  select u.id, u.email into v_auth_user_id, v_auth_email
  from auth.users u
  where lower(u.email) = lower(v_email);
  if v_auth_user_id is null then
    raise exception 'Akun Auth belum ada. Kirim undangan ke email Alvin terlebih dahulu.';
  end if;

  select r.payload into v_bot_user
  from public.bot_api_records r
  where r.entity = 'user' and r.external_id = v_wa_number;
  if v_bot_user is null then
    raise exception 'Identitas bot Alvin belum ada di mirror Supabase. Sinkronkan data bot lalu jalankan ulang.';
  end if;

  v_name := nullif(btrim(v_bot_user ->> 'name'), '');
  v_position := coalesce(nullif(btrim(v_bot_user ->> 'position'), ''), 'Belum tersedia');
  v_department := nullif(btrim(v_bot_user ->> 'department'), '');
  v_bot_role := lower(coalesce(nullif(v_bot_user ->> 'role', ''), 'staff'));
  if v_name is null or v_bot_role not in ('staff', 'finance', 'direktur', 'atasan') then
    raise exception 'Data identitas bot Alvin tidak lengkap atau rolenya tidak didukung.';
  end if;

  select e.id into v_employee_id
  from public.employees e
  where e.wa_number = v_wa_number;

  if v_employee_id is null then
    insert into public.employees (wa_number, name, position, department, role)
    values (v_wa_number, v_name, v_position, v_department, v_bot_role)
    returning id into v_employee_id;
  else
    update public.employees
    set name = v_name,
        position = v_position,
        department = coalesce(v_department, department),
        role = v_bot_role
    where id = v_employee_id;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.employee_id = v_employee_id and p.auth_user_id <> v_auth_user_id
  ) then
    raise exception 'Identitas bot Alvin sudah ditautkan ke akun Auth lain; tidak ada perubahan disimpan.';
  end if;

  insert into public.profiles (auth_user_id, employee_id, active)
  values (v_auth_user_id, v_employee_id, true)
  on conflict (auth_user_id) do update
    set employee_id = excluded.employee_id, active = true;

  insert into public.admin_accounts (auth_user_id, role, active, display_name, email)
  values (v_auth_user_id, 'super_admin', true, v_name, v_auth_email)
  on conflict (auth_user_id) do update
    set role = 'super_admin', active = true, display_name = excluded.display_name,
        email = excluded.email, updated_at = now();
end;
$$;

commit;
