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
    expect(screen.queryByRole('button', { name: 'Hapus karyawan' })).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('memisahkan mode edit dan konfirmasi hapus agar tombol aksi tidak tampil bersamaan', () => {
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete canEditProfile currentEmployeeWhatsapp="6281000000000" onChanged={vi.fn()} notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit data karyawan' }));
    expect(screen.getByRole('button', { name: 'Simpan perubahan' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus karyawan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ya, hapus' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus karyawan' }));
    expect(screen.getByText(/Hapus Staff Baru\? Riwayat PJD\/reimburse yang sudah diajukan tetap tersimpan\. Draf yang belum diajukan akan ikut dihapus\./)).toBeInTheDocument();
    expect(screen.queryByText(/permanen|API bot|master bot|Supabase/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ya, hapus' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan perubahan' })).not.toBeInTheDocument();
  });

  it('mengedit karyawan web-only di jalur Supabase dan menyembunyikan golongan bot', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { source: 'supabase' } }, error: null });
    const localEmployee = [{ ...employees[0], id: 'employee-web-1', source: 'supabase' as const }];
    const notify = vi.fn();
    render(<EmployeeDirectory employees={localEmployee} canManage={false} canDelete canEditProfile currentEmployeeWhatsapp="" onChanged={vi.fn()} notify={notify} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    expect(screen.getByText('Informasi kontak dan peran karyawan.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit data karyawan' }));
    expect(screen.getByLabelText('Role karyawan')).toBeInTheDocument();
    expect(screen.queryByLabelText('Golongan')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Staff Web Diperbarui' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('bot-data-write', { body: {
      operation: 'employee.update', wa_number: '6281234567890', new_wa_number: '6281234567890',
      name: 'Staff Web Diperbarui', position: 'Staff', role: 'staff', golongan: '',
    } }));
    expect(notify).toHaveBeenCalledWith('Perubahan karyawan berhasil disimpan.');
  });

  it('mengirim konfirmasi nonaktifkan untuk karyawan yang hanya ada di Supabase', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { source: 'supabase', active: false } }, error: null });
    const localEmployee = [{ ...employees[0], id: 'employee-web-2', source: 'supabase' as const }];
    const onChanged = vi.fn();
    const notify = vi.fn();
    render(<EmployeeDirectory employees={localEmployee} canManage={false} canDelete canEditProfile currentEmployeeWhatsapp="" onChanged={onChanged} notify={notify} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nonaktifkan karyawan' }));
    expect(screen.getByRole('button', { name: 'Ya, nonaktifkan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, nonaktifkan' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('bot-data-write', { body: {
      operation: 'employee.delete', wa_number: '6281234567890',
    } }));
    expect(notify).toHaveBeenCalledWith('Karyawan berhasil dinonaktifkan. Riwayat tetap tersimpan.');
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('menampilkan alasan yang mudah dipahami dan mengarahkan pengajuan tercatat ke Finance', async () => {
    const message = 'Karyawan masih memiliki pengajuan PJD atau reimburse yang menunggu proses. Hubungi Finance untuk menyelesaikannya sebelum penghapusan.';
    invoke.mockResolvedValue({ data: { error: message, code: 'user_has_references' }, error: null });
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete canEditProfile={false} currentEmployeeWhatsapp="" onChanged={vi.fn()} notify={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus karyawan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, hapus' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/trips:|telegram_links:|status database|riwayat persetujuan\/uang/i)).not.toBeInTheDocument();
  });

  it('menghapus karyawan dan membersihkan draf yang belum diajukan dalam satu aksi', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { purged: { drafts: 1 } } }, error: null });
    const notify = vi.fn();
    render(<EmployeeDirectory employees={employees} canManage={false} canDelete canEditProfile={false} currentEmployeeWhatsapp="" onChanged={vi.fn()} notify={notify} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lihat profil Staff Baru' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus karyawan' }));
    expect(screen.getByText(/riwayat PJD\/reimburse yang sudah diajukan tetap tersimpan/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, hapus' }));
    await waitFor(() => expect(invoke).toHaveBeenLastCalledWith('bot-data-write', { body: {
      operation: 'employee.delete', wa_number: '6281234567890',
    } }));
    expect(notify).toHaveBeenCalledWith('Karyawan dan draf yang belum diajukan berhasil dihapus.');
  });
});
