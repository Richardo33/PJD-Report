// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const financeAuth = '10000000-0000-4000-8000-000000000001';
const staffAuth = '10000000-0000-4000-8000-000000000002';
const staffId = '20000000-0000-4000-8000-000000000002';
async function useIdentity(id: string) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;`);
  for (const file of [
    '202611190001_pjd.sql',
    '202611190002_employee_management.sql',
  ]) {
    const sql = (await readFile(`supabase/migrations/${file}`, 'utf8')).replace(
      /^\uFEFF/,
      '',
    );
    await db.exec(sql);
  }
  await db.exec(`insert into auth.users(id) values ('${financeAuth}'), ('${staffAuth}');
    insert into public.employees(id,wa_number,name,position,role) values
    ('20000000-0000-4000-8000-000000000001','628100000001','Finance Uji','Finance','finance'),
    ('${staffId}','628100000002','Staf Uji','Staf','staff');
    insert into public.profiles(auth_user_id, employee_id) values
    ('${financeAuth}','20000000-0000-4000-8000-000000000001'), ('${staffAuth}','${staffId}');
    insert into public.trips(external_id,employee_id,destination,agenda,depart_date,return_date,status)
    values ('TEST-HISTORY','${staffId}','Bandung','Tugas','2026-11-01','2026-11-02','Disetujui');`);
}, 30000);
afterAll(async () => {
  await db.close();
});

describe('aturan database pengelolaan karyawan', () => {
  it('menolak penambahan dan penonaktifan oleh staf aktif', async () => {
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
  it('mengizinkan Finance menambah dan menonaktifkan staff dengan audit, menjaga riwayat', async () => {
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
  it('menolak akses staff yang telah nonaktif, termasuk menambah atau menghapus', async () => {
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
