import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ supabase: { functions: { invoke } } }));
import { EmployeeDirectory } from '@/features/dashboard/employee-directory';

const employees = [{
  id: 'bot:6281234567890', name: 'Staff Baru', whatsapp: '6281234567890',
  position: 'Staff', department: 'Belum tersedia', role: 'staff', golongan: 'Staff', source: 'bot' as const,
}];

describe('CRUD master karyawan lewat API bot', () => {
  beforeEach(() => invoke.mockReset().mockResolvedValue({ data: { ok: true }, error: null }));

  it('memperbarui nama, jabatan, role, dan golongan melalui Edge Function', async () => {
    const onChanged = vi.fn();
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete={false} canEditProfile currentEmployeeWhatsapp="" onChanged={onChanged} notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit data karyawan' }));
    fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Staff Diperbarui' } });
    fireEvent.change(screen.getByLabelText('Jabatan'), { target: { value: 'Analis' } });
    fireEvent.change(screen.getByLabelText('Nomor WhatsApp'), { target: { value: '081234567891' } });
    fireEvent.change(screen.getByLabelText('Role bot'), { target: { value: 'finance' } });
    fireEvent.change(screen.getByLabelText('Golongan'), { target: { value: 'Manager' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('bot-data-write', { body: {
      operation: 'employee.update', wa_number: '6281234567890', new_wa_number: '6281234567891', name: 'Staff Diperbarui',
      position: 'Analis', role: 'finance', golongan: 'Manager',
    } }));
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('menyembunyikan semua aksi tulis bila role tidak punya izin', async () => {
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete={false} canEditProfile={false} currentEmployeeWhatsapp="" onChanged={vi.fn()} notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    expect(await screen.findByText('WhatsApp')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit data karyawan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus dari database bot' })).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('memisahkan mode edit dan konfirmasi hapus agar tombol aksi tidak tampil bersamaan', () => {
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete canEditProfile currentEmployeeWhatsapp="6281000000000" onChanged={vi.fn()} notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit data karyawan' }));
    expect(screen.getByRole('button', { name: 'Simpan perubahan' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus dari database bot' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ya, hapus karyawan' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus dari database bot' }));
    expect(screen.getByRole('button', { name: 'Ya, hapus karyawan' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan perubahan' })).not.toBeInTheDocument();
  });
});
