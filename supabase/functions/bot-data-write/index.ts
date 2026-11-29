import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
type Body = Record<string, unknown>;
type Operation = 'employee.create' | 'employee.update' | 'employee.delete' | 'pjd.decision' | 'pjd.settlement' | 'receipt.decision' | 'receipt.paid';

function normalizeBotApiBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('BOT_API_BASE_URL harus berupa URL HTTPS tanpa kredensial atau query.');
  }
  const pathname = url.pathname.replace(/\/api\/v1\/?$/i, '').replace(/\/+$/, '');
  url.pathname = `${pathname}/api/v1`;
  return url.toString().replace(/\/$/, '');
}

function resolveSupabaseKey(legacyValue: string | undefined, keyMapValue: string | undefined) {
  if (legacyValue) return legacyValue;
  if (!keyMapValue) return undefined;
  try {
    const parsed = JSON.parse(keyMapValue) as Record<string, unknown>;
    return typeof parsed.default === 'string' ? parsed.default : undefined;
  } catch { return undefined; }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function text(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function normalizeBotPhone(value: unknown) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  return /^62\d{8,13}$/.test(digits) ? digits : null;
}
function safeSegment(value: unknown) {
  const segment = text(value);
  if (!segment || segment.length > 100 || /[\u0000-\u001f/\\]/.test(segment)) throw new Error('ID tidak valid.');
  return encodeURIComponent(segment);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method tidak didukung.' }, 405);
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const botBase = Deno.env.get('BOT_API_BASE_URL');
  const botKey = Deno.env.get('BOT_API_KEY');
  const serviceKey = resolveSupabaseKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), Deno.env.get('SUPABASE_SECRET_KEYS'));
  const anonKey = resolveSupabaseKey(Deno.env.get('SUPABASE_ANON_KEY'), Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const authorization = request.headers.get('Authorization');
  if (!supabaseUrl || !botBase || !botKey || !serviceKey || !anonKey) return json({ error: 'Konfigurasi API tulis belum lengkap.' }, 503);
  if (!authorization) return json({ error: 'Sesi login tidak ditemukan.' }, 401);
  let baseUrl: string;
  try { baseUrl = normalizeBotApiBaseUrl(botBase); } catch { return json({ error: 'BOT_API_BASE_URL tidak valid.' }, 503); }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: identityError } = await caller.auth.getUser();
  if (identityError || !identity.user) return json({ error: 'Sesi login tidak valid.' }, 401);
  const { data: account } = await caller.from('admin_accounts').select('role,active').eq('auth_user_id', identity.user.id).maybeSingle();
  if (!account?.active || !['finance', 'super_admin'].includes(account.role)) return json({ error: 'Akun Finance aktif diperlukan.' }, 403);

  let body: Body;
  try { body = await request.json() as Body; } catch { return json({ error: 'Format request tidak valid.' }, 400); }
  const operation = body.operation as Operation;
  const permissionFor: Record<Operation, string> = {
    'employee.create': 'employees.create', 'employee.update': 'employees.update', 'employee.delete': 'employees.delete',
    'pjd.decision': 'pjd.review', 'pjd.settlement': 'pjd.settlement',
    'receipt.decision': 'reimburse.review', 'receipt.paid': 'reimburse.pay',
  };
  if (!(operation in permissionFor)) return json({ error: 'Operasi tidak dikenal.' }, 400);
  const { data: allowed, error: permissionError } = await caller.rpc('can_access', { p_permission: permissionFor[operation] });
  if (permissionError || allowed !== true) return json({ error: 'Akses untuk tindakan ini tidak tersedia pada role Anda.' }, 403);

  const { data: profile } = await caller.from('profiles').select('employee_id').eq('auth_user_id', identity.user.id).maybeSingle();
  if (!profile?.employee_id) return json({ error: 'Identitas karyawan akun tidak ditemukan.' }, 403);
  const { data: employee } = await service.from('employees').select('wa_number,active').eq('id', profile.employee_id).maybeSingle();
  if (!employee?.active || !employee.wa_number) return json({ error: 'Identitas WhatsApp akun tidak aktif.' }, 403);
  const actorNumber = normalizeBotPhone(employee.wa_number);
  if (!actorNumber) return json({ error: 'Nomor WhatsApp akun Finance belum valid. Perbarui nomor di data karyawan lalu sinkronkan kembali.' }, 403);

  let path = '';
  let method = 'POST';
  let payload: Body = {};
  let previousEmployeeWa = '';
  let nextEmployeeWa = '';
  let employeeIdForWaChange: string | null = null;
  let postWriteWarning = '';
  try {
    switch (operation) {
      case 'employee.create': {
        const name = text(body.name); const position = text(body.position); const wa = text(body.wa_number).replace(/[\s()+-]/g, '');
        const role = text(body.role) || 'staff'; const golongan = text(body.golongan);
        if (name.length < 1 || name.length > 80 || position.length < 1 || position.length > 80 || !/^[1-9]\d{7,14}$/.test(wa)
          || !['staff', 'finance', 'direktur'].includes(role) || (golongan && !['Staff', 'Manager', 'Direksi'].includes(golongan))) return json({ error: 'Nama, jabatan, role, golongan, atau nomor WhatsApp tidak valid.' }, 400);
        path = '/users'; payload = { name, position, wa_number: wa, role, ...(golongan ? { golongan } : {}) };
        break;
      }
      case 'employee.update': {
        const wa = safeSegment(body.wa_number); const name = text(body.name); const position = text(body.position);
        const role = text(body.role); const golongan = text(body.golongan);
        if (name.length < 1 || name.length > 80 || position.length < 1 || position.length > 80 || !['staff', 'finance', 'direktur'].includes(role) || (golongan && !['Staff', 'Manager', 'Direksi'].includes(golongan))) return json({ error: 'Data karyawan tidak valid.' }, 400);
        const requestedNewWa = text(body.new_wa_number);
        const newWa = requestedNewWa ? normalizeBotPhone(requestedNewWa) : '';
        if (requestedNewWa && (!newWa || newWa.length < 8 || newWa.length > 15)) return json({ error: 'Nomor WhatsApp baru tidak valid.' }, 400);
        if (newWa && newWa !== wa) {
          const { data: currentEmployee, error: currentError } = await service.from('employees').select('id').eq('wa_number', wa).maybeSingle();
          const { data: numberOwner, error: ownerError } = await service.from('employees').select('id').eq('wa_number', newWa).maybeSingle();
          if (currentError || ownerError) return json({ error: 'Identitas atau nomor WhatsApp belum dapat diverifikasi.' }, 502);
          if (numberOwner && numberOwner.id !== currentEmployee?.id) return json({ error: 'Nomor WhatsApp baru sudah terdaftar pada karyawan lain.' }, 409);
          employeeIdForWaChange = currentEmployee?.id ?? null;
          previousEmployeeWa = wa;
          nextEmployeeWa = newWa;
        }
        path = `/users/${wa}`; method = 'PATCH'; payload = { name, position, role, ...(golongan ? { golongan } : {}), ...(nextEmployeeWa ? { wa_number: nextEmployeeWa } : {}) };
        break;
      }
      case 'employee.delete':
        if (normalizeBotPhone(body.wa_number) === actorNumber) return json({ error: 'Anda tidak dapat menghapus identitas WhatsApp akun sendiri.' }, 400);
        path = `/users/${safeSegment(body.wa_number)}`; method = 'DELETE';
        break;
      case 'pjd.decision': {
        const id = safeSegment(body.id); const scope = text(body.scope); const action = text(body.action); const reason = text(body.reason);
        if (!['pengajuan', 'laporan', 'perpanjangan', 'hasil'].includes(scope) || !['approve', 'reject'].includes(action) || (action === 'reject' && !reason)) return json({ error: 'Keputusan atau alasan tidak valid.' }, 400);
        path = `/trips/${id}/decisions`; payload = { scope, action, ...(reason ? { reason } : {}) };
        break;
      }
      case 'pjd.settlement': {
        const id = safeSegment(body.id); const kind = text(body.kind); const amount = body.amount;
        if (!['PENCAIRAN', 'PELUNASAN'].includes(kind) || !Number.isSafeInteger(amount) || Number(amount) <= 0) return json({ error: 'Jenis atau nominal kasbon/pelunasan tidak valid.' }, 400);
        path = `/trips/${id}/kasbon`; payload = { kind, amount, note: text(body.note) };
        break;
      }
      case 'receipt.decision': {
        const id = safeSegment(body.id); const action = text(body.action); const reason = text(body.reason);
        if (!['approve', 'reject'].includes(action) || (action === 'reject' && !reason)) return json({ error: 'Keputusan atau alasan tidak valid.' }, 400);
        path = `/receipts/${id}/decisions`; payload = { action, ...(reason ? { reason } : {}) };
        break;
      }
      case 'receipt.paid':
        path = `/receipts/${safeSegment(body.id)}/paid`; payload = { note: text(body.note) };
        break;
    }
  } catch (error) { return json({ error: error instanceof Error ? error.message : 'Request tidak valid.' }, 400); }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'X-API-Key': botKey,
        'X-Actor': actorNumber,
        'X-Actor-Role': account.role,
        Accept: 'application/json',
        ...(method !== 'DELETE' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(method !== 'DELETE' ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } catch { return json({ error: 'API bot tidak dapat dihubungi.' }, 502); }
  const responseText = await response.text();
  let result: unknown = null;
  try { result = responseText ? JSON.parse(responseText) : null; } catch { result = { message: responseText.slice(0, 240) }; }
  if (!response.ok) {
    const errorBody = result && typeof result === 'object' ? result as Body : {};
    const nestedError = errorBody.error && typeof errorBody.error === 'object'
      ? errorBody.error as Body
      : null;
    const detail = typeof errorBody.error === 'string'
      ? errorBody.error
      : nestedError?.message ?? errorBody.message ?? errorBody.detail;
    const message = typeof detail === 'string' && detail.trim()
      ? detail.trim()
      : `API bot merespons HTTP ${response.status} tanpa rincian. Periksa log Edge Function bot-data-write dan pastikan versi Edge Function serta Web API bot terbaru sudah terpasang.`;
    const code = nestedError?.code ?? errorBody.code;
    if (operation === 'employee.delete' && code === 'user_has_references') {
      return json({
        error: 'Karyawan masih memiliki pengajuan PJD atau reimburse yang menunggu proses. Hubungi Finance untuk menyelesaikannya sebelum penghapusan.',
        code,
      }, response.status);
    }
    const botUserMissing = response.status === 404 &&
      (code === 'not_found' || (typeof detail === 'string' && /user .*tidak ditemukan/i.test(detail)));
    if (botUserMissing && (operation === 'employee.update' || operation === 'employee.delete')) {
      const targetWa = normalizeBotPhone(body.wa_number);
      if (!targetWa) return json({ error: 'Nomor WhatsApp karyawan tidak valid.' }, 400);
      const { data: localEmployee, error: localLookupError } = await service
        .from('employees').select('id,wa_number,active').eq('wa_number', targetWa).maybeSingle();
      if (localLookupError) return json({ error: 'Karyawan tidak ditemukan di bot dan data Supabase belum dapat diperiksa.' }, 502);
      if (!localEmployee?.active) return json({ error: message, ...(typeof code === 'string' ? { code } : {}) }, response.status);

      if (operation === 'employee.update') {
        const newWa = nextEmployeeWa || targetWa;
        if (newWa !== targetWa) {
          const [{ data: numberOwner, error: ownerError }, { data: registrationConflict, error: registrationError }] = await Promise.all([
            service.from('employees').select('id').eq('wa_number', newWa).maybeSingle(),
            service.from('registration_requests').select('auth_user_id').eq('wa_number', newWa).limit(1),
          ]);
          if (ownerError || registrationError) return json({ error: 'Nomor WhatsApp baru belum dapat diverifikasi.' }, 502);
          if ((numberOwner && numberOwner.id !== localEmployee.id) || registrationConflict?.length) {
            return json({ error: 'Nomor WhatsApp baru sudah terdaftar pada karyawan atau permintaan akun lain.' }, 409);
          }
        }
        const { error: localUpdateError } = await service.from('employees').update({
          name: text(body.name), position: text(body.position), role: text(body.role), wa_number: newWa,
        }).eq('id', localEmployee.id).eq('active', true);
        if (localUpdateError) return json({ error: 'Data tidak dapat diperbarui di Supabase.' }, 502);
        const { error: staleMirrorError } = await service.from('bot_api_records')
          .delete().eq('entity', 'user').eq('external_id', targetWa);
        return json({ ok: true, operation, data: { source: 'supabase', wa_number: newWa },
          ...(staleMirrorError ? { warning: 'Data Supabase tersimpan, tetapi mirror lama belum dibersihkan.' } : {}) });
      }

      const { data: linkedProfile, error: profileLookupError } = await service
        .from('profiles').select('auth_user_id').eq('employee_id', localEmployee.id).limit(1).maybeSingle();
      if (profileLookupError) return json({ error: 'Tautan akun karyawan belum dapat diperiksa.' }, 502);
      if (linkedProfile) return json({ error: 'Karyawan ini terhubung ke akun web. Hapus akun melalui Manajemen admin agar akses pendaftar tidak terputus.' }, 409);
      const { data: deactivated, error: deactivateError } = await service.from('employees')
        .update({ active: false }).eq('id', localEmployee.id).eq('active', true).select('id').maybeSingle();
      if (deactivateError || !deactivated) return json({ error: 'Karyawan Supabase tidak dapat dinonaktifkan.' }, 502);
      const { error: eventError } = await service.from('employee_events').insert({
        employee_id: localEmployee.id, actor_id: profile.employee_id, action: 'deactivated',
      });
      const { error: staleMirrorError } = await service.from('bot_api_records')
        .delete().eq('entity', 'user').eq('external_id', targetWa);
      return json({ ok: true, operation, data: { source: 'supabase', wa_number: targetWa, active: false },
        ...((eventError || staleMirrorError) ? { warning: 'Karyawan dinonaktifkan, tetapi catatan mirror/audit perlu diperiksa.' } : {}) });
    }
    return json({ error: message, ...(typeof code === 'string' ? { code } : {}) }, response.status);
  }
  if (operation === 'employee.update' && nextEmployeeWa) {
    if (employeeIdForWaChange) {
      const { error: employeeError } = await service.from('employees').update({ wa_number: nextEmployeeWa }).eq('id', employeeIdForWaChange);
      if (employeeError) return json({ error: 'Nomor sudah diganti di bot, tetapi identitas Supabase gagal diperbarui. Hubungi administrator sebelum perubahan lain.' }, 502);
    }
    const { error: mirrorError } = await service.from('bot_api_records').delete().eq('entity', 'user').eq('external_id', previousEmployeeWa);
    if (mirrorError) postWriteWarning = 'Nomor sudah diganti. Mirror lama belum dibersihkan; jalankan Sinkronkan bot.';
  }
  if (operation === 'employee.delete') {
    const { error } = await service.from('bot_api_records').delete().eq('entity', 'user').eq('external_id', text(body.wa_number));
    if (error) return json({ error: 'Karyawan terhapus di bot, tetapi mirror Supabase belum dapat diperbarui. Jalankan Sinkronkan bot.' }, 200);
  }
  const resource = operation.startsWith('employee.') ? 'users' : operation.startsWith('pjd.') ? 'trips' : 'receipts';
  const { error: cursorError } = await service.from('bot_api_sync_state').upsert({
    resource, cursor: null, pending_cursor: null, next_page: 1, synced_at: new Date().toISOString(),
  }, { onConflict: 'resource' });
  if (cursorError) return json({ ok: true, operation, data: result, warning: postWriteWarning || 'Perubahan sudah tersimpan di bot. Jalankan sinkronisasi bot untuk memperbarui mirror.' });
  return json({ ok: true, operation, data: result, ...(postWriteWarning ? { warning: postWriteWarning } : {}) });
});
