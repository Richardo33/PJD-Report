import { expect, test, type Page } from '@playwright/test';

async function mockSupabase(
  page: Page,
  rejectLogin = false,
  role = 'finance',
  legacy = false,
  profileMissing = false,
  rejectSignup = false,
  immediateSignup = false,
  accountRole = 'finance',
) {
  const employees = [
    {
      id: 'employee-1',
      name: 'Putera Uji',
      department: 'Proyek',
      position: 'Staf',
      wa_number: '999000000004',
      role,
      active: true,
    },
    {
      id: 'employee-2',
      name: 'Naruto Uzumaki',
      department: 'Operasional',
      position: 'Teknisi',
      wa_number: '6281234567890',
      role: 'staff',
      active: true,
    },
  ];
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'uji@example.com',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-11-18T00:00:00Z',
  };
  const jwt = [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
      'base64url',
    ),
    Buffer.from(
      JSON.stringify({
        sub: user.id,
        role: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url'),
    'mock-signature',
  ].join('.');
  await page.route('**/auth/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/signup')) {
      if (rejectSignup)
        return route.fulfill({
          status: 422,
          json: { code: 'user_already_exists', msg: 'User already registered' },
        });
      if (immediateSignup)
        return route.fulfill({
          json: {
            access_token: jwt,
            token_type: 'bearer',
            expires_in: 3600,
            refresh_token: 'mock-refresh-token',
            user,
          },
        });
      return route.fulfill({ json: user });
    }
    if (path.endsWith('/token')) {
      if (rejectLogin)
        return route.fulfill({
          status: 400,
          json: {
            code: 'invalid_credentials',
            message: 'Invalid login credentials',
          },
        });
      return route.fulfill({
        json: {
          access_token: jwt,
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'mock-refresh-token',
          user,
        },
      });
    }
    if (path.endsWith('/user')) return route.fulfill({ json: user });
    return route.fulfill({ json: {} });
  });
  await page.route('**/rest/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/profiles'))
      return route.fulfill({
        json: profileMissing
          ? null
          : { employee_id: 'employee-1', active: true },
      });
    if (path.endsWith('/admin_accounts'))
      return route.fulfill({ json: [{ role: accountRole, active: true }] });
    if (path.endsWith('/rpc/check_registration_duplicates'))
      return route.fulfill({ json: [{ email_used: false, whatsapp_used: false }] });
    if (path.endsWith('/rpc/register_employee')) {
      const payload = route.request().postDataJSON();
      if (employees.some((e) => e.wa_number === payload.p_wa_number))
        return route.fulfill({
          status: 409,
          json: { code: '23505', message: 'duplicate' },
        });
      employees.push({
        id: 'employee-new',
        name: payload.p_name,
        department: payload.p_department ?? '',
        position: payload.p_position,
        wa_number: payload.p_wa_number,
        role: 'staff',
        active: true,
      });
      return route.fulfill({ json: 'employee-new' });
    }
    if (path.endsWith('/rpc/deactivate_employee')) {
      const payload = route.request().postDataJSON();
      const employee = employees.find((e) => e.id === payload.p_employee_id);
      if (employee) employee.active = false;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/employees')) {
      const params = new URL(route.request().url()).searchParams;
      const columns = params.get('select') ?? '';
      if (legacy && columns.includes('active'))
        return route.fulfill({
          status: 400,
          json: { code: '42703', message: 'missing column' },
        });
      if (params.has('id'))
        return route.fulfill({
          json: {
            active: employees.find((e) => e.id === 'employee-1')?.active,
          },
        });
      return route.fulfill({ json: employees });
    }
    if (path.endsWith('/trips'))
      return route.fulfill({
        json: [
          {
            id: 'trip-1',
            external_id: 'DEMO-PJD-2611-018',
            employee_id: 'employee-1',
            agenda: 'Supervisi proyek',
            destination: 'Bandung',
            status: 'Disetujui',
            report_status: 'Menunggu Verifikasi',
            created_at: '2026-11-18T02:00:00Z',
            trip_budget_items: [
              { name: 'Transportasi', amount: 950000 },
              { name: 'Akomodasi', amount: 1800000 },
              { name: 'Uang harian', amount: 1000000 },
            ],
            trip_evidence: [
              {
                name: 'Struk belanja operasional',
                kind: 'foto',
                storage_path: 'demo/DEMO-PJD-2611-018/alfamart.svg',
              },
            ],
          },
        ],
      });
    if (path.endsWith('/trip_audit')) return route.fulfill({ json: [] });
    return route.fulfill({
      status: 404,
      json: { message: 'Unknown mocked endpoint' },
    });
  });
}

