import { FunctionsHttpError } from '@supabase/supabase-js';

export async function getFunctionErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context;
    const body = await response.clone().json().catch(() => null) as { error?: unknown; message?: unknown } | null;
    if (typeof body?.error === 'string') return body.error;
    if (typeof body?.message === 'string') return body.message;
    return `Edge Function gagal (HTTP ${response.status}).`;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Edge Function gagal dipanggil. Periksa status project Supabase dan log function.';
}
