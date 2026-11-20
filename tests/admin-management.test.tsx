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
    }];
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
    expect(await screen.findByRole('status')).toHaveTextContent('Finance');
    fireEvent.click(screen.getByRole('tab', { name: /Daftar pengguna/ }));
    expect(await screen.findByText('Admin Utama')).toBeInTheDocument();
  });

  it('mempertahankan permintaan tolak yang belum terhapus agar dapat dicoba ulang', async () => {
    state.requests[0].status = 'rejected';
    render(<AdminManagement currentUser={null} />);
    expect(await screen.findByRole('button', { name: 'Ulangi hapus Auth' })).toBeInTheDocument();
  });
});
