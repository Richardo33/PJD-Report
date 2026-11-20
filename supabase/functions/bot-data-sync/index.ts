import { createClient } from 'npm:@supabase/supabase-js@2';
import { resolveSupabaseKey } from '../_shared/keys.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const PAGE_SIZE = 25;
const MAX_PARALLEL = 4;
type JsonRecord = Record<string, unknown>;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function payloadData(value: unknown): unknown {
  return value && typeof value === 'object' && 'data' in value
    ? (value as { data: unknown }).data
    : value;
}

function rowsFrom(value: unknown): JsonRecord[] {
  const data = payloadData(value);
  return Array.isArray(data)
    ? data.filter((item): item is JsonRecord => !!item && typeof item === 'object')
    : [];
}

function objectFrom(value: unknown): JsonRecord | null {
  const data = payloadData(value);
  return data && typeof data === 'object' && !Array.isArray(data)
    ? data as JsonRecord
    : null;
}

function sourceTime(row: JsonRecord) {
  for (const field of ['updated_at', 'decided_at', 'created_at', 'registered_at', 'ts']) {
    if (typeof row[field] === 'string') return row[field] as string;
  }
  return null;
}

function maxTime(rows: JsonRecord[]) {
  return rows.map(sourceTime).filter((value): value is string => !!value).sort().at(-1) ?? null;
}

