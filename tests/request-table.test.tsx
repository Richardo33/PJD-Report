import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RequestTable } from '@/features/dashboard/request-table';
import type { FinanceRequest } from '@/types/finance';

const request = (id: string, createdAt: string, amount: number): FinanceRequest => ({
  id,
  name: 'Pengaju',
  initials: 'P',
  department: 'Finance',
  title: 'Perjalanan kerja',
  date: createdAt.slice(0, 10),
  createdAt,
  amount,
  status: 'Menunggu',
  kind: 'PJD',
  stage: 'Menunggu · F-16',
  items: [],
});

describe('urutan tabel pengajuan', () => {
  it('menampilkan pengajuan terbaru lebih dulu termasuk jika tanggalnya sama', () => {
    render(
      <RequestTable
        requests={[
          request('PJD-LAMA', '2026-11-25 12:00:00', 9000000),
          request('PJD-TERBARU', '2026-11-26 15:30:00', 100000),
          request('PJD-SEBELUMNYA', '2026-11-26 09:00:00', 300000),
        ]}
        kind="PJD"
        onSelect={() => undefined}
      />,
    );

    const rows = screen.getAllByRole('button', { name: /^Lihat detail PJD-/ });
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Lihat detail PJD-TERBARU',
      'Lihat detail PJD-SEBELUMNYA',
      'Lihat detail PJD-LAMA',
    ]);
  });

  it('membuka detail saat baris tabel diklik, bukan hanya ID pengajuan', () => {
    const onSelect = vi.fn();
    render(<RequestTable requests={[request('PJD-ROW', '2026-11-26 15:30:00', 100000)]} kind="PJD" onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('row', { name: /PJD-ROW/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'PJD-ROW' }));
  });

  it('menampilkan tujuan pada subteks pengaju untuk PJD, bukan departemen', () => {
    render(
      <RequestTable
        requests={[{ ...request('PJD-TUJUAN', '2026-11-26 15:30:00', 100000), botTrip: { destination: 'Ke Mentawai' } }]}
        kind="PJD"
        onSelect={() => undefined}
      />,
    );

    expect(screen.getByText('Ke Mentawai')).toBeInTheDocument();
    expect(screen.queryByText('Finance')).not.toBeInTheDocument();
  });
  it('menyediakan filter status Menunggu Finance dan tetap menampilkan status antrean secara spesifik', () => {
    const financeRequest = { ...request('PJD-FINANCE', '2026-11-26 15:30:00', 100000), status: 'Menunggu Finance' as const, stage: 'Menunggu Finance · F-16' };
    render(<RequestTable requests={[financeRequest]} kind="PJD" onSelect={() => undefined} />);

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status' }), { target: { value: 'Menunggu Finance' } });
    expect(screen.getByText('Menunggu Finance', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Menunggu Finance · F-16')).toBeInTheDocument();
  });
});
