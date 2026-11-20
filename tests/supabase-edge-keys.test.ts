import { describe, expect, it } from 'vitest';
import { resolveSupabaseKey } from '../supabase/functions/_shared/keys';

describe('resolusi key Supabase untuk Edge Function', () => {
  it('memilih nama key legacy bila tersedia', () => {
    expect(resolveSupabaseKey('legacy-value', '{"default":"mapped-value"}')).toBe('legacy-value');
  });

  it('membaca key default dari map key baru', () => {
    expect(resolveSupabaseKey(undefined, '{"default":"mapped-value"}')).toBe('mapped-value');
  });

  it('mengembalikan kosong untuk konfigurasi map tidak valid', () => {
    expect(resolveSupabaseKey(undefined, 'not-json')).toBeUndefined();
  });
});
