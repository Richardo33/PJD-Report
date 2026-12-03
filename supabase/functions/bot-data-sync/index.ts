import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const PAGE_SIZE = 25;
const MAX_PARALLEL = 4;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const BOT_FILE_BUCKET = 'pjd-evidence';
const ALLOWED_FILE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
type JsonRecord = Record<string, unknown>;

function resolveSupabaseKey(legacyValue: string | undefined, keyMapValue: string | undefined) {
  if (legacyValue) return legacyValue;
  if (!keyMapValue) return undefined;
  try {
    const keys = JSON.parse(keyMapValue) as Record<string, unknown>;
    return typeof keys.default === 'string' ? keys.default : undefined;
  } catch {
    return undefined;
  }
}

function normalizeBotApiBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('BOT_API_BASE_URL harus berupa URL HTTPS tanpa kredensial atau query.');
  }

  const pathname = url.pathname
    .replace(/\/api\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  url.pathname = `${pathname}/api/v1`;
  return url.toString().replace(/\/$/, '');
}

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

function stripExternalFileLinks(value: JsonRecord): JsonRecord {
  const links = new Set(['url', 'download_url', 'drive_url', 'storage_url', 'photo_url', 'photo_download_url', 'bill_url', 'pdf_url', 'report_pdf_url']);
  const fallbackLinks = new Set(['drive_url', 'photo_url', 'bill_url']);
  const isDriveLink = (value: unknown) => {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(url.hostname.toLowerCase());
    } catch { return false; }
  };
  const clean = (item: unknown, key = ''): unknown => {
    if (Array.isArray(item)) return item.map((value) => clean(value));
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.entries(item as JsonRecord)
        .filter(([childKey, nested]) => {
          const normalized = childKey.toLowerCase();
          return fallbackLinks.has(normalized) && isDriveLink(nested)
            ? true
            : !links.has(normalized) && !normalized.endsWith('_url');
        })
        .map(([childKey, nested]) => [childKey, clean(nested, childKey.toLowerCase())]));
    }
    if (fallbackLinks.has(key) && isDriveLink(item)) return item;
    if (typeof item === 'string') return item.replace(/https?:\/\/drive\.google\.com\/[^\s"<>]+/gi, '[tautan Drive disimpan sebagai cadangan]');
    return item;
  };
  return clean(value) as JsonRecord;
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

function safePathPart(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}

function responseFilename(response: Response, fallback: string) {
  const disposition = response.headers.get('content-disposition') ?? '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const ordinary = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  let name = fallback;
  if (encoded) {
    try { name = decodeURIComponent(encoded); } catch { name = fallback; }
  } else if (ordinary) name = ordinary;
  return safePathPart(name.split(/[\\/]/).at(-1) ?? fallback);
}

function contentType(response: Response) {
  return (response.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
}

async function readLimitedBody(response: Response, limit: number) {
  if (!response.body) throw new Error('Isi file bot kosong.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('Ukuran file bot melebihi batas penyimpanan 10 MB.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method tidak didukung.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = resolveSupabaseKey(Deno.env.get('SUPABASE_ANON_KEY'), Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const serviceRoleKey = resolveSupabaseKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), Deno.env.get('SUPABASE_SECRET_KEYS'));
  const rawBotBaseUrl = Deno.env.get('BOT_API_BASE_URL');
  const botApiKey = Deno.env.get('BOT_API_KEY');
  const authorization = request.headers.get('Authorization');
  const missing = [
    !supabaseUrl && 'SUPABASE_URL',
    !anonKey && 'SUPABASE_ANON_KEY atau SUPABASE_PUBLISHABLE_KEYS',
    !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY atau SUPABASE_SECRET_KEYS',
    !rawBotBaseUrl && 'BOT_API_BASE_URL',
    !botApiKey && 'BOT_API_KEY',
  ].filter((item): item is string => !!item);
  if (missing.length) return json({ error: `Konfigurasi sinkronisasi belum lengkap: ${missing.join(', ')}.` }, 503);
  if (!authorization) return json({ error: 'Sesi login tidak terkirim ke Edge Function. Keluar lalu masuk kembali.' }, 401);
  let botBaseUrl: string;
  try {
    botBaseUrl = normalizeBotApiBaseUrl(rawBotBaseUrl!);
  } catch {
    return json({ error: 'BOT_API_BASE_URL harus berupa URL HTTPS yang valid.' }, 503);
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: identity, error: identityError } = await caller.auth.getUser();
  if (identityError || !identity.user) return json({ error: 'Sesi tidak valid.' }, 401);
  const { data: account, error: accountError } = await caller
    .from('admin_accounts').select('role,active').eq('auth_user_id', identity.user.id).maybeSingle();
  if (accountError || !account?.active || !['finance', 'super_admin'].includes(account.role)) return json({ error: 'Akun Finance aktif diperlukan.' }, 403);
  const { data: canSync, error: permissionError } = await caller.rpc('can_access', { p_permission: 'bot.sync' });
  if (permissionError || canSync !== true) return json({ error: 'Akses sinkronisasi tidak tersedia untuk role Anda.' }, 403);

  let month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(new Date());
  let refreshFiles = false;
  try {
    const body = await request.json().catch(() => ({})) as { month?: unknown; refresh_files?: unknown };
    if (typeof body.month === 'string') month = body.month;
    refreshFiles = body.refresh_files === true;
  } catch { /* Use the current month when the request has no body. */ }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Periode tidak valid.' }, 400);

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  async function botGet(path: string, query?: URLSearchParams): Promise<unknown> {
    const suffix = query?.size ? `?${query.toString()}` : '';
    const response = await fetch(`${botBaseUrl}${path}${suffix}`, {
      headers: { 'X-API-Key': botApiKey!, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
    if (!response.ok) {
      if (response.status === 503) {
        throw new Error('Layanan API bot sedang tidak tersedia (HTTP 503). Pastikan service API di server bot aktif, lalu coba sinkronkan lagi.');
      }
      throw new Error(`API bot merespons HTTP ${response.status}.`);
    }
    return await response.json();
  }

  async function storeBotFile(downloadUrl: string, folder: string, fallbackName: string) {
    let target: URL;
    try {
      const base = new URL(botBaseUrl);
      target = new URL(downloadUrl, `${base.origin}/`);
      const apiRoot = `${base.pathname.replace(/\/$/, '')}/`;
      if (target.origin !== base.origin || !target.pathname.startsWith(apiRoot)
        || target.username || target.password || target.hash) {
        throw new Error('URL file bot tidak valid.');
      }
    } catch {
      throw new Error('URL file bot tidak valid.');
    }
    const response = await fetch(target, {
      headers: { 'X-API-Key': botApiKey!, Accept: '*/*' },
      signal: AbortSignal.timeout(30_000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`File bot merespons HTTP ${response.status}.`);
    const mime = contentType(response);
    if (!ALLOWED_FILE_MIMES.has(mime)) throw new Error(`Jenis file bot tidak didukung (${mime || 'tidak diketahui'}).`);
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > MAX_FILE_BYTES) throw new Error('Ukuran file bot melebihi batas penyimpanan 10 MB.');
    const bytes = await readLimitedBody(response, MAX_FILE_BYTES);
    const filename = responseFilename(response, fallbackName);
    const storagePath = `${folder}/${filename}`;
    const { error } = await service.storage.from(BOT_FILE_BUCKET).upload(storagePath, bytes, {
      contentType: mime,
      upsert: true,
      cacheControl: '3600',
    });
    if (error) throw new Error('File bot gagal disimpan ke Supabase Storage.');
    return { storage_path: storagePath, filename, mime };
  }

  async function mirrorApiFile(
    metadata: JsonRecord,
    downloadField: string,
    folder: string,
    fallbackName: string,
  ) {
    const downloadUrl = typeof metadata[downloadField] === 'string' ? metadata[downloadField] as string : '';
    if (!downloadUrl) throw new Error('URL unduh file tidak tersedia di respons API bot.');
    return { ...metadata, ...await storeBotFile(downloadUrl, folder, fallbackName) };
  }

  async function mirrorTripFiles(trip: JsonRecord, tripId: string, previous: JsonRecord = {}) {
    const tasks: (() => Promise<void>)[] = [];
    const warnings: string[] = [];
    const documents = trip.documents && typeof trip.documents === 'object' && !Array.isArray(trip.documents)
      ? trip.documents as JsonRecord
      : null;
    const previousDocuments = previous.documents && typeof previous.documents === 'object' && !Array.isArray(previous.documents)
      ? previous.documents as JsonRecord
      : {};
    if (documents) {
      for (const kind of ['f16', 'f17', 'f18']) {
        const doc = documents[kind];
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) continue;
        const metadata = doc as JsonRecord;
        if (metadata.available !== true) continue;
        const previousDoc = previousDocuments[kind] && typeof previousDocuments[kind] === 'object'
          ? previousDocuments[kind] as JsonRecord
          : null;
        if (typeof previousDoc?.storage_path === 'string' && previousDoc.storage_path) {
          documents[kind] = { ...metadata, storage_path: previousDoc.storage_path, filename: previousDoc.filename, mime: previousDoc.mime };
          continue;
        }
        tasks.push(async () => {
          try {
            documents[kind] = await mirrorApiFile(
              metadata,
              'download_url',
              `bot/trips/${safePathPart(tripId)}/documents/${kind}`,
              `${tripId}-${kind}`,
            );
          } catch (error) {
            const message = error instanceof Error ? error.message : 'File gagal disalin ke Storage.';
            metadata.mirror_error = message;
            warnings.push(`${tripId} ${kind.toUpperCase()}: ${message}`);
          }
        });
      }
    }
    if (Array.isArray(trip.realizations)) {
      const previousRealizations = Array.isArray(previous.realizations) ? previous.realizations as JsonRecord[] : [];
      for (const value of trip.realizations) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        const realization = value as JsonRecord;
        const evidence = realization.evidence;
        if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) continue;
        const metadata = evidence as JsonRecord;
        const oldRealization = previousRealizations.find((entry) => String(entry.id ?? '') === String(realization.id ?? ''));
        const oldEvidence = oldRealization?.evidence && typeof oldRealization.evidence === 'object'
          ? oldRealization.evidence as JsonRecord
          : null;
        if (typeof oldEvidence?.storage_path === 'string' && oldEvidence.storage_path) {
          realization.evidence = { ...metadata, storage_path: oldEvidence.storage_path, filename: oldEvidence.filename, mime: oldEvidence.mime };
          continue;
        }
        tasks.push(async () => {
          try {
            realization.evidence = await mirrorApiFile(
              metadata,
              'download_url',
              `bot/trips/${safePathPart(tripId)}/realizations/${safePathPart(String(realization.id ?? 'evidence'))}`,
              `${tripId}-evidence`,
            );
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Bukti gagal disalin ke Storage.';
            metadata.mirror_error = message;
            warnings.push(`${tripId} bukti realisasi: ${message}`);
          }
        });
      }
    }
    if (Array.isArray(trip.linked_receipt_files)) {
      const previousFiles = Array.isArray(previous.linked_receipt_files) ? previous.linked_receipt_files as JsonRecord[] : [];
      for (const value of trip.linked_receipt_files) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        const file = value as JsonRecord;
        if (typeof file.download_url !== 'string' || !file.download_url) continue;
        const receiptId = typeof file.receipt_id === 'string' ? file.receipt_id : tripId;
        const oldFile = previousFiles.find((entry) => String(entry.receipt_id ?? '') === receiptId);
        if (typeof oldFile?.storage_path === 'string' && oldFile.storage_path) {
          Object.assign(file, { storage_path: oldFile.storage_path, filename: oldFile.filename, mime: oldFile.mime });
          continue;
        }
        tasks.push(async () => {
          try {
            Object.assign(file, await mirrorApiFile(
              file,
              'download_url',
              `bot/receipts/${safePathPart(receiptId)}/photo`,
              `${receiptId}-photo`,
            ));
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Foto struk gagal disalin ke Storage.';
            file.mirror_error = message;
            warnings.push(`${receiptId} foto struk: ${message}`);
          }
        });
      }
    }
    await mapLimit(tasks, MAX_PARALLEL, async (task) => task());
    return warnings;
  }

  async function mirrorReceiptFile(receipt: JsonRecord, previous: JsonRecord = {}) {
    if (typeof receipt.photo_download_url !== 'string' || !receipt.photo_download_url) return receipt;
    if (typeof previous.photo_storage_path === 'string' && previous.photo_storage_path) {
      return { ...receipt, photo_storage_path: previous.photo_storage_path, photo_filename: previous.photo_filename, photo_mime: previous.photo_mime };
    }
    const id = typeof receipt.id === 'string' ? receipt.id : 'receipt';
    try {
      const file = await storeBotFile(
        receipt.photo_download_url,
        `bot/receipts/${safePathPart(id)}/photo`,
        `${id}-photo`,
      );
      return {
        ...receipt,
        photo_storage_path: file.storage_path,
        photo_filename: file.filename,
        photo_mime: file.mime,
      };
    } catch (error) {
      return {
        ...receipt,
        photo_mirror_error: error instanceof Error ? error.message : 'Foto struk gagal disalin ke Storage.',
      };
    }
  }

  const synced: Record<string, { saved: number; hasMore: boolean; page: number }> = {};
  const fileWarnings: string[] = [];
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
        const [detail, auditResponse, previousResult] = await Promise.all([
          botGet(`/trips/${encodeURIComponent(id)}`),
          botGet(`/trips/${encodeURIComponent(id)}/audit`),
          service.from('bot_api_records').select('payload').eq('entity', 'trip').eq('external_id', id).maybeSingle(),
        ]);
        if (previousResult.error) throw new Error(`Data mirror PJD ${id} tidak dapat dibaca.`);
        const detailRow = objectFrom(detail);
        if (!detailRow) throw new Error(`Detail PJD ${id} tidak valid.`);
        const warnings = await mirrorTripFiles(detailRow, id, previousResult.data?.payload ?? {});
        const audits = rowsFrom(auditResponse).map((audit) => ({ ...audit, trip_id: id }));
        return { item: detailRow, audits, warnings };
      })
      : resource === 'receipts'
        ? await mapLimit(items, MAX_PARALLEL, async (item) => {
          const id = typeof item.id === 'string' ? item.id : '';
          if (!id) throw new Error('API bot mengembalikan reimburse tanpa ID.');
          const [auditResponse, previousResult] = await Promise.all([
            botGet(`/receipts/${encodeURIComponent(id)}/audit`),
            service.from('bot_api_records').select('payload').eq('entity', 'receipt').eq('external_id', id).maybeSingle(),
          ]);
          if (previousResult.error) throw new Error(`Data mirror reimburse ${id} tidak dapat dibaca.`);
          const mirroredReceipt = await mirrorReceiptFile(item, previousResult.data?.payload ?? {});
          const warnings = typeof mirroredReceipt.photo_mirror_error === 'string'
            ? [`${id} foto struk: ${mirroredReceipt.photo_mirror_error}`]
            : [];
          return { item: mirroredReceipt, audits: rowsFrom(auditResponse).map((audit) => ({ ...audit, receipt_id: id })), warnings };
        })
        : items.map((item) => ({ item, audits: [] as JsonRecord[], warnings: [] as string[] }));

    const records: { entity: string; external_id: string; payload: JsonRecord; source_updated_at: string | null }[] = [];
    for (const entry of expanded) fileWarnings.push(...entry.warnings);
    const cursorRows = [...items];
    for (const entry of expanded) {
      const externalId = resource === 'users' ? entry.item.wa_number : entry.item.id;
      if (typeof externalId !== 'string' || !externalId) continue;
      records.push({ entity, external_id: externalId, payload: stripExternalFileLinks(entry.item), source_updated_at: sourceTime(entry.item) });
      cursorRows.push(entry.item);
      const auditEntity = resource === 'trips' ? 'trip_audit' : resource === 'receipts' ? 'receipt_audit' : null;
      if (auditEntity) for (const audit of entry.audits) {
        const auditId = [audit.ts, audit.actor, audit.action, externalId].map(String).join('|');
        records.push({ entity: auditEntity, external_id: auditId, payload: stripExternalFileLinks(audit), source_updated_at: sourceTime(audit) });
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
    if (refreshFiles) {
      for (const resource of ['receipts', 'trips'] as const) {
        const { data: state, error } = await service.from('bot_api_sync_state').select('next_page').eq('resource', resource).maybeSingle();
        if (error) throw new Error(`Status sinkronisasi ${resource} tidak dapat dibaca.`);
        // Reset file scan only at its first page; later clicks continue the same sweep.
        if (!state || state.next_page === 1) {
          const { error: resetError } = await service.from('bot_api_sync_state').upsert({
            resource, cursor: null, pending_cursor: null, next_page: 1, synced_at: new Date().toISOString(),
          }, { onConflict: 'resource' });
          if (resetError) throw new Error(`Sinkronisasi ulang ${resource} belum dapat dimulai.`);
        }
      }
    }
    await syncPage('receipts');
    await syncPage('trips');
    await syncPage('users');
    const waitingFinanceResponse = await botGet('/trips', new URLSearchParams({
      status: 'Menunggu Finance', page: '1', limit: '1',
    }));
    const waitingFinanceBody = waitingFinanceResponse && typeof waitingFinanceResponse === 'object'
      ? waitingFinanceResponse as JsonRecord
      : {};
    const waitingFinanceMeta = waitingFinanceBody.meta && typeof waitingFinanceBody.meta === 'object'
      ? waitingFinanceBody.meta as JsonRecord
      : {};
    const waitingFinanceTotal = waitingFinanceMeta.total;
    if (typeof waitingFinanceTotal !== 'number' || !Number.isSafeInteger(waitingFinanceTotal) || waitingFinanceTotal < 0) {
      throw new Error('API bot tidak mengembalikan jumlah antrean Menunggu Finance.');
    }
    const summaryResponse = await botGet('/summary', new URLSearchParams({ month }));
    const summary = objectFrom(summaryResponse);
    if (!summary) throw new Error('Format respons ringkasan tidak valid.');
    const waitingSummary = summary.trips_waiting && typeof summary.trips_waiting === 'object'
      && !Array.isArray(summary.trips_waiting) ? summary.trips_waiting as JsonRecord : {};
    summary.trips_waiting = { ...waitingSummary, finance: waitingFinanceTotal };
    const { error: summaryError } = await service.from('bot_api_records').upsert({
      entity: 'summary', external_id: month, payload: summary,
      source_updated_at: new Date().toISOString(),
    }, { onConflict: 'entity,external_id' });
    if (summaryError) throw new Error('Ringkasan gagal disimpan ke Supabase.');
    return json({ ok: true, month, synced, hasMore: Object.values(synced).some((item) => item.hasMore), fileWarnings });
  } catch (error) {
    // A partial batch is safe to retry because every mirror row is upserted by its bot ID.
    return json({ error: error instanceof Error ? error.message : 'Sinkronisasi bot gagal.' }, 502);
  }
});
