import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ supabase: { rpc } }));
import { EmployeeDirectory } from '@/features/dashboard/employee-directory';

const employees = [{
  id: 'employee-1', name: 'Staff Baru', whatsapp: '6281234567890',
  position: '', department: '', role: 'staff',
}];

describe('edit profil karyawan oleh Super Admin', () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ error: null }));

  it('hanya mengubah jabatan dan departemen, sementara identitas tetap baca saja', async () => {
    const onChanged = vi.fn();
    render(
      <EmployeeDirectory
        employees={employees}
        canManage={false}
        canDelete={false}
        canEditProfile
        currentEmployeeId={null}
        onChanged={onChanged}
        notify={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    expect(await screen.findAllByText('Belum diatur')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Edit jabatan & departemen' }));
    expect(screen.getByLabelText('Jabatan')).toBeInTheDocument();
    expect(screen.getByLabelText('Departemen')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nama lengkap')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nomor WhatsApp')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Jabatan'), { target: { value: 'Analis' } });
    fireEvent.change(screen.getByLabelText('Departemen'), { target: { value: 'Keuangan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('update_employee_profile_details', {
      p_employee_id: 'employee-1', p_position: 'Analis', p_department: 'Keuangan',
    }));
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('tidak menampilkan aksi edit bagi akun selain Super Admin', async () => {
    render(
      <EmployeeDirectory
        employees={employees}
        canManage={false}
        canDelete={false}
        canEditProfile={false}
        currentEmployeeId={null}
        onChanged={vi.fn()}
        notify={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    expect(await screen.findAllByText('Belum diatur')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Edit jabatan & departemen' })).not.toBeInTheDocument();
  });
});
