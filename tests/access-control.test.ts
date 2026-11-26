import { describe, expect, it } from 'vitest';
import { canAccess, defaultPermissions, normalizePermissions } from '@/lib/access-control';

describe('role access matrix', () => {
  it('starts Finance with review/read access but no employee writes or admin management', () => {
    const finance = defaultPermissions.finance;
    expect(canAccess(finance, 'pjd.review')).toBe(true);
    expect(canAccess(finance, 'reimburse.review')).toBe(true);
    expect(canAccess(finance, 'employees.view')).toBe(true);
    expect(canAccess(finance, 'employees.create')).toBe(false);
    expect(canAccess(finance, 'employees.update')).toBe(false);
    expect(canAccess(finance, 'employees.delete')).toBe(false);
    expect(canAccess(finance, 'admins.manage')).toBe(false);
  });

  it('starts Super Admin with all configurable permissions enabled', () => {
    expect(Object.values(defaultPermissions.super_admin).every(Boolean)).toBe(true);
  });

  it('fails closed for missing or malformed permissions', () => {
    expect(canAccess(normalizePermissions({ 'pjd.review': 'true', 'admins.manage': true }), 'pjd.review')).toBe(false);
    expect(canAccess(undefined, 'admins.manage')).toBe(false);
  });
});
