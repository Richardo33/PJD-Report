import { describe, expect, it } from 'vitest';
import { sectionFromPath, sectionPath } from '@/lib/section-routes';

describe('path route per tab', () => {
  it.each(['overview', 'reimburse', 'pjd', 'reports', 'users', 'audit', 'admin'] as const)(
    'menggunakan /%s sebagai URL tab', (section) => {
      expect(sectionPath(section)).toBe(`/${section}`);
      expect(sectionFromPath(`/${section}`)).toBe(section);
    },
  );

  it('mengarah root dan route lama dashboard ke ringkasan', () => {
    expect(sectionFromPath('/')).toBe('overview');
    expect(sectionFromPath('/dashboard')).toBe('overview');
  });

  it('menolak path tab yang tidak dikenal', () => {
    expect(sectionFromPath('/settings')).toBeNull();
  });
});
