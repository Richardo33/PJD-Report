import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    invoke: vi.fn(),
    authGet: vi.fn(),
    rpc: vi.fn(),
    requests: [] as Record<string, unknown>[],
    accounts: [] as Record<string, unknown>[],
  },
}));

vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    auth: { getUser: state.authGet },
    functions: { invoke: state.invoke },
    rpc: state.rpc,
    from: (table: string) => {
      const query = {
        select: () => query,
        order: () => query,
        limit: async () => ({
          data: table === 'registration_requests' ? state.requests : state.accounts,
          error: null,
        }),
      };
      return query;
    },
  },
}));

import { AdminManagement } from '@/features/dashboard/admin-management';

describe('Manajemen admin', () => {
  beforeEach(() => {
    state.invoke.mockReset();
    state.authGet.mockReset().mockResolvedValue({ data: { user: { id: 'root-user' } } });
    state.rpc.mockReset();
    state.requests = [{
      auth_user_id: 'new-user', email: 'staff@example.test', full_name: 'Staff Baru',
      wa_number: '6281234567890', position: 'Analis', department: 'Finance',
      status: 'pending', requested_at: '2026-11-20T01:00:00Z', auth_deleted_at: null,
    }];
    state.accounts = [{
      auth_user_id: 'root-user', role: 'super_admin', active: true,
      created_at: '2026-11-19T01:00:00Z', last_login_at: null,
      display_name: 'Admin Utama', email: 'root@example.test',
    }, {
      auth_user_id: 'other-super-user', role: 'super_admin', active: true,
      created_at: '2026-11-20T01:00:00Z', last_login_at: null,
      display_name: 'Super Admin Lain', email: 'other-root@example.test',
    }];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('menampilkan data pendaftar dan mengirim persetujuan lewat Edge Function tepercaya', async () => {
    state.invoke.mockImplementation(async (_name: string, { body }: { body: { auth_user_id: string; decision: string } }) => {
      expect(body).toEqual({ auth_user_id: 'new-user', decision: 'approved' });
      state.requests[0].status = 'approved';
      state.accounts.push({
        auth_user_id: 'new-user', role: 'finance', active: true,
        created_at: '2026-11-20T01:00:00Z', last_login_at: null,
        display_name: 'Staff Baru', email: 'staff@example.test',
      });
      return { data: { ok: true }, error: null };
    });
    render(<AdminManagement currentUser={null} />);
    expect(await screen.findByText('Staff Baru')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Setujui' }));
    await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-registration', {
      body: { auth_user_id: 'new-user', decision: 'approved' },
    }));
    expect(await screen.findByRole('status')).toHaveTextContent('Pendaftaran disetujui. Pengguna dapat masuk ke dashboard.');
    fireEvent.click(screen.getByRole('tab', { name: /Daftar pengguna/ }));
    expect(await screen.findByText('Admin Utama')).toBeInTheDocument();
  });

  it('mempertahankan permintaan tolak yang belum terhapus agar dapat dicoba ulang', async () => {
    state.requests[0].status = 'rejected';
    render(<AdminManagement currentUser={null} />);
    expect(await screen.findByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
  });

  it('mendukung navigasi keyboard pada tab dengan fokus bergilir dan aktivasi otomatis', async () => {
    render(<AdminManagement currentUser={null} />);
    const requestsTab = await screen.findByRole('tab', { name: /Permintaan akses/ });
    const usersTab = screen.getByRole('tab', { name: /Daftar pengguna/ });
    const permissionsTab = screen.getByRole('tab', { name: 'Role & akses' });

    expect(requestsTab).toHaveAttribute('tabindex', '0');
    expect(usersTab).toHaveAttribute('tabindex', '-1');
    expect(permissionsTab).toHaveAttribute('tabindex', '-1');

    requestsTab.focus();
    fireEvent.keyDown(requestsTab, { key: 'ArrowRight' });
    expect(usersTab).toHaveFocus();
    expect(usersTab).toHaveAttribute('aria-selected', 'true');
    expect(usersTab).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(usersTab, { key: 'ArrowLeft' });
    expect(requestsTab).toHaveFocus();
    expect(requestsTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(requestsTab, { key: 'ArrowLeft' });
    expect(permissionsTab).toHaveFocus();
    expect(permissionsTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(permissionsTab, { key: 'Home' });
    expect(requestsTab).toHaveFocus();
    fireEvent.keyDown(requestsTab, { key: 'End' });
    expect(permissionsTab).toHaveFocus();
    expect(permissionsTab).toHaveAttribute('tabindex', '0');
  });

  it('mengizinkan Super Admin mengubah role pengguna lain dan menghapus Super Admin lain', async () => {
    state.rpc.mockResolvedValue({ error: null });
    state.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    render(<AdminManagement currentUser={null} />);
    fireEvent.click(await screen.findByRole('tab', { name: /Daftar pengguna/ }));

    const roleSelector = await screen.findByRole('combobox', { name: 'Role Super Admin Lain' });
    fireEvent.change(roleSelector, { target: { value: 'finance' } });
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('set_admin_account_role', {
      p_auth_user_id: 'other-super-user', p_role: 'finance',
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('admin-user-management', {
      body: { action: 'delete', auth_user_id: 'other-super-user' },
    }));
    expect(window.confirm).toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalledWith('Hapus akun Super Admin Lain (other-root@example.test)? Pengguna tidak dapat masuk lagi. Data karyawan dan riwayat tetap tersimpan.');
    expect(screen.getByText('Akun ini')).toBeInTheDocument();
  });
});
