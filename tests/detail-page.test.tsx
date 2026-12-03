import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DetailPage } from '@/features/dashboard/detail-page';
import type { FinanceRequest } from '@/types/finance';

const request: FinanceRequest = {
  id: 'PJD-2026-12-0001', name: 'Richard', initials: 'RI', department: 'Finance',
  title: 'Kunjungan kerja · Jakarta', date: '2026-12-03', amount: 500000,
  status: 'Menunggu Finance', kind: 'PJD', stage: 'Menunggu Finance · F-16', source: 'bot', items: [],
};

const renderDetail = (canReview: boolean, onDecision = vi.fn()) => render(
  <DetailPage
    request={request}
    onClose={vi.fn()}
    onDecision={onDecision}
    onPayment={vi.fn()}
    onReceiptPaid={vi.fn()}
    canReview={canReview}
  />,
);

describe('aksi pengajuan PJD Menunggu Finance', () => {
  it('menampilkan Ketahui dan Tolak untuk Finance dengan alasan penolakan wajib', async () => {
    const onDecision = vi.fn().mockResolvedValue(undefined);
    renderDetail(true, onDecision);

    expect(screen.getByRole('button', { name: 'Ketahui' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tolak' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ketahui' }));
    expect(screen.getByText(/Finance sudah mengetahui pengajuan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi keputusan' }));
    await vi.waitFor(() => expect(onDecision).toHaveBeenCalledWith(request, 'Disetujui', ''));

    renderDetail(true, onDecision);
    fireEvent.click(screen.getAllByRole('button', { name: 'Tolak' }).at(-1)!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Konfirmasi keputusan' }).at(-1)!);
    expect(screen.getByText('Alasan penolakan wajib diisi.')).toBeInTheDocument();
  });

  it('tidak menampilkan tombol keputusan bagi akun yang bukan Finance', () => {
    renderDetail(false);
    expect(screen.queryByRole('button', { name: 'Ketahui' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tolak' })).not.toBeInTheDocument();
  });
});
