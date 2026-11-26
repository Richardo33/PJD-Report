import { describe, expect, it } from 'vitest';
import { normalizeBotApiBaseUrl } from '../supabase/functions/_shared/bot-api-url';

describe('normalisasi base URL API bot', () => {
  it('menerima base URL domain dan menambahkan path v1', () => {
    expect(normalizeBotApiBaseUrl('https://pjd-api.indoteksaft.co.id'))
      .toBe('https://pjd-api.indoteksaft.co.id/api/v1');
  });

  it('menerima URL lengkap dari tim bot tanpa menggandakan path v1', () => {
    expect(normalizeBotApiBaseUrl('https://pjd-api.indoteksaft.co.id/api/v1/'))
      .toBe('https://pjd-api.indoteksaft.co.id/api/v1');
  });

  it('menolak HTTP dan URL dengan kredensial/query', () => {
    expect(() => normalizeBotApiBaseUrl('http://pjd-api.indoteksaft.co.id/api/v1')).toThrow();
    expect(() => normalizeBotApiBaseUrl('https://user:pass@pjd-api.indoteksaft.co.id/api/v1')).toThrow();
    expect(() => normalizeBotApiBaseUrl('https://pjd-api.indoteksaft.co.id/api/v1?key=x')).toThrow();
  });
});
