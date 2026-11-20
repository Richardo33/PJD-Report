-- Read-only mirror of the bot API. Existing seeded rows remain in their current tables.
begin;

create table public.bot_api_records (
  entity text not null check (entity in ('receipt', 'trip', 'user', 'receipt_audit', 'trip_audit', 'summary')),
  external_id text not null,
  payload jsonb not null,
  source_updated_at text,
  synced_at timestamptz not null default now(),
  primary key (entity, external_id)
);

create index bot_api_records_entity_updated_idx
  on public.bot_api_records(entity, source_updated_at desc);
alter table public.bot_api_records enable row level security;
create policy bot_api_records_finance_read on public.bot_api_records
  for select to authenticated
  using ((select private.current_account_role()) in ('finance', 'super_admin'));
grant select on public.bot_api_records to authenticated;
revoke insert, update, delete on public.bot_api_records from public, anon, authenticated;
grant all on public.bot_api_records to service_role;

create table public.bot_api_sync_state (
  resource text primary key check (resource in ('receipts', 'trips', 'users')),
  cursor text,
  pending_cursor text,
  next_page integer not null default 1 check (next_page > 0),
  synced_at timestamptz not null default now()
);
alter table public.bot_api_sync_state enable row level security;
revoke all on public.bot_api_sync_state from public, anon, authenticated;
grant all on public.bot_api_sync_state to service_role;

commit;
