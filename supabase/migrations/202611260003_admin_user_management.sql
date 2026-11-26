-- Allow an active Super Admin to reassign or remove other dashboard users.
begin;

create or replace function public.set_admin_account_role(
  p_auth_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_current_role public.account_role;
begin
  if v_actor is null or private.current_account_role() is distinct from 'super_admin' then
    raise exception 'Akses hanya untuk Super Admin aktif' using errcode = '42501';
  end if;
  if p_auth_user_id is null or p_auth_user_id = v_actor then
    raise exception 'Role akun sendiri tidak dapat diubah' using errcode = '22023';
  end if;
  if p_role not in ('finance', 'super_admin') then
    raise exception 'Role tujuan tidak valid' using errcode = '22023';
  end if;

  select a.role into v_current_role
  from public.admin_accounts a
  where a.auth_user_id = p_auth_user_id
  for update;
  if not found then
    raise exception 'Akun tidak ditemukan' using errcode = 'P0002';
  end if;

  if v_current_role::text = 'super_admin' and p_role = 'finance' and exists (
    select 1 from public.admin_accounts a
    where a.role::text = 'super_admin' and a.active and a.auth_user_id <> p_auth_user_id
  ) is false then
    raise exception 'Aktifkan Super Admin pengganti sebelum menurunkan akun Super Admin terakhir' using errcode = '22023';
  end if;

  update public.admin_accounts
  set role = p_role::public.account_role, updated_at = now()
  where auth_user_id = p_auth_user_id;
end;
$$;
revoke all on function public.set_admin_account_role(uuid, text) from public, anon;
grant execute on function public.set_admin_account_role(uuid, text) to authenticated;

commit;
