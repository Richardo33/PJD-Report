-- Pemeriksaan duplikasi yang hanya mengembalikan status kedua nilai yang dikirim.
-- Jalankan setelah 202611200003_unique_registration_and_employee_admin.sql.
begin;

create or replace function public.check_registration_duplicates(p_email text, p_wa_number text)
returns table(email_used boolean, whatsapp_used boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_email text; v_wa text;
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
      select 1 from public.registration_requests r where r.wa_number = v_wa
    ) or exists (
      select 1 from public.employees e where e.wa_number = v_wa
    );
end;
$$;
revoke all on function public.check_registration_duplicates(text,text) from public;
grant execute on function public.check_registration_duplicates(text,text) to anon, authenticated;

commit;
