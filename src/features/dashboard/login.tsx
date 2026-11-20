'use client';
import { ThemeToggle } from '@/components/theme-toggle';
import { FinanceIllustration } from '@/components/finance-illustration';
import { CompanyLogo } from '@/components/company-logo';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff, ShieldCheck, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui';
import { company } from '@/constants/company';
import { supabase } from '@/lib/supabase/client';

const schema = z.object({
  email: z.email('Masukkan alamat email yang valid.'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter.'),
  passwordConfirmation: z.string().optional(),
  fullName: z.string().optional(),
  whatsapp: z.string().optional(),
});
type AuthValues = z.infer<typeof schema>;

function duplicateRegistrationMessage(result: {
  email_used?: boolean;
  whatsapp_used?: boolean;
} | null | undefined) {
  if (result?.email_used && result.whatsapp_used) {
    return 'Email dan nomor WhatsApp sudah terdaftar. Gunakan email dan nomor lain atau hubungi admin.';
  }
  if (result?.email_used) {
    return 'Email sudah terdaftar. Gunakan email lain atau hubungi admin.';
  }
  if (result?.whatsapp_used) {
    return 'Nomor WhatsApp sudah terdaftar. Gunakan nomor lain atau hubungi admin.';
  }
  return null;
}

export function Login({
  onEnter,
  notice = '',
}: {
  onEnter: () => void;
  notice?: string;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [visible, setVisible] = useState(false);
  const [authError, setAuthError] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', passwordConfirmation: '' },
  });

  function changeMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setAuthError('');
    setRegistrationMessage('');
    clearErrors();
  }

  return (
    <main className="login-screen">
      <div className="login-theme-toggle">
        <ThemeToggle />
      </div>
      <section className="login-story">
        <div className="login-brand">
          <CompanyLogo />
        </div>
        <div className="login-story-content">
          <span className="eyebrow">Finance workspace</span>
          <h1>
            Lebih teratur.
            <br />
            Lebih mudah
            <br />
            <span>mengambil keputusan.</span>
          </h1>
          <p>
            Satu ruang untuk meninjau reimburse, memantau perjalanan dinas, dan
            melihat setiap proses dengan jelas.
          </p>
          <FinanceIllustration />
        </div>
        <small>{company.legalName} © 2026</small>
      </section>
      <section className="login-form-wrap">
        <div className="login-form">
          <span className="icon-tile blue">
            {mode === 'login' ? (
              <ShieldCheck size={25} />
            ) : (
              <UserPlus size={25} />
            )}
          </span>
          <h2>{mode === 'login' ? 'Selamat datang kembali' : 'Buat akun'}</h2>
          <p>
            {mode === 'login'
              ? 'Masuk ke ruang kerja Finance Anda.'
              : 'Daftarkan email untuk membuat akun PJD.'}
          </p>
          <div className="auth-mode-switch" aria-label="Pilih akses">
            <button
              type="button"
              aria-label="Tampilkan formulir masuk"
              aria-pressed={mode === 'login'}
              onClick={() => changeMode('login')}
            >
              Masuk
            </button>
            <button
              type="button"
              aria-pressed={mode === 'register'}
              onClick={() => changeMode('register')}
            >
              Daftar
            </button>
          </div>
          {mode === 'register' && (
            <div className="info-banner">
              Pendaftaran memerlukan persetujuan admin. Akun akan aktif
              setelah permintaan ditinjau.
            </div>
          )}
          {mode === 'login' && notice && (
            <p role="status" className="info-banner">
              {notice}
            </p>
          )}
          {!supabase && (
            <div className="info-banner">
              Konfigurasi Supabase belum tersedia.
            </div>
          )}
          <form
            className={mode === 'register' ? 'login-register-form' : undefined}
            onSubmit={handleSubmit(async (values) => {
              setAuthError('');
              setRegistrationMessage('');
              if (!supabase) {
                setAuthError('Konfigurasi Supabase belum tersedia.');
                return;
              }
              try {
                if (mode === 'register') {
                  if (values.password !== values.passwordConfirmation) {
                    setError('passwordConfirmation', {
                      type: 'validate',
                      message: 'Konfirmasi kata sandi belum sama.',
                    });
                    return;
                  }
                  const fullName = values.fullName?.trim() ?? '';
                  const whatsapp = (values.whatsapp ?? '').replace(/[\s()+-]/g, '').replace(/^0/, '62');
                  if (!fullName || fullName.length > 80) {
                    setError('fullName', { type: 'validate', message: 'Isi nama lengkap (maksimal 80 karakter).' });
                    return;
                  }
                  if (!/^[1-9]\d{7,14}$/.test(whatsapp)) {
                    setError('whatsapp', { type: 'validate', message: 'Masukkan nomor WhatsApp aktif, contoh 081234567890.' });
                    return;
                  }
                  const { data: duplicateRows, error: duplicateCheckError } = await supabase.rpc(
                    'check_registration_duplicates',
                    { p_email: values.email.trim(), p_wa_number: whatsapp },
                  );
                  if (duplicateCheckError) {
                    setAuthError('Pemeriksaan pendaftaran belum siap. Pastikan migration 202611200002, 202611200003, dan 202611200004 sudah dijalankan di Supabase SQL Editor.');
                    return;
                  }
                  const duplicateResult = Array.isArray(duplicateRows)
                    ? duplicateRows[0]
                    : duplicateRows;
                  const duplicateWarning = duplicateRegistrationMessage(duplicateResult);
                  if (duplicateWarning) {
                    setAuthError(duplicateWarning);
                    return;
                  }
                  const { data, error } = await supabase.auth.signUp({
                    email: values.email,
                    password: values.password,
                    options: {
                      data: { pjd_registration: 'true', full_name: fullName, wa_number: whatsapp },
                    },
                  });
                  if (error) {
                    const { data: latestDuplicateRows } = await supabase.rpc(
                      'check_registration_duplicates',
                      { p_email: values.email.trim(), p_wa_number: whatsapp },
                    );
                    const latestDuplicateResult = Array.isArray(latestDuplicateRows)
                      ? latestDuplicateRows[0]
                      : latestDuplicateRows;
                    const databaseSetupError = error.message.toLowerCase().includes('database error saving new user');
                    setAuthError(
                      duplicateRegistrationMessage(latestDuplicateResult) ??
                        (error.message.toLowerCase().includes('already registered')
                          ? 'Email sudah terdaftar. Gunakan email lain atau hubungi admin.'
                          : databaseSetupError
                            ? 'Database menolak data pendaftaran. Pastikan migration 202611200002, 202611200003, dan 202611200004 sudah dijalankan di Supabase SQL Editor.'
                            : 'Pendaftaran tidak dapat diproses. Periksa data lalu coba lagi atau hubungi admin.'),
                    );
                    return;
                  }

                  // A public signup must not grant data access until an administrator
                  // links the Auth identity to a trusted employee profile.
                  if (data.session) {
                    const { error: signOutError } = await supabase.auth.signOut(
                      {
                        scope: 'local',
                      },
                    );
                    if (signOutError) {
                      setAuthError(
                        'Akun terbuat, tetapi sesi belum dapat ditutup. Muat ulang halaman sebelum melanjutkan.',
                      );
                      return;
                    }
                  }
                  setRegistrationMessage(
                    data.session
                      ? 'Permintaan akses terkirim. Admin akan meninjau pendaftaran Anda sebelum akun dapat digunakan.'
                      : 'Permintaan akses terkirim. Admin akan meninjau pendaftaran Anda; akun baru dapat digunakan setelah disetujui.',
                  );
                  return;
                }

                const { error } = await supabase.auth.signInWithPassword({
                  email: values.email,
                  password: values.password,
                });
                if (error) {
                  setAuthError(
                    'Email atau kata sandi tidak valid, atau akun belum siap.',
                  );
                  return;
                }

                const {
                  data: { user },
                  error: userError,
                } = await supabase.auth.getUser();
                if (userError || !user) {
                  await supabase.auth.signOut({ scope: 'local' });
                  setAuthError(
                    'Sesi tidak dapat diverifikasi. Silakan masuk kembali.',
                  );
                  return;
                }
                const { data: profile, error: profileError } = await supabase
                  .from('profiles')
                  .select('active,employee_id')
                  .eq('auth_user_id', user.id)
                  .maybeSingle();
                if (profileError || !profile?.active) {
                  const { data: request } = await supabase
                    .from('registration_requests')
                    .select('status')
                    .eq('auth_user_id', user.id)
                    .maybeSingle();
                  await supabase.auth.signOut({ scope: 'local' });
                  setAuthError(
                    request?.status === 'pending'
                      ? 'Pendaftaran masih menunggu persetujuan admin.'
                      : request?.status === 'rejected'
                        ? 'Pendaftaran ditolak. Hubungi admin jika perlu mendaftar kembali.'
                        : profileError
                      ? 'Status akun belum dapat diperiksa. Coba lagi sebentar.'
                      : 'Akun belum terhubung ke data karyawan aktif. Minta admin mengaktifkan akses Anda.',
                  );
                  return;
                }
                const { data: employee, error: employeeError } = await supabase
                  .from('employees')
                  .select('active')
                  .eq('id', profile.employee_id)
                  .maybeSingle();
                if (employeeError?.code !== '42703' && !employee?.active) {
                  await supabase.auth.signOut({ scope: 'local' });
                  setAuthError(
                    employeeError
                      ? 'Status akun belum dapat diperiksa. Coba lagi sebentar.'
                      : 'Akun belum terhubung ke data karyawan aktif. Minta admin mengaktifkan akses Anda.',
                  );
                  return;
                }
                onEnter();
              } catch {
                setAuthError(
                  'Tidak dapat menghubungi Supabase. Silakan coba lagi.',
                );
              }
            })}
            noValidate
          >
            <label className="form-field">
              Email
              <input
                type="email"
                autoComplete="username"
                placeholder="nama@perusahaan.co.id"
                {...register('email')}
                required={mode === 'register'}
                aria-invalid={!!errors.email}
                aria-describedby="email-error"
              />
              {errors.email && (
                <small id="email-error" className="form-error">
                  {errors.email.message}
                </small>
              )}
            </label>
            {mode === 'register' && (
              <label className="form-field">
                Nama lengkap
                <input type="text" autoComplete="name" maxLength={80} required {...register('fullName')} aria-invalid={!!errors.fullName} aria-describedby="full-name-error" />
                {errors.fullName && <small id="full-name-error" className="form-error">{errors.fullName.message}</small>}
              </label>
            )}
            {mode === 'register' && (
              <label className="form-field">
                Nomor WhatsApp
                <input type="tel" autoComplete="tel" inputMode="tel" maxLength={24} required placeholder="081234567890" {...register('whatsapp')} aria-invalid={!!errors.whatsapp} aria-describedby="whatsapp-error" />
                {errors.whatsapp && <small id="whatsapp-error" className="form-error">{errors.whatsapp.message}</small>}
              </label>
            )}
            <label className="form-field">
              Kata sandi
              <span className="password-wrap">
                <input
                  type={visible ? 'text' : 'password'}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  placeholder="Minimal 8 karakter"
                  {...register('password')}
                  required={mode === 'register'}
                  aria-invalid={!!errors.password}
                  aria-describedby="password-error"
                />
                <button
                  type="button"
                  aria-label={
                    visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                  }
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
              {errors.password && (
                <small id="password-error" className="form-error">
                  {errors.password.message}
                </small>
              )}
            </label>
            {mode === 'register' && (
              <label className="form-field">
                Konfirmasi kata sandi
                <input
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  {...register('passwordConfirmation')}
                  required
                  aria-invalid={!!errors.passwordConfirmation}
                  aria-describedby="password-confirmation-error"
                />
                {errors.passwordConfirmation && (
                  <small
                    id="password-confirmation-error"
                    className="form-error"
                  >
                    {errors.passwordConfirmation.message}
                  </small>
                )}
              </label>
            )}
            {authError && (
              <p role="alert" className="form-error">
                {authError}
              </p>
            )}
            {registrationMessage && (
              <p role="status" className="info-banner">
                {registrationMessage}
              </p>
            )}
            {registrationMessage && (
              <button
                type="button"
                className="auth-back-to-login"
                onClick={() => changeMode('login')}
              >
                Kembali ke masuk
              </button>
            )}
            <Button
              className="full-width"
              variant="primary"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              type="submit"
            >
              {isSubmitting
                ? 'Memproses…'
                : mode === 'login'
                  ? 'Masuk'
                  : 'Buat akun'}{' '}
              {!isSubmitting && <ArrowRight size={17} />}
            </Button>
          </form>
          <p className="login-footnote">
            Pendaftaran publik aktif; akses dashboard diberikan setelah
            persetujuan admin.
          </p>
        </div>
      </section>
    </main>
  );
}
