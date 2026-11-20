// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const financeAuth = '10000000-0000-4000-8000-000000000001';
const staffAuth = '10000000-0000-4000-8000-000000000002';
const legacyFinanceAuth = '10000000-0000-4000-8000-000000000008';
const botFinanceOnlyAuth = '10000000-0000-4000-8000-000000000009';
const staffId = '20000000-0000-4000-8000-000000000002';
const legacyFinanceEmployee = '20000000-0000-4000-8000-000000000008';
const botFinanceOnlyEmployee = '20000000-0000-4000-8000-000000000009';
async function useIdentity(id: string) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key, email text, last_sign_in_at timestamptz, raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;`);
  for (const file of [
    '202611190001_pjd.sql',
    '202611190002_employee_management.sql',
    '202611200001_admin_registration.sql',
    '202611200002_registration_profile_edit.sql',
    '202611200003_unique_registration_and_employee_admin.sql',
    '202611200004_registration_duplicate_check.sql',
    '202611200005_finance_account_access.sql',
  ]) {
    if (file === '202611200005_finance_account_access.sql') {
      await db.exec(`insert into auth.users(id,email) values ('${legacyFinanceAuth}','legacy@example.test');
        insert into public.employees(id,wa_number,name,position,role)
        values ('${legacyFinanceEmployee}','628100000008','Finance Lama','Finance','staff');
        insert into public.profiles(auth_user_id,employee_id)
        values ('${legacyFinanceAuth}','${legacyFinanceEmployee}');
        insert into public.admin_accounts(auth_user_id,role,display_name,email)
        values ('${legacyFinanceAuth}','staff','Finance Lama','legacy@example.test');`);
    }
    const sql = (await readFile(`supabase/migrations/${file}`, 'utf8')).replace(
      /^\uFEFF/,
      '',
    );
    await db.exec(sql);
  }
  await db.exec(`insert into auth.users(id,email) values ('${financeAuth}','finance@example.test'), ('${staffAuth}','staff@example.test');
    insert into public.employees(id,wa_number,name,position,role) values
    ('20000000-0000-4000-8000-000000000001','628100000001','Finance Uji','Finance','finance'),
    ('${staffId}','628100000002','Staf Uji','Staf','staff');
    insert into public.profiles(auth_user_id, employee_id) values
    ('${financeAuth}','20000000-0000-4000-8000-000000000001'), ('${staffAuth}','${staffId}');
    insert into public.trips(external_id,employee_id,destination,agenda,depart_date,return_date,status)
    values ('TEST-HISTORY','${staffId}','Bandung','Tugas','2026-11-01','2026-11-02','Disetujui'),
      ('TEST-FINANCE','20000000-0000-4000-8000-000000000001','Jakarta','Finance','2026-11-03','2026-11-04','Disetujui');`);
  await db.exec(`insert into public.admin_accounts(auth_user_id,role,display_name,email) values ('${financeAuth}','super_admin','Finance Uji','finance@example.test');
    insert into public.admin_accounts(auth_user_id,role,display_name,email) values ('${staffAuth}','finance','Staf Uji','staff@example.test');
    insert into public.registration_requests(auth_user_id,email,full_name,wa_number,position,status)
      values ('${staffAuth}','staff@example.test','Staf Uji','628100000002','','approved');
    insert into auth.users(id,email,raw_user_meta_data) values
      ('10000000-0000-4000-8000-000000000003','candidate@example.test',
       '{"pjd_registration":"true","full_name":"Kandidat","wa_number":"628100000003"}');`);
  await db.exec(`insert into auth.users(id,email) values ('${botFinanceOnlyAuth}','bot-finance@example.test');
    insert into public.employees(id,wa_number,name,position,role)
      values ('${botFinanceOnlyEmployee}','628100000009','Finance Bot Saja','Finance','finance');
    insert into public.profiles(auth_user_id,employee_id)
      values ('${botFinanceOnlyAuth}','${botFinanceOnlyEmployee}');`);
}, 30000);
afterAll(async () => {
  await db.close();
});

describe('aturan database pengelolaan karyawan', () => {
  it('hanya mengizinkan Super Admin menambah dan menonaktifkan karyawan master bot', async () => {
    await useIdentity(staffAuth);
    await expect(
      db.exec(
        "select public.register_employee('Tanpa hak', '6281234567891', 'Staf', null)",
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      db.query('select public.deactivate_employee($1)', [staffId]),
    ).rejects.toMatchObject({ code: '42501' });
    await db.exec('reset role');
  });
  it('mengizinkan Super Admin menambah dan menonaktifkan karyawan dengan audit, menjaga riwayat', async () => {
    await useIdentity(financeAuth);
    const created = await db.query<{ id: string }>(
      "select public.register_employee('Naruto Uzumaki', '6281234567890', 'Teknisi', 'Operasional') as id",
    );
    const id = created.rows[0].id;
    await expect(
      db.exec(
        "select public.register_employee('Duplikat', '6281234567890', 'Staf', null)",
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      db.exec("select public.register_employee('Nama', '123', 'Staf', null)"),
    ).rejects.toMatchObject({ code: '22023' });
    await expect(
      db.exec(
        "select public.deactivate_employee('20000000-0000-4000-8000-000000000001')",
      ),
    ).rejects.toMatchObject({ code: '22023' });
    await db.query('select public.deactivate_employee($1)', [id]);
    await db.query('select public.deactivate_employee($1)', [staffId]);
    await db.exec('reset role');
    const employees = await db.query<{ active: boolean }>(
      'select active from public.employees where id = $1',
      [id],
    );
    const audit = await db.query<{ action: string }>(
      'select action from public.employee_events where employee_id = $1 order by action',
      [id],
    );
    const history = await db.query<{ external_id: string }>(
      'select external_id from public.trips where employee_id = $1',
      [staffId],
    );
    expect(employees.rows[0].active).toBe(false);
    expect(audit.rows.map((row) => row.action)).toEqual([
      'deactivated',
      'registered',
    ]);
    expect(history.rows[0].external_id).toBe('TEST-HISTORY');
  });
  it('mencabut akses Finance yang dinonaktifkan Super Admin', async () => {
    await useIdentity(financeAuth);
    await db.query('select public.set_admin_account_active($1, false)', [staffAuth]);
    await useIdentity(staffAuth);
    await expect(
      db.exec(
        "select public.register_employee('Tanpa hak', '6281234567891', 'Staf', null)",
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      db.query('select public.deactivate_employee($1)', [staffId]),
    ).rejects.toMatchObject({ code: '42501' });
    const data = await db.query('select * from public.trips');
    expect(data.rows).toHaveLength(0);
    await db.exec('reset role');
  });
});

describe('persetujuan pendaftaran admin', () => {
  it('memigrasikan akun aplikasi staff lama ke role Finance', async () => {
    const result = await db.query<{ role: string }>(
      'select role::text from public.admin_accounts where auth_user_id=$1',
      [legacyFinanceAuth],
    );
    expect(result.rows[0].role).toBe('finance');
    const employee = await db.query<{ role: string }>(
      'select role from public.employees where id=$1',
      [legacyFinanceEmployee],
    );
    expect(employee.rows[0].role).toBe('finance');
  });

  it('membatasi daftar akun dan permintaan admin melalui RLS untuk staff', async () => {
    await useIdentity(financeAuth);
    await db.query('select public.set_admin_account_active($1, true)', [staffAuth]);
    await useIdentity(staffAuth);
    const accounts = await db.query<{ auth_user_id: string }>(
      'select auth_user_id from public.admin_accounts order by auth_user_id',
    );
    const requests = await db.query<{ auth_user_id: string }>(
      'select auth_user_id from public.registration_requests order by auth_user_id',
    );
    const trips = await db.query<{ external_id: string }>(
      'select external_id from public.trips order by external_id',
    );
    const employees = await db.query<{ id: string }>(
      'select id from public.employees order by id',
    );
    expect(accounts.rows.map((row) => row.auth_user_id)).toEqual([staffAuth]);
    expect(requests.rows.map((row) => row.auth_user_id)).toEqual([staffAuth]);
    expect(trips.rows.map((row) => row.external_id)).toEqual(['TEST-FINANCE', 'TEST-HISTORY']);
    expect(employees.rows.map((row) => row.id)).toEqual(expect.arrayContaining([
      '20000000-0000-4000-8000-000000000001',
      staffId,
    ]));
    expect(employees.rows.length).toBeGreaterThanOrEqual(2);
    await db.exec('reset role');
  });

  it('tidak memberi akses global berdasarkan role Finance operasional karyawan saja', async () => {
    await useIdentity(botFinanceOnlyAuth);
    const trips = await db.query<{ external_id: string }>(
      'select external_id from public.trips',
    );
    const employees = await db.query<{ id: string }>(
      'select id from public.employees',
    );
    expect(trips.rows).toHaveLength(0);
    expect(employees.rows.map((row) => row.id)).toEqual([botFinanceOnlyEmployee]);
    await db.exec('reset role');
  });

  it('hanya Super Admin yang dapat memutuskan permintaan pendaftaran', async () => {
    await useIdentity(staffAuth);
    await expect(db.query("select public.resolve_registration('10000000-0000-4000-8000-000000000003','approved')"))
      .rejects.toMatchObject({ code: '42501' });
    await expect(db.query("select public.update_employee_profile_details('20000000-0000-4000-8000-000000000002','Teknisi','Proyek')"))
      .rejects.toMatchObject({ code: '42501' });
    await expect(db.query(`select public.set_admin_account_active('${financeAuth}', false)`))
      .rejects.toMatchObject({ code: '42501' });
    await db.exec('reset role');
  });

  it('menolak email atau nomor WhatsApp yang sudah tersimpan pada permintaan pendaftaran', async () => {
    await db.exec('reset role');
    await expect(db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
      ('10000000-0000-4000-8000-000000000004','different@example.test',
       '{"pjd_registration":"true","full_name":"Duplikat WA","wa_number":"08100000003"}')`))
      .rejects.toMatchObject({ code: '23505' });
    await expect(db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
      ('10000000-0000-4000-8000-000000000005','candidate@example.test',
       '{"pjd_registration":"true","full_name":"Duplikat email","wa_number":"628100000005"}')`))
      .rejects.toMatchObject({ code: '23505' });
    await expect(db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
      ('10000000-0000-4000-8000-000000000006','different-employee@example.test',
       '{"pjd_registration":"true","full_name":"Duplikat nomor master","wa_number":"08100000001"}')`))
      .rejects.toMatchObject({ code: '23505' });
    await expect(db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
      ('10000000-0000-4000-8000-000000000007','finance@example.test',
       '{"pjd_registration":"true","full_name":"Duplikat email admin","wa_number":"628100000007"}')`))
      .rejects.toMatchObject({ code: '23505' });
    const failedUsers = await db.query("select id from auth.users where id in ('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000007')");
    expect(failedUsers.rows).toHaveLength(0);
    await db.exec('reset role; set role anon');
    const { rows } = await db.query<{ email_used: boolean; whatsapp_used: boolean }>(
      'select * from public.check_registration_duplicates($1,$2)',
      ['candidate@example.test', '08100000003'],
    );
    expect(rows[0]).toEqual({ email_used: true, whatsapp_used: true });
    const emailOnly = await db.query<{ email_used: boolean; whatsapp_used: boolean }>(
      'select * from public.check_registration_duplicates($1,$2)',
      ['candidate@example.test', '6281234567899'],
    );
    expect(emailOnly.rows[0]).toEqual({ email_used: true, whatsapp_used: false });
    const whatsappOnly = await db.query<{ email_used: boolean; whatsapp_used: boolean }>(
      'select * from public.check_registration_duplicates($1,$2)',
      ['fresh@example.test', '628100000003'],
    );
    expect(whatsappOnly.rows[0]).toEqual({ email_used: false, whatsapp_used: true });
    await db.exec('reset role');
  });

  it('approval membuat akun Finance dan identitas karyawan Finance untuk master bot', async () => {
    await useIdentity(financeAuth);
    const result = await db.query<{ employee_id: string }>(
      "select public.resolve_registration('10000000-0000-4000-8000-000000000003','approved') as employee_id",
    );
    const employeeId = result.rows[0].employee_id;
    await db.exec('reset role');
    const account = await db.query<{ role: string; active: boolean }>(
      "select role::text, active from public.admin_accounts where auth_user_id='10000000-0000-4000-8000-000000000003'",
    );
    const employee = await db.query<{ role: string; name: string; wa_number: string }>(
      'select role, name, wa_number from public.employees where id=$1', [employeeId],
    );
    expect(account.rows[0]).toEqual({ role: 'finance', active: true });
    expect(employee.rows[0]).toEqual({ role: 'finance', name: 'Kandidat', wa_number: '628100000003' });
    const blankDetails = await db.query<{ position: string; department: string | null }>(
      'select position, department from public.employees where id=$1', [employeeId],
    );
    expect(blankDetails.rows[0]).toEqual({ position: '', department: null });
    await db.query('select public.update_employee_profile_details($1,$2,$3)', [employeeId, 'Analis', 'Operasional']);
    const editedDetails = await db.query<{ position: string; department: string | null }>(
      'select position, department from public.employees where id=$1', [employeeId],
    );
    expect(editedDetails.rows[0]).toEqual({ position: 'Analis', department: 'Operasional' });
    await db.query('select public.deactivate_employee($1)', [employeeId]);
    await expect(db.exec("insert into public.admin_accounts(auth_user_id,role) values ('10000000-0000-4000-8000-000000000004','root')"))
      .rejects.toMatchObject({ code: '22P02' });
  });
});
