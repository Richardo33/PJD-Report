'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { formatBadgeCount } from '@/lib/finance';
import type { UserProfile } from '@/types/finance';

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

export function AdminManagement({ currentUser }: { currentUser: UserProfile | null }) {
  const [tab, setTab] = useState<'requests' | 'admins'>('requests');
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [identity, setIdentity] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const [{ data: auth }, requestResult, accountResult] = await Promise.all([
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
    ]);
    if (requestResult.error || accountResult.error) {
      setError('Data manajemen admin belum dapat dimuat. Pastikan migration dan akses Super Admin sudah aktif.');
    } else {
      setIdentity(auth.user?.id ?? null);
      setRequests((requestResult.data ?? []) as AccessRequest[]);
      setAdmins((accountResult.data ?? []) as AdminAccount[]);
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
      setError(data?.error ?? 'Keputusan belum berhasil disimpan. Periksa Edge Function dan coba lagi.');
    } else {
      setNotice(decision === 'approved' ? 'Pendaftaran disetujui sebagai Finance dan ditambahkan ke master karyawan.' : 'Pendaftaran ditolak dan akun Auth dihapus.');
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

  const actionableRequests = requests.filter((request) => request.status === 'pending' || (request.status === 'rejected' && !request.auth_deleted_at));
  const requestByUser = new Map(requests.map((request) => [request.auth_user_id, request]));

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
        <button id="admin-requests-tab" role="tab" aria-controls="admin-requests-panel" aria-selected={tab === 'requests'} onClick={() => setTab('requests')}>
          Permintaan akses {actionableRequests.length > 0 && <span className="inline-count">{formatBadgeCount(actionableRequests.length)}</span>}
        </button>
        <button id="admin-list-tab" role="tab" aria-controls="admin-list-panel" aria-selected={tab === 'admins'} onClick={() => setTab('admins')}>
          Daftar pengguna {admins.length > 0 && <span className="inline-count">{formatBadgeCount(admins.length)}</span>}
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
                    <td data-label="Diajukan">{formatDate(request.requested_at)}{request.status === 'rejected' && <small>Penghapusan akun perlu dicoba ulang.</small>}</td>
                    <td data-label="Tindakan">{request.status === 'pending' ? <div className="admin-row-actions">
                      <Button variant="primary" disabled={!!busyId} onClick={() => void decide(request.auth_user_id, 'approved')}>
                        <Check size={15} /> {busyId === request.auth_user_id ? 'Memproses…' : 'Setujui'}
                      </Button>
                      <Button variant="danger" disabled={!!busyId} onClick={() => {
                        if (window.confirm(`Tolak pendaftaran ${request.full_name} dan hapus permanen akun Auth-nya?`)) void decide(request.auth_user_id, 'rejected');
                      }}>
                        <X size={15} /> Tolak
                      </Button>
                    </div> : <Button variant="danger" disabled={!!busyId} onClick={() => void decide(request.auth_user_id, 'rejected')}>
                      <RefreshCw size={15} /> {busyId === request.auth_user_id ? 'Menghapus…' : 'Ulangi hapus Auth'}
                    </Button>}</td>
                  </tr>
                ))}
                {actionableRequests.length === 0 && <tr><td colSpan={3}><EmptyState title="Belum ada permintaan persetujuan" description="Pendaftaran baru akan muncul di sini." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section id="admin-list-panel" role="tabpanel" aria-labelledby="admin-list-tab">
          <div className="admin-section-heading">
            <div>
              <h3 id="admin-list-heading">Daftar pengguna aplikasi</h3>
              <p>{admins.length} akun Finance dan Super Admin.</p>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>Terakhir login</th></tr></thead>
              <tbody>
                {admins.map((account) => {
                  const request = requestByUser.get(account.auth_user_id);
                  const protectedRole = account.role === 'super_admin';
                  const self = account.auth_user_id === identity;
                  const roleLabel = protectedRole ? 'Super Admin' : 'Finance';
                  return <tr key={account.auth_user_id}>
                    <td data-label="Akun"><strong>{request?.full_name ?? account.display_name ?? (self ? currentUser?.name ?? 'Akun Super Admin' : 'Admin terdaftar')}</strong><small>{request?.email ?? account.email ?? (self ? currentUser?.email ?? 'Akun Anda' : 'Email tidak tersedia')}</small></td>
                    <td data-label="Role"><span className={`admin-role ${protectedRole ? 'super' : ''}`}><ShieldCheck size={14} /> {roleLabel}</span></td>
                    <td data-label="Status">{protectedRole ? <span className="admin-status protected">Dilindungi</span> : <select aria-label={`Status ${request?.full_name ?? account.auth_user_id}`} value={account.active ? 'active' : 'inactive'} disabled={self || !!busyId} onChange={(event) => void setActive(account.auth_user_id, event.target.value === 'active')}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select>}</td>
                    <td data-label="Login terakhir">{account.last_login_at ? formatDate(account.last_login_at) : 'Belum pernah'}</td>
                  </tr>;
                })}
                {admins.length === 0 && <tr><td colSpan={4}><EmptyState title="Belum ada admin" description="Bootstrap Super Admin dijalankan melalui SQL satu kali." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
