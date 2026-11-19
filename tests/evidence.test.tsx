import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DemoEvidence } from '@/components/demo-evidence';

describe('bukti pengajuan', () => {
  it('menampilkan keadaan kosong saat tidak ada bukti', () => {
    render(<DemoEvidence evidence={[]} />);
    expect(screen.getByText('Bukti belum tersedia.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Perbesar/ }),
    ).not.toBeInTheDocument();
  });
});
