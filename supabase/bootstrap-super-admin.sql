-- One-time bootstrap only. Replace the UUID below with the existing Auth user UUID.
-- Never identify the first Super Admin by email or by signup order.
begin;
do $$
declare
  v_auth_user_id uuid := 'aa007c49-edec-4e20-a8a7-4b5205390f71'::uuid;
begin
  if not exists (select 1 from auth.users where id = v_auth_user_id) then
    raise exception 'UUID tidak ditemukan di Authentication > Users';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.employees e on e.id = p.employee_id
    where p.auth_user_id = v_auth_user_id and p.active and e.active
  ) then
    raise exception 'Akun harus sudah terhubung ke profil dan karyawan aktif sebelum menjadi Super Admin';
  end if;
  insert into public.admin_accounts(auth_user_id, role, active, last_login_at, display_name, email)
    select v_auth_user_id, 'super_admin', true, au.last_sign_in_at, e.name, au.email
      from auth.users au
      join public.profiles p on p.auth_user_id = au.id
      join public.employees e on e.id = p.employee_id
     where au.id = v_auth_user_id
  on conflict (auth_user_id) do update
    set role = 'super_admin', active = true,
        last_login_at = (select last_sign_in_at from auth.users where id = v_auth_user_id),
        display_name = (select e.name from public.profiles p join public.employees e on e.id = p.employee_id where p.auth_user_id = v_auth_user_id),
        email = (select email from auth.users where id = v_auth_user_id),
        updated_at = now();
  update public.registration_requests
     set status = 'approved', decided_at = coalesce(decided_at, now()), decided_by = v_auth_user_id
   where auth_user_id = v_auth_user_id and status = 'pending';
end;
$$;
commit;
