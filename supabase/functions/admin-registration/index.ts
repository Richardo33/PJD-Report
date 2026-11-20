import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method tidak didukung.' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization');
  if (!url || !anonKey || !serviceRoleKey || !authorization) {
    return json({ error: 'Konfigurasi fungsi atau sesi tidak tersedia.' }, 500);
  }

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: identity, error: identityError } = await caller.auth.getUser();
  if (identityError || !identity.user) return json({ error: 'Sesi tidak valid.' }, 401);

  let body: { auth_user_id?: unknown; decision?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Format permintaan tidak valid.' }, 400);
  }
  const targetId = typeof body.auth_user_id === 'string' ? body.auth_user_id : '';
  const decision = body.decision;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId) ||
      (decision !== 'approved' && decision !== 'rejected')) {
    return json({ error: 'Target atau keputusan tidak valid.' }, 400);
  }
  if (targetId === identity.user.id) return json({ error: 'Akun sendiri tidak dapat diputuskan.' }, 400);

  // The user-scoped RPC checks super_admin inside PostgreSQL before any privileged Auth action.
  const { error: authorizationError } = await caller.rpc('assert_super_admin');
  if (authorizationError) return json({ error: 'Aksi hanya untuk Super Admin aktif.' }, 403);

  if (decision === 'approved') {
    const { data: target, error: lookupError } = await caller
      .from('registration_requests')
      .select('email,status')
      .eq('auth_user_id', targetId)
      .maybeSingle();
    if (lookupError || !target) return json({ error: 'Permintaan tidak ditemukan.' }, 404);
    const admin = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: confirmError } = await admin.auth.admin.updateUserById(targetId, {
      email_confirm: true,
    });
    if (confirmError) return json({ error: 'Email akun belum dapat dikonfirmasi.' }, 502);
    const { error: decideError } = await caller.rpc('resolve_registration', {
      p_auth_user_id: targetId,
      p_decision: 'approved',
    });
    if (decideError) return json({ error: 'Permintaan tidak dapat disetujui. Periksa email atau nomor WhatsApp yang mungkin sudah digunakan.' }, 409);
    return json({ ok: true, decision: 'approved' });
  }

  const { error: decideError } = await caller.rpc('resolve_registration', {
    p_auth_user_id: targetId,
    p_decision: 'rejected',
  });
  if (decideError) return json({ error: 'Permintaan tidak dapat ditolak.' }, 403);
  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError && deleteError.status !== 404 && !deleteError.message.toLowerCase().includes('user not found')) {
    return json({ error: 'Akses sudah ditolak, tetapi Auth user belum terhapus. Tekan Tolak lagi untuk mengulang penghapusan.' }, 502);
  }
  const { error: markError } = await admin
    .from('registration_requests')
    .update({ auth_deleted_at: new Date().toISOString() })
    .eq('auth_user_id', targetId);
  if (markError) {
    return json({ error: 'Auth user sudah tidak aktif, tetapi status penghapusan belum tercatat. Tekan Tolak lagi untuk menyelesaikan pencatatan.' }, 502);
  }
  return json({ ok: true, decision: 'rejected', deleted: true });
});
