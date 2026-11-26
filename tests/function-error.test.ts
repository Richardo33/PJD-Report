import { describe, expect, it } from 'vitest';
import { explainUnavailableServer } from '@/lib/supabase/function-error';

describe('pesan kegagalan server bot', () => {
  it('mengubah pesan gateway 503 menjadi arahan operasional yang jelas', () => {
    expect(explainUnavailableServer('no available server')).toMatch(/API bot sedang tidak tersedia.*DevOps/);
  });

  it('mempertahankan alasan API yang spesifik seperti penolakan karena riwayat', () => {
    const message = 'User masih punya riwayat (trips: 2)';
    expect(explainUnavailableServer(message)).toBe(message);
  });
});