async function mapLimit<T, U>(items: T[], limit: number, mapper: (item: T) => Promise<U>) {
  const output = new Array<U>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      output[index] = await mapper(items[index]);
    }
  }));
  return output;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method tidak didukung.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = resolveSupabaseKey(Deno.env.get('SUPABASE_ANON_KEY'), Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const serviceRoleKey = resolveSupabaseKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), Deno.env.get('SUPABASE_SECRET_KEYS'));
  const botBaseUrl = Deno.env.get('BOT_API_BASE_URL')?.replace(/\/+$/, '');
  const botApiKey = Deno.env.get('BOT_API_KEY');
  const authorization = request.headers.get('Authorization');
  const missing = [
    !supabaseUrl && 'SUPABASE_URL',
    !anonKey && 'SUPABASE_ANON_KEY atau SUPABASE_PUBLISHABLE_KEYS',
    !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY atau SUPABASE_SECRET_KEYS',
    !botBaseUrl && 'BOT_API_BASE_URL',
    !botApiKey && 'BOT_API_KEY',
  ].filter((item): item is string => !!item);
  if (missing.length) return json({ error: `Konfigurasi sinkronisasi belum lengkap: ${missing.join(', ')}.` }, 503);
  if (!authorization) return json({ error: 'Sesi login tidak terkirim ke Edge Function. Keluar lalu masuk kembali.' }, 401);
  if (!/^https:\/\//i.test(botBaseUrl)) return json({ error: 'URL API bot harus menggunakan HTTPS.' }, 503);

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: identity, error: identityError } = await caller.auth.getUser();
  if (identityError || !identity.user) return json({ error: 'Sesi tidak valid.' }, 401);
  const { data: account, error: accountError } = await caller
    .from('admin_accounts').select('role,active').eq('auth_user_id', identity.user.id).maybeSingle();
  if (accountError || !account?.active || !['finance', 'super_admin'].includes(account.role)) {
    return json({ error: 'Akses sinkronisasi hanya untuk akun Finance aktif.' }, 403);
  }

  let month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(new Date());
  try {
    const body = await request.json().catch(() => ({})) as { month?: unknown };
    if (typeof body.month === 'string') month = body.month;
  } catch { /* Use the current month when the request has no body. */ }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Periode tidak valid.' }, 400);

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  async function botGet(path: string, query?: URLSearchParams): Promise<unknown> {
    const suffix = query?.size ? `?${query.toString()}` : '';
    const response = await fetch(`${botBaseUrl}/api/v1${path}${suffix}`, {
      headers: { 'X-API-Key': botApiKey!, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`API bot merespons HTTP ${response.status}.`);
    return await response.json();
  }

  const synced: Record<string, { saved: number; hasMore: boolean; page: number }> = {};
  async function syncPage(resource: 'receipts' | 'trips' | 'users') {
    const entity = resource === 'receipts' ? 'receipt' : resource === 'trips' ? 'trip' : 'user';
    const { data: stateRow, error: stateError } = await service
      .from('bot_api_sync_state').select('*').eq('resource', resource).maybeSingle();
    if (stateError) throw new Error('Status sinkronisasi Supabase tidak dapat dibaca.');
    const page = stateRow?.next_page ?? 1;
    const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (stateRow?.cursor) query.set('since', stateRow.cursor);
    const response = await botGet(`/${resource}`, query);
    const items = rowsFrom(response);
    const meta = response && typeof response === 'object' && 'meta' in response
      ? (response as { meta?: { total?: number; page?: number } }).meta
      : undefined;
    if (!Array.isArray(payloadData(response))) throw new Error(`Format respons ${resource} tidak valid.`);

    const expanded = resource === 'trips'
      ? await mapLimit(items, MAX_PARALLEL, async (item) => {
        const id = typeof item.id === 'string' ? item.id : '';
        if (!id) throw new Error('API bot mengembalikan PJD tanpa ID.');
        const [detail, auditResponse] = await Promise.all([
          botGet(`/trips/${encodeURIComponent(id)}`),
          botGet(`/trips/${encodeURIComponent(id)}/audit`),
        ]);
        const detailRow = objectFrom(detail);
        if (!detailRow) throw new Error(`Detail PJD ${id} tidak valid.`);
        const audits = rowsFrom(auditResponse).map((audit) => ({ ...audit, trip_id: id }));
        return { item: detailRow, audits };
      })
      : resource === 'receipts'
        ? await mapLimit(items, MAX_PARALLEL, async (item) => {
          const id = typeof item.id === 'string' ? item.id : '';
          if (!id) throw new Error('API bot mengembalikan reimburse tanpa ID.');
          const auditResponse = await botGet(`/receipts/${encodeURIComponent(id)}/audit`);
          return { item, audits: rowsFrom(auditResponse).map((audit) => ({ ...audit, receipt_id: id })) };
        })
        : items.map((item) => ({ item, audits: [] as JsonRecord[] }));

    const records: { entity: string; external_id: string; payload: JsonRecord; source_updated_at: string | null }[] = [];
    const cursorRows = [...items];
    for (const entry of expanded) {
      const externalId = resource === 'users' ? entry.item.wa_number : entry.item.id;
      if (typeof externalId !== 'string' || !externalId) continue;
      records.push({ entity, external_id: externalId, payload: entry.item, source_updated_at: sourceTime(entry.item) });
      cursorRows.push(entry.item);
      const auditEntity = resource === 'trips' ? 'trip_audit' : resource === 'receipts' ? 'receipt_audit' : null;
      if (auditEntity) for (const audit of entry.audits) {
        const auditId = [audit.ts, audit.actor, audit.action, externalId].map(String).join('|');
        records.push({ entity: auditEntity, external_id: auditId, payload: audit, source_updated_at: sourceTime(audit) });
      }
    }
    if (records.length) {
      const { error } = await service.from('bot_api_records').upsert(records, { onConflict: 'entity,external_id' });
      if (error) throw new Error(`Data ${resource} gagal disimpan ke Supabase.`);
    }

    const total = typeof meta?.total === 'number' ? meta.total : (page - 1) * PAGE_SIZE + items.length;
    const hasMore = page * PAGE_SIZE < total;
    const pendingCursor = page === 1 ? maxTime(cursorRows) : stateRow?.pending_cursor ?? null;
    const nextState = {
      resource,
      cursor: hasMore ? stateRow?.cursor ?? null : pendingCursor ?? stateRow?.cursor ?? null,
      pending_cursor: hasMore ? pendingCursor : null,
      next_page: hasMore ? page + 1 : 1,
      synced_at: new Date().toISOString(),
    };
    const { error: saveStateError } = await service.from('bot_api_sync_state').upsert(nextState, { onConflict: 'resource' });
    if (saveStateError) throw new Error(`Cursor ${resource} gagal disimpan.`);
    synced[resource] = { saved: records.filter((record) => record.entity === entity).length, hasMore, page };
  }

  try {
    await syncPage('receipts');
    await syncPage('trips');
    await syncPage('users');
    const summaryResponse = await botGet('/summary', new URLSearchParams({ month }));
    const summary = objectFrom(summaryResponse);
    if (!summary) throw new Error('Format respons ringkasan tidak valid.');
    const { error: summaryError } = await service.from('bot_api_records').upsert({
      entity: 'summary', external_id: month, payload: summary,
      source_updated_at: new Date().toISOString(),
    }, { onConflict: 'entity,external_id' });
    if (summaryError) throw new Error('Ringkasan gagal disimpan ke Supabase.');
    return json({ ok: true, month, synced, hasMore: Object.values(synced).some((item) => item.hasMore) });
  } catch (error) {
    // A partial batch is safe to retry because every mirror row is upserted by its bot ID.
    return json({ error: error instanceof Error ? error.message : 'Sinkronisasi bot gagal.' }, 502);
  }
});
