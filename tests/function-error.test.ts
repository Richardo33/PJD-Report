import { FunctionsHttpError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { getFunctionErrorMessage } from '@/lib/supabase/function-error';

describe('pesan kegagalan Edge Function', () => {
  it('menampilkan pesan aman yang dikirim function', async () => {
    const response = new Response(JSON.stringify({ error: 'Konfigurasi sinkronisasi belum lengkap.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
    expect(await getFunctionErrorMessage(new FunctionsHttpError(response))).toBe('Konfigurasi sinkronisasi belum lengkap.');
  });

  it('menampilkan kode HTTP bila body tidak berisi pesan', async () => {
    const response = new Response('unavailable', { status: 402 });
    expect(await getFunctionErrorMessage(new FunctionsHttpError(response))).toBe('Edge Function gagal (HTTP 402).');
  });
});
