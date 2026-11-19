import { createBrowserClient } from '@supabase/ssr';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(
  url &&
  publishableKey &&
  !url.includes('PROJECT_REF') &&
  !publishableKey.includes('ISI_KEY_DI_SINI'),
);

export const supabase = supabaseConfigured
  ? createBrowserClient(url!, publishableKey!)
  : null;
