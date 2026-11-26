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

  let body: { action?: unknown; auth_user_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Format permintaan tidak valid.' }, 400);
  }
  const targetId = typeof body.auth_user_id === 'string' ? body.auth_user_id : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId) || body.action !== 'delete') {
    return json({ error: 'Target atau aksi tidak valid.' }, 400);
  }
  if (targetId === identity.user.id) return json({ error: 'Akun yang sedang digunakan tidak dapat dihapus.' }, 400);

  const { error: authorizationError } = await caller.rpc('assert_super_admin');
  if (authorizationError) return json({ error: 'Aksi hanya untuk Super Admin aktif.' }, 403);

  const { data: target, error: targetError } = await caller
    .from('admin_accounts')
    .select('auth_user_id,role,active')
    .eq('auth_user_id', targetId)
    .maybeSingle();
  if (targetError || !target) return json({ error: 'Akun tidak ditemukan.' }, 404);

  if (target.role === 'super_admin' && target.active) {
    const { count, error: countError } = await caller
      .from('admin_accounts')
      .select('auth_user_id', { count: 'exact', head: true })
      .eq('role', 'super_admin')
      .eq('active', true);
    if (countError) return json({ error: 'Jumlah Super Admin aktif belum dapat diverifikasi.' }, 502);
    if ((count ?? 0) <= 1) return json({ error: 'Aktifkan Super Admin pengganti sebelum menghapus Super Admin terakhir.' }, 409);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError && deleteError.status !== 404 && !deleteError.message.toLowerCase().includes('user not found')) {
    return json({ error: 'Akun Auth belum dapat dihapus. Tidak ada perubahan role yang dilakukan.' }, 502);
  }
  return json({ ok: true, deleted: true, auth_user_id: targetId });
});
