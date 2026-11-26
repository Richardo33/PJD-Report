import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { signIn, signUp, signOut, getUser, profileLookup, employeeLookup, rpc, resetPasswordForEmail, updateUser } =
  vi.hoisted(() => ({
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    getUser: vi.fn(),
    profileLookup: vi.fn(),
    employeeLookup: vi.fn(),
    rpc: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
  }));
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    auth: {
      signInWithPassword: signIn,
      signUp,
      signOut,
      getUser,
      resetPasswordForEmail,
      updateUser,
    },
    rpc,
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: table === 'profiles' ? profileLookup : employeeLookup,
        })),
      })),
    })),
  },
}));
import { Login } from '@/features/dashboard/login';

describe('Login Supabase', () => {
  beforeEach(() => {
    signIn.mockReset();
    signUp.mockReset();
    signOut.mockReset();
    resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
    updateUser.mockReset().mockResolvedValue({ error: null });
    window.history.replaceState(null, '', '/login');
    getUser.mockReset();
    profileLookup.mockReset();
    employeeLookup.mockReset();
    rpc.mockReset().mockResolvedValue({
      data: [{ email_used: false, whatsapp_used: false }], error: null,
    });
    getUser.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    profileLookup.mockResolvedValue({
      data: { active: true, employee_id: 'employee-1' },
      error: null,
    });
    employeeLookup.mockResolvedValue({ data: { active: true }, error: null });
    signOut.mockResolvedValue({ error: null });
  });
  function fillRegistrationProfile() {
    fireEvent.change(screen.getByLabelText('Nama lengkap'), {
      target: { value: 'Hinata Hyuga' },
    });
    fireEvent.change(screen.getByLabelText('Nomor WhatsApp'), {
      target: { value: '081234567890' },
    });
  }
  it('menolak input kosong tanpa memanggil Auth', async () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(
      await screen.findByText('Masukkan alamat email yang valid.'),
    ).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });
  it('mengirim email pemulihan saat pengguna belum memiliki kata sandi', async () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lupa atau belum punya kata sandi?' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'alvin@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim tautan' }));
    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledWith(
      'alvin@example.com',
      { redirectTo: `${window.location.origin}/login?mode=reset` },
    ));
    expect(await screen.findByRole('status')).toHaveTextContent('tautan untuk membuat kata sandi sudah dikirim');
  });

  it('mengubah password melalui tautan pemulihan dan kembali ke layar masuk', async () => {
    window.history.replaceState(null, '', '/login?mode=reset');
    render(<Login onEnter={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Buat kata sandi baru' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'alvin@example.com' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'secure-password' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'secure-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: 'secure-password' }));
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await screen.findByRole('status')).toHaveTextContent('Kata sandi berhasil dibuat');
  });
  it('form registrasi hanya meminta lima data wajib dan tidak meminta jabatan atau departemen', () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    for (const label of ['Email', 'Nama lengkap', 'Nomor WhatsApp', 'Kata sandi', 'Konfirmasi kata sandi']) {
      expect(screen.getByLabelText(label)).toBeRequired();
    }
    expect(screen.queryByLabelText('Jabatan')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Departemen (opsional)')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByLabelText('Nama lengkap')).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByLabelText('Nomor WhatsApp')).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByLabelText('Kata sandi')).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByLabelText('Konfirmasi kata sandi')).toHaveAttribute('autocomplete', 'off');
  });
  it('mempertahankan autofill standar pada formulir masuk', () => {
    render(<Login onEnter={vi.fn()} />);
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Kata sandi')).toHaveAttribute('autocomplete', 'current-password');
  });
  it('label konfirmasi kata sandi terhubung langsung ke input yang bisa diedit', () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    const confirmation = screen.getByLabelText('Konfirmasi kata sandi');
    expect(confirmation).toHaveAttribute('id', 'registration-password-confirmation');
    expect(confirmation.closest('label')).toHaveAttribute('for', confirmation.id);
    fireEvent.change(confirmation, { target: { value: 'typed-password' } });
    expect(confirmation).toHaveValue('typed-password');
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
    signIn.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'test@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'test-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    await waitFor(() => expect(enter).toHaveBeenCalledOnce());
    expect(profileLookup).toHaveBeenCalledOnce();
  });

  it('menolak pengguna Auth yang belum ditautkan ke profil aktif', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    profileLookup.mockResolvedValue({ data: null, error: null });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Akun belum terhubung ke data karyawan aktif',
    );
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(enter).not.toHaveBeenCalled();
  });

  it('menolak pengguna dengan profil karyawan yang dinonaktifkan', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    profileLookup.mockResolvedValue({ data: { active: false }, error: null });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Akun belum terhubung ke data karyawan aktif',
    );
    expect(enter).not.toHaveBeenCalled();
  });

  it('menolak pengguna yang profilnya aktif tetapi karyawannya nonaktif', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    employeeLookup.mockResolvedValue({ data: { active: false }, error: null });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Akun belum terhubung ke data karyawan aktif',
    );
    expect(enter).not.toHaveBeenCalled();
  });

  it('menolak akses sementara saat pemeriksaan profil gagal', async () => {
    const enter = vi.fn();
    signIn.mockResolvedValue({
      data: { user: { id: 'mock-user' } },
      error: null,
    });
    profileLookup.mockResolvedValue({
      data: null,
      error: { message: 'network unavailable' },
    });
    render(<Login onEnter={enter} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Status akun belum dapat diperiksa',
    );
    expect(enter).not.toHaveBeenCalled();
  });

  it('memvalidasi konfirmasi sandi sebelum membuat akun', async () => {
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), {
      target: { value: 'password-berbeda' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(
      await screen.findByText('Konfirmasi kata sandi belum sama.'),
    ).toBeInTheDocument();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('membuat permintaan akses dengan profil lengkap dan menutup sesi signup', async () => {
    const enter = vi.fn();
    signUp.mockResolvedValue({
      data: {
        session: { access_token: 'mock-session' },
        user: { id: 'mock-user' },
      },
      error: null,
    });
    signOut.mockResolvedValue({ error: null });
    render(<Login onEnter={enter} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Admin akan meninjau pendaftaran',
    );
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('');
    expect(screen.getByLabelText('Konfirmasi kata sandi')).toHaveValue('');
    expect(signUp).toHaveBeenCalledWith({
      email: 'hinata@example.test',
      password: 'password-valid',
      options: { data: {
        pjd_registration: 'true',
        full_name: 'Hinata Hyuga',
        wa_number: '6281234567890',
      } },
    });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(enter).not.toHaveBeenCalled();
    await screen.getByRole('button', { name: 'Kembali ke masuk' }).click();
    expect(
      screen.getByRole('heading', { name: 'Selamat datang kembali' }),
    ).toBeInTheDocument();
  });

  it('memberi warning hanya untuk email yang sudah terdaftar', async () => {
    rpc.mockResolvedValue({ data: [{ email_used: true, whatsapp_used: false }], error: null });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email sudah terdaftar.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('WhatsApp');
    expect(signUp).not.toHaveBeenCalled();
  });

  it('memberi warning hanya untuk nomor WhatsApp yang sudah terdaftar', async () => {
    rpc.mockResolvedValue({ data: [{ email_used: false, whatsapp_used: true }], error: null });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nomor WhatsApp sudah terhubung ke akun aplikasi lain.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('email sudah');
    expect(signUp).not.toHaveBeenCalled();
  });

  it('memberi warning untuk kedua data jika email dan WhatsApp sudah terdaftar', async () => {
    rpc.mockResolvedValue({ data: [{ email_used: true, whatsapp_used: true }], error: null });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email dan nomor WhatsApp sudah terdaftar.');
    expect(signUp).not.toHaveBeenCalled();
  });

  it('menjelaskan migration yang perlu dijalankan jika pemeriksaan duplikasi belum tersedia', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function not found' } });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('202611260005');
    expect(signUp).not.toHaveBeenCalled();
  });

  it('menjelaskan migration jika trigger database menolak pendaftaran', async () => {
    signUp.mockResolvedValue({ data: { session: null, user: null }, error: { message: 'Database error saving new user' } });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Supabase menolak pembuatan akun');
    expect(screen.getByRole('alert')).toHaveTextContent('202611260005');
  });

  it('menjelaskan pembatasan kirim email dari Supabase Auth', async () => {
    signUp.mockResolvedValue({ data: { session: null, user: null }, error: {
      message: 'Email rate limit exceeded', status: 429, code: 'over_email_send_rate_limit',
    } });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Supabase Auth menolak pendaftaran saat mengirim email konfirmasi.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Tunggu beberapa menit');
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('');
    expect(screen.getByLabelText('Konfirmasi kata sandi')).toHaveValue('');
    expect(screen.getByLabelText('Email')).toHaveValue('hinata@example.test');
    // A single failed signup should not trigger a redundant second preflight request.
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('hanya mengirim satu signup saat tombol ditekan dua kali cepat', async () => {
    signUp.mockResolvedValue({ data: { session: null, user: { id: 'mock-user' } }, error: null });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hinata@example.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'password-valid' } });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), { target: { value: 'password-valid' } });
    const submit = screen.getByRole('button', { name: 'Buat akun' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await screen.findByRole('status')).toHaveTextContent('Admin akan meninjau pendaftaran');
    expect(signUp).toHaveBeenCalledOnce();
  });

  it('menampilkan status menunggu persetujuan ketika signup tidak memberi sesi', async () => {
    signUp.mockResolvedValue({
      data: { session: null, user: { id: 'mock-user' } },
      error: null,
    });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Admin akan meninjau pendaftaran',
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it('menolak pendaftaran yang gagal tanpa menampilkan sukses', async () => {
    signUp.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'User already registered' },
    });
    render(<Login onEnter={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email sudah terdaftar. Kembali ke Masuk atau gunakan Atur kata sandi untuk akun yang sudah ada.',
    );
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('');
    expect(screen.getByLabelText('Konfirmasi kata sandi')).toHaveValue('');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('tidak mengizinkan signup masuk dashboard jika sesi tidak dapat ditutup', async () => {
    const enter = vi.fn();
    signUp.mockResolvedValue({
      data: {
        session: { access_token: 'mock-session' },
        user: { id: 'mock-user' },
      },
      error: null,
    });
    signOut.mockResolvedValue({ error: { message: 'sign out failed' } });
    render(<Login onEnter={enter} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    fillRegistrationProfile();
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'hinata@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi kata sandi'), {
      target: { value: 'password-valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buat akun' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'sesi belum dapat ditutup',
    );
    expect(enter).not.toHaveBeenCalled();
  });
});