test('Finance yang membuka tautan Manajemen Admin diarahkan ke Ringkasan', async ({ page }) => {
  await mockSupabase(page, false, 'finance', false, false, false, false, 'finance');
  await page.goto('/admin');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Dashboard PJD' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manajemen admin' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Kelola akses pengguna' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/overview$/);
});

test('login dan data PJD berasal dari Supabase (respons tiruan)', async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page.getByText('Data Supabase terhubung.', { exact: false }),
  ).toBeVisible();
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Buka navigasi' });
    await menu.focus();
    await page.keyboard.press('Enter');
  }
  await page
    .getByRole('link', { name: 'Perjalanan dinas', exact: true })
    .click();
  await expect(page).toHaveURL(/\/pjd$/);
  const row = page.getByRole('row').filter({ hasText: 'DEMO-PJD-2611-018' });
  await expect(row).toContainText('Verifikasi laporan F-17');
  await expect(row).toContainText('3.750.000');
  await row.getByText('Putera Uji').click();
  await expect(page).toHaveURL(/\/pjd\?detail=trip-1$/);
  const detail = page.locator('.request-detail-page');
  await expect(detail.getByRole('heading', { name: 'Detail pengajuan' })).toBeVisible();
  await expect(detail.getByRole('heading', { name: 'Dokumen perjalanan dinas' })).toBeVisible();
  await expect(detail.getByText('Form pengajuan perjalanan')).toBeVisible();
  await expect(detail.getByText('Laporan realisasi perjalanan')).toBeVisible();
  await expect(
    detail.getByRole('img', { name: 'Struk belanja operasional' }),
  ).toBeVisible();
  await expect(
    detail.getByRole('button', { name: 'Verifikasi laporan' }),
  ).toHaveCount(0);
  await expect(
    detail.getByRole('button', { name: 'Catat kasbon' }),
  ).toHaveCount(0);
  await detail.getByRole('button', { name: 'Kembali ke daftar' }).click();
  await expect(page).toHaveURL(/\/pjd$/);
  await expect(row).toBeVisible();
});

test('login yang ditolak tidak membuka dashboard', async ({ page }) => {
  await mockSupabase(page, true);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Email atau kata sandi tidak valid' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Dashboard PJD.' }),
  ).toHaveCount(0);
});

