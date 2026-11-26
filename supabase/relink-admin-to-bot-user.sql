-- Hubungkan akun Finance/Super Admin ke identitas nyata yang sudah tersinkron
-- dari API bot. Ganti dua placeholder sebelum menjalankan.
-- Jalankan cleanup-dev-seed.sql setelah script ini berhasil.
begin;

do $$
declare
  v_email text := 'alvinrikardo6@gmail.com';
  v_wa_number text := '6281993218599';
  v_auth_user_id uuid;
  v_account_role text;
  v_bot_user jsonb;
  v_bot_role text;
  v_employee_id uuid;
  v_name text;
  v_position text;
  v_department text;
begin
  if v_wa_number !~ '^62[0-9]{8,13}$' then
    raise exception 'Nomor WhatsApp harus format 62... tanpa spasi atau tanda baca.';
  end if;

  select a.auth_user_id, a.role::text
    into v_auth_user_id, v_account_role
  from public.admin_accounts a
  where lower(a.email) = lower(v_email) and a.active;
  if v_auth_user_id is null then
    raise exception 'Akun web aktif tidak ditemukan untuk email tersebut.';
  end if;

  select r.payload into v_bot_user
  from public.bot_api_records r
  where r.entity = 'user' and r.external_id = v_wa_number;
  if v_bot_user is null then
    raise exception 'Nomor tersebut belum ada pada mirror bot. Jalankan Sinkronkan bot dan pilih nomor dari daftar karyawan bot.';
  end if;

  v_bot_role := lower(coalesce(nullif(v_bot_user ->> 'role', ''), 'staff'));
  if v_account_role = 'finance' and v_bot_role <> 'finance' then
    raise exception 'Akun Finance web harus ditautkan ke user bot dengan role Finance.';
  end if;
  if v_bot_role not in ('staff', 'finance', 'direktur') then
    raise exception 'Role user bot tidak didukung sebagai identitas akun web.';
  end if;

  v_name := nullif(btrim(v_bot_user ->> 'name'), '');
  v_position := coalesce(nullif(btrim(v_bot_user ->> 'position'), ''), 'Belum tersedia');
  v_department := nullif(btrim(v_bot_user ->> 'department'), '');
  if v_name is null then
    raise exception 'Data user bot tidak memiliki nama; sinkronkan API bot terbaru.';
  end if;

  select e.id into v_employee_id
  from public.employees e
  where e.wa_number = v_wa_number;

  if v_employee_id is null then
    insert into public.employees (wa_number, name, position, department, role, active)
    values (v_wa_number, v_name, v_position, v_department, v_bot_role, true)
    returning id into v_employee_id;
  else
    update public.employees
    set name = v_name,
        position = v_position,
        department = coalesce(v_department, department),
        role = v_bot_role,
        active = true
    where id = v_employee_id;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.employee_id = v_employee_id and p.auth_user_id <> v_auth_user_id
  ) then
    raise exception 'Identitas bot tersebut sudah ditautkan ke akun web lain.';
  end if;

  update public.profiles
  set employee_id = v_employee_id, active = true
  where auth_user_id = v_auth_user_id;
  if not found then
    raise exception 'Profil akun tidak ditemukan. Jangan lanjutkan cleanup sebelum akun memiliki profil.';
  end if;
end;
$$;

commit;
