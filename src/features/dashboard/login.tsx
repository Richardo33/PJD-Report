'use client';
import { ThemeToggle } from '@/components/theme-toggle';
import { FinanceIllustration } from '@/components/finance-illustration';
import { CompanyLogo } from '@/components/company-logo';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff, ShieldCheck, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui';
import { company } from '@/constants/company';
import { supabase } from '@/lib/supabase/client';

const schema = z.object({
  email: z.email('Masukkan alamat email yang valid.'),
  password: z.string().optional().refine((value) => !value || value.length >= 8, 'Kata sandi minimal 8 karakter.'),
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
    return 'Nomor WhatsApp sudah terhubung ke akun aplikasi lain. Masuk dengan akun tersebut atau hubungi Super Admin.';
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
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [visible, setVisible] = useState(false);
  const [authError, setAuthError] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [resetCooldown, setResetCooldown] = useState(0);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', passwordConfirmation: '' },
  });
  const isProcessing = isSubmitting || authSubmitting;

  function clearRegistrationPasswords() {
    setValue('password', '', { shouldValidate: false });
    setValue('passwordConfirmation', '', { shouldValidate: false });
  }

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const authLinkType = hash.get('type');
    if (query.get('mode') === 'reset' || authLinkType === 'recovery' || authLinkType === 'invite') {
      // The Supabase link is read once after hydration so SSR markup stays identical.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode('reset');
    }
  }, []);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setTimeout(() => setResetCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resetCooldown]);

  function changeMode(nextMode: 'login' | 'register' | 'forgot' | 'reset') {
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
          <h2>{mode === 'login' ? 'Selamat datang kembali' : mode === 'register' ? 'Buat akun' : mode === 'forgot' ? 'Atur kata sandi' : 'Buat kata sandi baru'}</h2>
          <p>
            {mode === 'login'
              ? 'Masuk ke ruang kerja Finance Anda.'
              : mode === 'register'
                ? 'Daftarkan email untuk membuat akun PJD.'
                : mode === 'forgot'
                  ? 'Kami akan mengirim tautan aman ke email Anda.'
                  : 'Tautan undangan atau pemulihan Anda siap digunakan.'}
          </p>
          {(mode === 'login' || mode === 'register') && <div className="auth-mode-switch" aria-label="Pilih akses">
            <button
              type="button"
              aria-label="Tampilkan formulir masuk"
              aria-pressed={mode === 'login'}
              disabled={isProcessing}
              onClick={() => changeMode('login')}
            >
              Masuk
            </button>
            <button
              type="button"
              aria-pressed={mode === 'register'}
              disabled={isProcessing}
              onClick={() => changeMode('register')}
            >
              Daftar
            </button>
          </div>}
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
            onSubmit={(event) => {
              if (submissionInFlight.current) {
                event.preventDefault();
                return;
              }
              submissionInFlight.current = true;
              setAuthSubmitting(true);
              void handleSubmit(async (values) => {
              setAuthError('');
              setRegistrationMessage('');
              if (!supabase) {
                setAuthError('Konfigurasi Supabase belum tersedia.');
                return;
              }
              try {
                if (mode === 'forgot') {
                  const { error } = await supabase.auth.resetPasswordForEmail(
                    values.email.trim(),
                    { redirectTo: `${window.location.origin}/login?mode=reset` },
                  );
                  if (error) {
                    const errorText = `${error.message} ${error.status ?? ''}`.toLowerCase();
                    if (error.status === 429 || /rate.?limit|too many requests/.test(errorText)) {
                      setAuthError('Permintaan email terlalu sering. Tunggu satu menit sebelum mencoba lagi.');
                    } else if (/redirect|url.*not allowed|not allowed.*url/.test(errorText)) {
                      setAuthError('Alamat tujuan tautan reset belum diizinkan di konfigurasi URL Supabase Auth. Minta admin menambahkan alamat dashboard ini.');
                    } else {
                      setAuthError('Supabase gagal mengirim email reset. Coba lagi nanti atau minta admin memeriksa konfigurasi email.');
                    }
                    return;
                  }
                  setResetCooldown(60);
                  setRegistrationMessage('Jika email terdaftar, tautan untuk membuat kata sandi sudah dikirim. Periksa kotak masuk dan folder Spam.');
                  return;
                }
                if (mode === 'reset') {
                  if (!values.password || values.password.length < 8) {
                    setError('password', { type: 'validate', message: 'Kata sandi minimal 8 karakter.' });
                    return;
                  }
                  if (values.password !== values.passwordConfirmation) {
                    setError('passwordConfirmation', { type: 'validate', message: 'Konfirmasi kata sandi belum sama.' });
                    return;
                  }
                  const { error } = await supabase.auth.updateUser({ password: values.password });
                  if (error) {
                    setAuthError('Tautan sudah kedaluwarsa atau tidak valid. Minta tautan kata sandi baru.');
                    return;
                  }
                  await supabase.auth.signOut({ scope: 'local' });
                  window.history.replaceState(null, '', '/login');
                  setRegistrationMessage('Kata sandi berhasil dibuat. Silakan masuk dengan email dan kata sandi baru.');
                  setMode('login');
                  return;
                }
                if (mode === 'register') {
                  if (!values.password || values.password.length < 8) {
                    setError('password', { type: 'validate', message: 'Kata sandi minimal 8 karakter.' });
                    return;
                  }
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
                    setAuthError('Pemeriksaan pendaftaran belum siap. Jalankan migration 202611260005 di project Supabase yang sama dengan web.');
                    clearRegistrationPasswords();
                    return;
                  }
                  const duplicateResult = Array.isArray(duplicateRows)
                    ? duplicateRows[0]
                    : duplicateRows;
                  const duplicateWarning = duplicateRegistrationMessage(duplicateResult);
                  if (duplicateWarning) {
                    setAuthError(duplicateWarning);
                    clearRegistrationPasswords();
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
                    const errorText = error.message.toLowerCase();
                    const errorCode = error.code?.toLowerCase() ?? '';
                    const databaseSetupError = /database error (saving|creating) new user/.test(errorText);
                    const emailRateLimited = error.status === 429 || errorCode.includes('rate') || errorText.includes('rate limit');
                    const confirmationEmailError = /confirmation email|error sending email|smtp|email provider/.test(errorText);
                    setAuthError(
                      (errorText.includes('already registered') || ['user_already_exists', 'email_exists', 'user_exists'].includes(errorCode)
                          ? 'Email sudah terdaftar. Kembali ke Masuk atau gunakan Atur kata sandi untuk akun yang sudah ada.'
                          : emailRateLimited
                            ? 'Supabase Auth menolak pendaftaran saat mengirim email konfirmasi. Coba Masuk → Atur kata sandi jika akun sudah terbentuk, atau minta Super Admin memeriksa batas pengiriman email Auth.'
                            : confirmationEmailError
                              ? 'Akun belum dapat dibuat karena email konfirmasi gagal dikirim. Periksa konfigurasi email Auth Supabase atau hubungi Super Admin.'
                              : databaseSetupError
                            ? 'Supabase menolak pembuatan akun. Jika email ini sudah pernah diundang, kembali ke Masuk dan gunakan Atur kata sandi. Untuk pendaftar baru, pastikan migration 202611260005 sudah dijalankan pada project Supabase yang sama dengan web.'
                            : `Supabase menolak pendaftaran (HTTP ${error.status ?? 'tidak diketahui'}${errorCode ? `, kode ${errorCode}` : ''}). Jika email ini sudah pernah diundang, kembali ke Masuk dan gunakan Atur kata sandi. Jika belum, kirim kode ini ke Super Admin.`),
                    );
                    clearRegistrationPasswords();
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
                      clearRegistrationPasswords();
                      return;
                    }
                  }
                  setRegistrationMessage(
                    data.session
                      ? 'Permintaan akses terkirim. Admin akan meninjau pendaftaran Anda sebelum akun dapat digunakan.'
                      : 'Permintaan akses terkirim. Admin akan meninjau pendaftaran Anda; akun baru dapat digunakan setelah disetujui.',
                  );
                  clearRegistrationPasswords();
                  return;
                }

                if (!values.password) {
                  setError('password', { type: 'validate', message: 'Masukkan kata sandi Anda.' });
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
              })(event).finally(() => {
                submissionInFlight.current = false;
                setAuthSubmitting(false);
              });
            }}
            noValidate
          >
            <label className="form-field">
              Email
              <input
                type="email"
                autoComplete={mode === 'login' ? 'username' : 'off'}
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
                <input type="text" autoComplete="off" maxLength={80} required {...register('fullName')} aria-invalid={!!errors.fullName} aria-describedby="full-name-error" />
                {errors.fullName && <small id="full-name-error" className="form-error">{errors.fullName.message}</small>}
              </label>
            )}
            {mode === 'register' && (
              <label className="form-field">
                Nomor WhatsApp
                <input type="tel" autoComplete="off" inputMode="tel" maxLength={24} required placeholder="081234567890" {...register('whatsapp')} aria-invalid={!!errors.whatsapp} aria-describedby="whatsapp-error" />
                {errors.whatsapp && <small id="whatsapp-error" className="form-error">{errors.whatsapp.message}</small>}
              </label>
            )}
            {mode !== 'forgot' && <label className="form-field">
              Kata sandi
              <span className="password-wrap">
                <input
                  type={visible ? 'text' : 'password'}
                  autoComplete={
                    mode === 'login' ? 'current-password' : mode === 'reset' ? 'new-password' : 'off'
                  }
                  placeholder="Minimal 8 karakter"
                  {...register('password')}
                  required={mode === 'register' || mode === 'reset'}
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
            </label>}
            {(mode === 'register' || mode === 'reset') && (
              <label className="form-field" htmlFor="registration-password-confirmation">
                Konfirmasi kata sandi
                <input
                  id="registration-password-confirmation"
                  type={visible ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'off' : 'new-password'}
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
            {registrationMessage && mode === 'register' && (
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
              disabled={isProcessing || (mode === 'forgot' && resetCooldown > 0)}
              aria-busy={isProcessing}
              aria-live="polite"
              type="submit"
            >
              {isProcessing
                ? 'Memproses…'
                : mode === 'login'
                  ? 'Masuk'
                  : mode === 'register'
                    ? 'Buat akun'
                : mode === 'forgot'
                      ? resetCooldown > 0
                        ? `Tautan terkirim · ${resetCooldown} dtk`
                        : registrationMessage
                          ? 'Kirim ulang tautan'
                          : 'Kirim tautan'
                      : 'Simpan kata sandi'}{' '}
              {isProcessing
                ? <span className="auth-submit-spinner" aria-hidden="true" />
                : <ArrowRight size={17} />}
            </Button>
            {mode === 'login' && (
              <button type="button" className="auth-back-to-login" onClick={() => changeMode('forgot')}>
                Lupa atau belum punya kata sandi?
              </button>
            )}
            {(mode === 'forgot' || mode === 'reset') && (
              <button type="button" className="auth-back-to-login" onClick={() => changeMode('login')}>
                Kembali ke masuk
              </button>
            )}
          </form>
          {mode === 'register' && <p className="login-footnote">
            Pendaftaran publik aktif; akses dashboard diberikan setelah
            persetujuan admin.
          </p>}
        </div>
      </section>
    </main>
  );
}