test('klik tombol daftar menampilkan proses, tidak menggandakan request, dan input bisa diklik', async ({
  page,
}) => {
  await mockSupabase(page);
  let signupCalls = 0;
  await page.route('**/auth/v1/signup', async (route) => {
    signupCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.fulfill({
      json: {
        id: 'signup-user',
        aud: 'authenticated',
        email: 'hinata@example.test',
        created_at: new Date().toISOString(),
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Daftar', exact: true }).click();
  await page.getByLabel('Email').fill('hinata@example.test');
  await page.getByLabel('Nama lengkap').fill('Hinata Hyuga');
  await page.getByLabel('Nomor WhatsApp').fill('081234567890');
  await page.getByPlaceholder('Minimal 8 karakter').fill('password-valid');
  await page.getByLabel('Konfirmasi kata sandi').click();
  await expect(page.getByLabel('Konfirmasi kata sandi')).toBeFocused();
  await page.getByLabel('Konfirmasi kata sandi').fill('password-valid');
  const submit = page.getByRole('button', { name: 'Buat akun' });
  await submit.click();
  await expect(submit).toHaveAttribute('aria-busy', 'true');
  await expect(submit).toBeDisabled();
  await page.getByLabel('Konfirmasi kata sandi').press('Enter');
  await expect(page.getByRole('status')).toContainText(
    'Permintaan akses terkirim. Admin akan meninjau pendaftaran',
  );
  expect(signupCalls).toBe(1);
  await page.getByRole('button', { name: 'Kembali ke masuk' }).click();
  await expect(
    page.getByRole('heading', { name: 'Selamat datang kembali' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('registrasi menampilkan pesan kegagalan Auth', async ({ page }) => {
  await mockSupabase(page, false, 'finance', false, false, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Daftar', exact: true }).click();
  await page.getByLabel('Email').fill('hinata@example.test');
  await page.getByLabel('Nama lengkap').fill('Hinata Hyuga');
  await page.getByLabel('Nomor WhatsApp').fill('081234567890');
  await page.getByPlaceholder('Minimal 8 karakter').fill('password-valid');
  await page.getByLabel('Konfirmasi kata sandi').fill('password-valid');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText(
    'Email sudah terdaftar. Kembali ke Masuk atau gunakan Atur kata sandi untuk akun yang sudah ada.',
  );
});

test('registrasi tanpa verifikasi email langsung menutup sesi Auth', async ({
  page,
}) => {
  await mockSupabase(page, false, 'finance', false, false, false, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Daftar', exact: true }).click();
  await page.getByLabel('Email').fill('hinata@example.test');
  await page.getByLabel('Nama lengkap').fill('Hinata Hyuga');
  await page.getByLabel('Nomor WhatsApp').fill('081234567890');
  await page.getByPlaceholder('Minimal 8 karakter').fill('password-valid');
  await page.getByLabel('Konfirmasi kata sandi').fill('password-valid');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Permintaan akses terkirim. Admin akan meninjau pendaftaran',
  );
  await expect(
    page.getByRole('heading', { name: 'Dashboard PJD.' }),
  ).toHaveCount(0);
});

test('akun Auth tanpa profil karyawan tetap tertahan di layar login', async ({
  page,
}) => {
  await mockSupabase(page, false, 'finance', false, true);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(
    'Akun belum terhubung ke data karyawan aktif',
  );
  await expect(
    page.getByRole('heading', { name: 'Dashboard PJD.' }),
  ).toHaveCount(0);
});

test('menu akun menampilkan profil, pengaturan tema, dan keluar (respons tiruan)', async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page.getByText('Data Supabase terhubung.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Menu akun', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Profil' })).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Pengaturan' }),
  ).toBeVisible();
  await page.getByRole('menuitem', { name: 'Profil' }).click();
  const profile = page.getByRole('dialog', { name: 'Profil' });
  await expect(profile).toContainText('Putera Uji');
  await expect(profile).toContainText('uji@example.com');
  await expect(profile).toContainText('Staf');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu akun', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Pengaturan' }).click();
  const settings = page.getByRole('dialog', { name: 'Pengaturan' });
  await expect(settings).toContainText('Tema tampilan');
  const toggle = settings.getByRole('button', { name: /Gunakan tema/ });
  const before = await page.locator('html').getAttribute('data-theme');
  await toggle.click();
  await expect
    .poll(() => page.locator('html').getAttribute('data-theme'))
    .not.toBe(before);
  await page.keyboard.press('Escape');
  if (isMobile) {
    const nav = page.getByRole('button', { name: 'Buka navigasi' });
    await nav.focus();
    await page.keyboard.press('Enter');
  }
  const sidebar = page.getByLabel('Identitas akun');
  await expect(sidebar).toContainText('Putera Uji');
  await expect(sidebar).toContainText('finance');
  await expect(sidebar.getByRole('button')).toHaveCount(0);
  if (isMobile)
    await page
      .getByRole('button', { name: 'Tutup navigasi' })
      .click({ position: { x: 300, y: 100 } });
  await page.getByRole('button', { name: 'Menu akun', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Keluar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Selamat datang kembali' }),
  ).toBeVisible();
});

test('Finance mengelola karyawan dan menjaga data historis (respons tiruan)', async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page.getByText('Data Supabase terhubung.', { exact: false }),
  ).toBeVisible();
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Buka navigasi' });
    await menu.focus();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('link', { name: 'Karyawan', exact: true }).click();
  await expect(
    page.getByText('belum tersinkron dengan bot', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tambah karyawan' }).click();
  const form = page.getByRole('dialog', { name: 'Tambah karyawan' });
  await form.getByLabel('Nama lengkap').fill('Sakura Haruno');
  await form.getByLabel('Jabatan').fill('Teknisi');
  await form.getByLabel('Nomor WhatsApp').fill('abc');
  await form.getByRole('button', { name: 'Simpan karyawan' }).click();
  await expect(form.getByRole('alert')).toContainText(
    'nomor WhatsApp internasional',
  );
  await form.getByLabel('Nomor WhatsApp').fill('081234567890');
  await form.getByRole('button', { name: 'Simpan karyawan' }).click();
  await expect(form.getByRole('alert')).toContainText(
    'Nomor WhatsApp sudah terdaftar',
  );
  await form.getByLabel('Nomor WhatsApp').fill('081222222222');
  await form.getByRole('button', { name: 'Simpan karyawan' }).click();
  await expect(
    page.getByRole('button', { name: 'Lihat profil Sakura Haruno' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Lihat profil Naruto Uzumaki' })
    .click();
  const detail = page.getByRole('dialog', { name: 'Profil karyawan' });
  await expect(detail).toContainText('Teknisi');
  await detail.getByRole('button', { name: 'Hapus dari daftar' }).click();
  await expect(detail).toContainText('Penghapusan bersifat permanen');
  await detail.getByRole('button', { name: 'Ya, hapus karyawan' }).click();
  await expect(
    page.getByRole('button', { name: 'Lihat profil Naruto Uzumaki' }),
  ).toHaveCount(0);
});

test('staf tidak dapat menambah atau menonaktifkan karyawan (respons tiruan)', async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page, false, 'staff');
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(
    page.getByText('Data Supabase terhubung.', { exact: false }),
  ).toBeVisible();
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Buka navigasi' });
    await menu.focus();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('link', { name: 'Karyawan', exact: true }).click();
  await expect(
    page.getByLabel('Pilih bulan dan tahun dashboard'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Ekspor laporan' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Tambah karyawan' }),
  ).toBeDisabled();
  await page
    .getByRole('button', { name: 'Lihat profil Naruto Uzumaki' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Hapus dari daftar' }),
  ).toHaveCount(0);
});

test('dashboard memuat skema lama dan memfilter bulan serta ekspor (respons tiruan)', async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page, false, 'finance', true);
  await page.goto('/');
  await page.getByLabel('Email').fill('uji@example.com');
  await page.getByPlaceholder('Minimal 8 karakter').fill('test-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.locator('.page-heading-meta')).toHaveCount(0);
  await expect(page.locator('.page-heading-copy')).toHaveCSS('min-height', '64px');
  await expect(page.locator('.heading-actions')).toHaveCSS(
    'min-height',
    isMobile ? '92px' : '40px',
  );
  await expect(page.getByText('Data Supabase terhubung.', { exact: false })).toHaveCount(0);
  await expect(page.locator('.page-heading p')).toHaveCount(0);
  const month = page.getByLabel('Pilih bulan dan tahun dashboard');
  await expect(month).toBeVisible();
  await month.fill('2026-11');
  await expect(
    page.getByRole('row').filter({ hasText: 'DEMO-PJD-2611-018' }),
  ).toBeVisible();
  await expect(page.locator('.nav-item[href="/pjd"] .nav-count')).toHaveText('1');
  await expect(page.locator('.nav-item[href="/reimburse"] .nav-count')).toHaveCount(0);
  await expect(page.locator('.notification-button i')).toHaveCount(1);
  await expect(
    page.locator('.kpi-card').filter({ hasText: 'Total pengajuan' }),
  ).toContainText('01');
  await month.fill('2026-10');
  await expect(
    page.getByRole('row').filter({ hasText: 'DEMO-PJD-2611-018' }),
  ).toHaveCount(0);
  await expect(
    page.locator('.kpi-card').filter({ hasText: 'Total pengajuan' }),
  ).toContainText('00');
  await expect(
    page.getByRole('button', { name: 'Ekspor laporan' }),
  ).toBeDisabled();
  await month.fill('2026-11');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ekspor laporan' }).click();
  expect((await download).suggestedFilename()).toBe('rekap-2026-11.xlsx');
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Buka navigasi' });
    await menu.focus();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('link', { name: 'Karyawan', exact: true }).click();
  await expect(page.locator('.page-heading-meta')).toHaveCount(0);
  await expect(page.locator('.heading-actions')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.page-heading p')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Tambah karyawan' }),
  ).toBeDisabled();
});
