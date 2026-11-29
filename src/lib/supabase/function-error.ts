import { FunctionsHttpError } from '@supabase/supabase-js';

export async function getFunctionErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context;
    const body = await response.clone().json().catch(() => null) as { error?: unknown; message?: unknown } | null;
    if (typeof body?.error === 'string') return explainUnavailableServer(body.error);
    if (typeof body?.message === 'string') return explainUnavailableServer(body.message);
    return `Edge Function gagal (HTTP ${response.status}).`;
  }
  if (error instanceof Error && error.message) return explainUnavailableServer(error.message);
  return 'Edge Function gagal dipanggil. Periksa status project Supabase dan log function.';
}

export async function getFunctionErrorCode(error: unknown): Promise<string | null> {
  if (!(error instanceof FunctionsHttpError)) return null;
  const body = await error.context.clone().json().catch(() => null) as { code?: unknown } | null;
  return typeof body?.code === 'string' ? body.code : null;
}

export function explainUnavailableServer(message: string) {
  if (/no available server/i.test(message)) {
    return 'Server API bot sedang tidak tersedia (HTTP 503). Periksa service bot di server DevOps, lalu coba lagi.';
  }
  return message;
}
