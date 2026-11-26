begin;

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]
where id = 'pjd-evidence';

drop policy if exists bot_api_files_finance_read on storage.objects;
create policy bot_api_files_finance_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'pjd-evidence'
    and name like 'bot/%'
    and (select private.current_account_role()) in ('finance', 'super_admin')
  );

commit;
