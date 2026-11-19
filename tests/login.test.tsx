import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({
  supabase: { auth: { signInWithPassword: signIn } },
}));
import { Login } from '@/features/dashboard/login';

describe('Login Supabase', () => {
  beforeEach(() => signIn.mockReset());
  it('menolak input kosong tanpa memanggil Auth', async () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(
      await screen.findByText('Masukkan alamat email yang valid.'),
    ).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });
  it('menampilkan penolakan kredensial tanpa masuk', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({ error: { message: 'invalid' } });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'test@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'test-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email atau kata sandi tidak valid',
    );
    expect(enter).not.toHaveBeenCalled();
  });
  it('masuk hanya setelah Auth menyatakan berhasil', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({ error: null });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'test@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'test-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    await waitFor(() => expect(enter).toHaveBeenCalledOnce());
  });
});
