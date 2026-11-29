'use client';

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { Check, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { formatBadgeCount } from '@/lib/finance';
import type { UserProfile } from '@/types/finance';
import { defaultPermissions, normalizePermissions, permissionGroups, type AccessRole, type PermissionKey, type RolePermissions } from '@/lib/access-control';

type AccessRequest = {
  auth_user_id: string;
  email: string;
  full_name: string;
  wa_number: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
  auth_deleted_at: string | null;
};

type AdminAccount = {
  auth_user_id: string;
  role: 'super_admin' | 'finance';
  active: boolean;
  created_at: string;
  last_login_at: string | null;
  display_name: string;
  email: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value));
}

export function AdminManagement({ currentUser, onPermissionsChanged }: { currentUser: UserProfile | null; onPermissionsChanged?: () => void }) {
  const [tab, setTab] = useState<'requests' | 'admins' | 'permissions'>('requests');
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [identity, setIdentity] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accessMatrix, setAccessMatrix] = useState<Record<AccessRole, RolePermissions>>({
    finance: defaultPermissions.finance,
    super_admin: defaultPermissions.super_admin,
  });
  const [editingRole, setEditingRole] = useState<AccessRole>('finance');
  const [savingAccess, setSavingAccess] = useState(false);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const [{ data: auth }, requestResult, accountResult, accessResult] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from('registration_requests')
        .select('auth_user_id,email,full_name,wa_number,status,requested_at,auth_deleted_at')
        .order('requested_at', { ascending: false })
        .limit(500),
      supabase
        .from('admin_accounts')
        .select('auth_user_id,role,active,created_at,last_login_at,display_name,email')
        .order('created_at', { ascending: true })
        .limit(500),
      supabase.from('role_access').select('role,permissions'),
    ]);
    if (requestResult.error || accountResult.error || accessResult.error) {
      setError('Data manajemen admin belum dapat dimuat. Pastikan migration dan akses Super Admin sudah aktif.');
    } else {
      setIdentity(auth.user?.id ?? null);
      setRequests((requestResult.data ?? []) as AccessRequest[]);
      setAdmins((accountResult.data ?? []) as AdminAccount[]);
      const rows = accessResult.data ?? [];
      setAccessMatrix({
        finance: normalizePermissions(rows.find((row) => row.role === 'finance')?.permissions),
        super_admin: normalizePermissions(rows.find((row) => row.role === 'super_admin')?.permissions),
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function decide(userId: string, decision: 'approved' | 'rejected') {
    if (!supabase || busyId) return;
    setBusyId(userId);
    setError('');
    setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('admin-registration', {
      body: { auth_user_id: userId, decision },
    });
    if (invokeError || data?.error) {
      setError(data?.error ?? 'Keputusan belum berhasil disimpan. Coba lagi.');
    } else {
      setNotice(decision === 'approved' ? 'Pendaftaran disetujui. Pengguna dapat masuk ke dashboard.' : 'Pendaftaran ditolak.');
      await refresh();
    }
    setBusyId(null);
  }

  async function setActive(userId: string, active: boolean) {
    if (!supabase || busyId) return;
    setBusyId(userId);
    setError('');
    const { error: rpcError } = await supabase.rpc('set_admin_account_active', {
      p_auth_user_id: userId,
      p_active: active,
    });
    if (rpcError) {
      setError(rpcError.message.includes('Super Admin')
        ? 'Role Super Admin dilindungi dan tidak dapat diubah.'
        : 'Status akun belum dapat diubah.');
    } else {
      setNotice(active ? 'Akun Finance diaktifkan.' : 'Akun Finance dinonaktifkan.');
      await refresh();
    }
    setBusyId(null);
  }

  async function setRole(userId: string, role: AccessRole) {
    if (!supabase || busyId) return;
    setBusyId(userId);
    setError('');
    setNotice('');
    const { error: roleError } = await supabase.rpc('set_admin_account_role', {
      p_auth_user_id: userId,
      p_role: role,
    });
    if (roleError) {
      setError(roleError.message.includes('Super Admin pengganti')
        ? 'Aktifkan akun Super Admin pengganti terlebih dahulu.'
        : roleError.message.includes('Role akun sendiri')
          ? 'Role akun yang sedang digunakan tidak dapat diubah.'
          : 'Role akun belum dapat diubah. Coba lagi.');
    } else {
      setNotice(`Role akun berhasil diubah menjadi ${role === 'finance' ? 'Finance' : 'Super Admin'}.`);
      await refresh();
      onPermissionsChanged?.();
    }
    setBusyId(null);
  }

  async function deleteAdmin(account: AdminAccount) {
    if (!supabase || busyId || account.auth_user_id === identity) return;
    const label = account.display_name || account.email;
    if (!window.confirm(`Hapus akun ${label} (${account.email})? Pengguna tidak dapat masuk lagi. Data karyawan dan riwayat tetap tersimpan.`)) return;
    setBusyId(account.auth_user_id);
    setError('');
    setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('admin-user-management', {
      body: { action: 'delete', auth_user_id: account.auth_user_id },
    });
    if (invokeError || data?.error) {
      setError(data?.error ?? 'Akun belum dapat dihapus. Coba lagi.');
    } else {
      setNotice(`Akun ${label} berhasil dihapus.`);
      await refresh();
    }
    setBusyId(null);
  }

  async function saveAccess(role: AccessRole) {
    if (!supabase || savingAccess) return;
    setSavingAccess(true);
    setError('');
    setNotice('');
    const { error: saveError } = await supabase.rpc('set_role_access', {
      p_role: role,
      p_permissions: accessMatrix[role],
    });
    if (saveError) setError(saveError.message.includes('employees.view')
      ? 'Akses melihat data karyawan harus aktif jika akses ubah data karyawan diberikan.'
      : 'Pengaturan akses belum dapat disimpan. Pastikan migration terbaru sudah dijalankan.');
    else {
      setNotice(`Hak akses ${role === 'finance' ? 'Finance' : 'Super Admin'} berhasil disimpan.`);
      onPermissionsChanged?.();
    }
    setSavingAccess(false);
  }

  function togglePermission(role: AccessRole, key: PermissionKey, enabled: boolean) {
    setAccessMatrix((current) => {
      const next = { ...current[role], [key]: enabled };
      if (!enabled && key === 'employees.view') {
        next['employees.create'] = false;
        next['employees.update'] = false;
        next['employees.delete'] = false;
      }
      if (!enabled && key === 'pjd.view') {
        next['pjd.review'] = false;
        next['pjd.settlement'] = false;
        next['pjd.documents'] = false;
      }
      if (!enabled && key === 'reimburse.view') {
        next['reimburse.review'] = false;
        next['reimburse.pay'] = false;
        next['reimburse.documents'] = false;
      }
      if (!enabled && key === 'bot.sync') {
        next['employees.create'] = false;
        next['employees.update'] = false;
        next['employees.delete'] = false;
        next['pjd.review'] = false;
        next['pjd.settlement'] = false;
        next['reimburse.review'] = false;
        next['reimburse.pay'] = false;
      }
      if (enabled && ['employees.create', 'employees.update', 'employees.delete', 'pjd.review', 'pjd.settlement', 'reimburse.review', 'reimburse.pay'].includes(key)) next['bot.sync'] = true;
      if (role === 'super_admin') next['admins.manage'] = true;
      return { ...current, [role]: next };
    });
  }

  const actionableRequests = requests.filter((request) => request.status === 'pending' || (request.status === 'rejected' && !request.auth_deleted_at));
  const requestByUser = new Map(requests.map((request) => [request.auth_user_id, request]));

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const tabButtons = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const currentIndex = tabButtons.indexOf(event.currentTarget);
    if (currentIndex < 0) return;

    let nextIndex: number;
    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % tabButtons.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = tabButtons.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextTab = tabButtons[nextIndex];
    nextTab.focus();
    const nextTabId = nextTab.id;
    if (nextTabId === 'admin-requests-tab') setTab('requests');
    else if (nextTabId === 'admin-list-tab') setTab('admins');
    else if (nextTabId === 'admin-permissions-tab') setTab('permissions');
  }

  return (
    <section className="panel admin-management">
      <div className="panel-heading">
        <div>
          <h2>Kelola akses pengguna</h2>
          <p>Setujui pendaftaran Finance dan atur akses akun.</p>
        </div>
        <Button onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={16} /> {loading ? 'Memuat…' : 'Refresh'}
        </Button>
      </div>

      <div className="admin-tabs" role="tablist" aria-label="Manajemen admin">
        <button id="admin-requests-tab" type="button" role="tab" tabIndex={tab === 'requests' ? 0 : -1} aria-controls="admin-requests-panel" aria-selected={tab === 'requests'} onKeyDown={handleTabKeyDown} onClick={() => setTab('requests')}>
          Permintaan akses {actionableRequests.length > 0 && <span className="inline-count">{formatBadgeCount(actionableRequests.length)}</span>}
        </button>
        <button id="admin-list-tab" type="button" role="tab" tabIndex={tab === 'admins' ? 0 : -1} aria-controls="admin-list-panel" aria-selected={tab === 'admins'} onKeyDown={handleTabKeyDown} onClick={() => setTab('admins')}>
          Daftar pengguna {admins.length > 0 && <span className="inline-count">{formatBadgeCount(admins.length)}</span>}
        </button>
        <button id="admin-permissions-tab" type="button" role="tab" tabIndex={tab === 'permissions' ? 0 : -1} aria-controls="admin-permissions-panel" aria-selected={tab === 'permissions'} onKeyDown={handleTabKeyDown} onClick={() => setTab('permissions')}>
          Role & akses
        </button>
      </div>

      {notice && <p className="admin-feedback success" role="status">{notice}</p>}
      {error && <p className="admin-feedback error" role="alert">{error}</p>}
      {loading ? (
        <p className="admin-loading" role="status">Memuat data admin…</p>
      ) : tab === 'requests' ? (
        <section id="admin-requests-panel" role="tabpanel" aria-labelledby="admin-requests-tab">
          <div className="admin-section-heading">
            <div>
              <h3 id="admin-requests-heading">Permintaan akses</h3>
              <p>{actionableRequests.length} pendaftar menunggu keputusan.</p>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Nama / Kontak</th><th>Tanggal request</th><th>Aksi</th></tr></thead>
              <tbody>
                {actionableRequests.map((request) => (
                  <tr key={request.auth_user_id}>
                    <td data-label="Pendaftar"><strong>{request.full_name}</strong><small>{request.email}</small><small>WhatsApp · {request.wa_number}</small></td>
                      <td data-label="Diajukan">{formatDate(request.requested_at)}{request.status === 'rejected' && <small>Tindakan sebelumnya belum selesai.</small>}</td>
                    <td data-label="Tindakan">{request.status === 'pending' ? <div className="admin-row-actions">
                      <Button variant="primary" disabled={!!busyId} onClick={() => void decide(request.auth_user_id, 'approved')}>
                        <Check size={15} /> {busyId === request.auth_user_id ? 'Memproses…' : 'Setujui'}
                      </Button>
                      <Button variant="danger" disabled={!!busyId} onClick={() => {
                        if (window.confirm(`Tolak pendaftaran ${request.full_name}? Pendaftar tidak akan mendapat akses ke dashboard.`)) void decide(request.auth_user_id, 'rejected');
                      }}>
                        <X size={15} /> Tolak
                      </Button>
                    </div> : <Button variant="danger" disabled={!!busyId} onClick={() => void decide(request.auth_user_id, 'rejected')}>
                      <RefreshCw size={15} /> {busyId === request.auth_user_id ? 'Memproses…' : 'Coba lagi'}
                    </Button>}</td>
                  </tr>
                ))}
                {actionableRequests.length === 0 && <tr><td colSpan={3}><EmptyState title="Belum ada permintaan persetujuan" description="Pendaftaran baru akan muncul di sini." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      ) : tab === 'admins' ? (
        <section id="admin-list-panel" role="tabpanel" aria-labelledby="admin-list-tab">
          <div className="admin-section-heading">
            <div>
              <h3 id="admin-list-heading">Daftar pengguna aplikasi</h3>
              <p>{admins.length} akun Finance dan Super Admin.</p>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>Terakhir login</th><th>Aksi</th></tr></thead>
              <tbody>
                {admins.map((account) => {
                  const request = requestByUser.get(account.auth_user_id);
                  const protectedRole = account.role === 'super_admin';
                  const self = account.auth_user_id === identity;
                  const roleLabel = protectedRole ? 'Super Admin' : 'Finance';
                  return <tr key={account.auth_user_id}>
                    <td data-label="Akun"><strong>{request?.full_name ?? account.display_name ?? (self ? currentUser?.name ?? 'Akun Super Admin' : 'Admin terdaftar')}</strong><small>{request?.email ?? account.email ?? (self ? currentUser?.email ?? 'Akun Anda' : 'Email tidak tersedia')}</small></td>
                    <td data-label="Role"><select aria-label={`Role ${request?.full_name ?? account.display_name ?? account.email}`} value={account.role} disabled={self || !!busyId} onChange={(event) => void setRole(account.auth_user_id, event.target.value as AccessRole)}><option value="finance">Finance</option><option value="super_admin">Super Admin</option></select>{self && <small className="admin-role-current"><ShieldCheck size={13} /> {roleLabel} saat ini</small>}</td>
                    <td data-label="Status">{protectedRole ? <span className="admin-status protected">Dilindungi</span> : <select aria-label={`Status ${request?.full_name ?? account.auth_user_id}`} value={account.active ? 'active' : 'inactive'} disabled={self || !!busyId} onChange={(event) => void setActive(account.auth_user_id, event.target.value === 'active')}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select>}</td>
                    <td data-label="Login terakhir">{account.last_login_at ? formatDate(account.last_login_at) : 'Belum pernah'}</td>
                    <td data-label="Aksi">{self ? <span className="admin-status protected">Akun ini</span> : <Button variant="danger" disabled={!!busyId} onClick={() => void deleteAdmin(account)}><Trash2 size={15} /> {busyId === account.auth_user_id ? 'Menghapus…' : 'Hapus'}</Button>}</td>
                  </tr>;
                })}
                {admins.length === 0 && <tr><td colSpan={5}><EmptyState title="Belum ada admin" description="Bootstrap Super Admin dijalankan melalui SQL satu kali." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section id="admin-permissions-panel" role="tabpanel" aria-labelledby="admin-permissions-tab" className="role-access-panel">
          <div className="admin-section-heading role-access-heading">
            <div><h3>Hak akses berdasarkan role</h3><p>Perubahan berlaku untuk semua akun pada role tersebut. Batas akses tetap diperiksa oleh Supabase, bukan hanya disembunyikan di tampilan.</p></div>
            <select aria-label="Pilih role untuk diatur" value={editingRole} onChange={(event) => setEditingRole(event.target.value as AccessRole)}>
              <option value="finance">Finance</option><option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div className="role-access-groups">
            {permissionGroups.map((group) => <fieldset key={group.title} className="role-access-group">
              <legend>{group.title}</legend>
              {group.items.map((item) => <label key={item.key} className="role-access-row">
                <span><strong>{item.label}</strong>{item.key === 'admins.manage' && editingRole === 'super_admin' && <small>Wajib aktif agar Manajemen Admin tetap dapat dikelola.</small>}</span>
                <input type="checkbox" checked={accessMatrix[editingRole][item.key]} disabled={savingAccess || (item.key === 'admins.manage')} onChange={(event) => togglePermission(editingRole, item.key, event.target.checked)} />
              </label>)}
            </fieldset>)}
          </div>
          <div className="role-access-actions"><Button variant="primary" disabled={savingAccess} onClick={() => void saveAccess(editingRole)}>{savingAccess ? 'Menyimpan…' : 'Simpan hak akses'}</Button></div>
        </section>
      )}
    </section>
  );
}
