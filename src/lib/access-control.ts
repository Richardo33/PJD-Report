export const permissionGroups = [
  { title: 'Dashboard', items: [{ key: 'overview.view', label: 'Melihat ringkasan' }] },
  { title: 'Perjalanan dinas (PJD)', items: [
    { key: 'pjd.view', label: 'Melihat data PJD' },
    { key: 'pjd.review', label: 'Menyetujui atau menolak PJD' },
    { key: 'pjd.settlement', label: 'Mencatat kasbon dan pelunasan' },
    { key: 'pjd.documents', label: 'Mengunduh dokumen dan bukti PJD' },
  ] },
  { title: 'Reimburse', items: [
    { key: 'reimburse.view', label: 'Melihat data reimburse' },
    { key: 'reimburse.review', label: 'Menyetujui atau menolak reimburse' },
    { key: 'reimburse.pay', label: 'Menandai reimburse sudah dibayar' },
    { key: 'reimburse.documents', label: 'Mengunduh struk dan bukti reimburse' },
  ] },
  { title: 'Laporan dan aktivitas', items: [
    { key: 'reports.view', label: 'Melihat dan mengunduh laporan' },
    { key: 'audit.view', label: 'Melihat riwayat aktivitas' },
    { key: 'bot.sync', label: 'Menjalankan sinkronisasi bot' },
  ] },
  { title: 'Data karyawan', items: [
    { key: 'employees.view', label: 'Melihat daftar karyawan' },
    { key: 'employees.create', label: 'Menambahkan karyawan' },
    { key: 'employees.update', label: 'Mengubah data karyawan' },
    { key: 'employees.delete', label: 'Menghapus karyawan' },
  ] },
  { title: 'Manajemen admin', items: [{ key: 'admins.manage', label: 'Mengelola pendaftaran dan akses admin' }] },
] as const;

export type PermissionKey = (typeof permissionGroups)[number]['items'][number]['key'];
export type RolePermissions = Record<PermissionKey, boolean>;
export type AccessRole = 'finance' | 'super_admin';

export const permissionKeys = permissionGroups.flatMap((group) => group.items.map((item) => item.key)) as PermissionKey[];

export function normalizePermissions(value: unknown): RolePermissions {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return Object.fromEntries(permissionKeys.map((key) => [key, source[key] === true])) as RolePermissions;
}

export const defaultPermissions: Record<AccessRole, RolePermissions> = {
  finance: normalizePermissions({
    'overview.view': true, 'pjd.view': true, 'pjd.review': true, 'pjd.settlement': true, 'pjd.documents': true,
    'reimburse.view': true, 'reimburse.review': true, 'reimburse.pay': true, 'reimburse.documents': true,
    'reports.view': true, 'audit.view': true, 'bot.sync': true, 'employees.view': true,
  }),
  super_admin: normalizePermissions(Object.fromEntries(permissionKeys.map((key) => [key, true]))),
};

export function canAccess(permissions: RolePermissions | undefined, permission: PermissionKey) {
  return permissions?.[permission] === true;
}

export function permissionForSection(section: 'overview' | 'reimburse' | 'pjd' | 'reports' | 'users' | 'audit' | 'admin'): PermissionKey {
  const routes = {
    overview: 'overview.view', reimburse: 'reimburse.view', pjd: 'pjd.view',
    reports: 'reports.view', users: 'employees.view', audit: 'audit.view', admin: 'admins.manage',
  } as const satisfies Record<'overview' | 'reimburse' | 'pjd' | 'reports' | 'users' | 'audit' | 'admin', PermissionKey>;
  return routes[section];
}
