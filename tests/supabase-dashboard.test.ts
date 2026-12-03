import { describe, expect, it, vi } from 'vitest';
import {
  loadDashboard,
  ProfileAccessError,
  readAllPages,
  toRequest,
} from '@/lib/supabase/dashboard';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('integrasi data Supabase', () => {
  it('membaca seluruh halaman data tanpa berhenti di batas 1.000 baris', async () => {
    const ranges: number[][] = [];
    const rows = Array.from({ length: 1001 }, (_, index) => index);
    const result = await readAllPages(async (from, to) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    });
    expect(result.data).toHaveLength(1001);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
  });
  it('memetakan perjalanan dan menghitung total dari item, tanpa menganggap lunas', () => {
    const request = toRequest(
      {
        id: 'trip-1',
        external_id: 'PJD-001',
        employee_id: 'employee-1',
        agenda: 'Kunjungan',
        destination: 'Bandung',
        status: 'Disetujui',
        report_status: 'Menunggu Verifikasi',
        created_at: '2026-11-18T02:00:00Z',
        trip_budget_items: [
          { name: 'Transportasi', amount: 500000 },
          { name: 'Hotel', amount: 800000 },
        ],
        trip_evidence: [],
      },
      {
        id: 'employee-1',
        name: 'Contoh Pengaju',
        department: null,
        position: 'Teknisi',
        wa_number: '628000000000',
        role: 'staff',
        active: true,
      },
      [],
    );
    expect(request).toMatchObject({
      amount: 1300000,
      status: 'Menunggu Verifikasi',
      stage: 'Verifikasi laporan F-17',
      department: 'Teknisi',
      paid: undefined,
    });
  });
  it('mempertahankan status Menunggu Finance dan status lama Menunggu Atasan', () => {
    const base = {
      id: 'trip-1', external_id: 'PJD-001', employee_id: 'employee-1', agenda: 'Kunjungan', destination: 'Bandung',
      report_status: null, created_at: '2026-11-18T02:00:00Z', trip_budget_items: [], trip_evidence: [],
    };
    const employee = { id: 'employee-1', name: 'Contoh', department: null, position: 'Teknisi', wa_number: '628000000000', role: 'staff', active: true };
    expect(toRequest({ ...base, status: 'Menunggu Finance' }, employee, []).status).toBe('Menunggu Finance');
    expect(toRequest({ ...base, status: 'Menunggu Atasan' }, employee, []).status).toBe('Menunggu Atasan');
  });
  it('menolak pembacaan data bila tidak ada pengguna terautentikasi', async () => {
    const from = vi.fn();
    const client = {
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: null }, error: null }),
      },
      from,
    } as unknown as SupabaseClient;
    await expect(loadDashboard(client)).rejects.toThrow(
      'Belum masuk ke Supabase',
    );
    expect(from).not.toHaveBeenCalled();
  });
  it('membedakan profil hilang/nonaktif dari gangguan saat memeriksa profil', async () => {
    const makeClient = (data: unknown, error: unknown) =>
      ({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1' } },
            error: null,
          }),
        },
        from: vi.fn(() => ({
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data, error }) }),
          }),
        })),
      }) as unknown as SupabaseClient;
    await expect(loadDashboard(makeClient(null, null))).rejects.toBeInstanceOf(
      ProfileAccessError,
    );
    await expect(
      loadDashboard(
        makeClient({ employee_id: 'employee-1', active: false }, null),
      ),
    ).rejects.toBeInstanceOf(ProfileAccessError);
    await expect(
      loadDashboard(makeClient(null, { message: 'network unavailable' })),
    ).rejects.toThrow('Status akun belum dapat diperiksa');
  });
  it('menggabungkan data bot dengan seeder dan membuat tautan terbatas untuk foto Supabase', async () => {
    const people = [
      {
        id: 'employee-1',
        name: 'Contoh Pengaju',
        department: 'Teknik',
        position: 'Teknisi',
        wa_number: '628000000000',
        role: 'finance',
        active: true,
      },
    ];
    const trips = [
      {
        id: 'trip-1',
        external_id: 'PJD-001',
        employee_id: 'employee-1',
        agenda: 'Kunjungan',
        destination: 'Bandung',
        status: 'Disetujui',
        report_status: null,
        created_at: '2026-11-18T02:00:00Z',
        trip_budget_items: [{ name: 'Transportasi', amount: 500000 }],
        trip_evidence: [
          { name: 'Bukti', kind: 'foto', storage_path: 'trip-1/bukti.jpg' },
        ],
      },
    ];
    const botRows = [
      { entity: 'user', external_id: '628000000000', payload: { wa_number: '628000000000', name: 'Nama dari Bot', position: 'Teknisi', role: 'staff' } },
      { entity: 'trip', external_id: 'PJD-2026-11-0042', payload: {
        id: 'PJD-2026-11-0042', wa_number: '628000000000', name: 'Nama berbeda', agenda: 'Audit cabang', destination: 'Jakarta',
        depart_date: '2026-11-20', return_date: '2026-11-21', status: 'Disetujui', report_status: 'Menunggu Verifikasi',
        total_budget: 750000, items: [{ name: 'Transportasi', amount: 750000 }], ledger: [], realizations: [],
      } },
    ];
    const query = (table: string) => {
      const builder = {
        order: () => builder,
        range: async () => ({
          data: table === 'employees' ? people : table === 'trips' ? trips : table === 'bot_api_records' ? botRows : [],
          error: null,
        }),
      };
      return builder;
    };
    const client = {
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
      from: vi.fn((table: string) => ({
        select: () =>
          table === 'profiles'
            ? {
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { employee_id: 'employee-1', active: true },
                    error: null,
                  }),
                }),
              }
            : table === 'admin_accounts'
              ? { eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: 'PGRST205' } }) }) }
              : table === 'bot_api_records'
              ? query(table)
              : query(table),
      })),
    } as unknown as SupabaseClient;
    const result = await loadDashboard(client);
    expect(result.requests.find((request) => request.id === 'PJD-001')?.amount).toBe(500000);
    expect(result.requests).toHaveLength(2);
    expect(result.requests.find((request) => request.id === 'PJD-2026-11-0042')).toMatchObject({
      name: 'Nama berbeda',
      amount: 750000,
      stage: 'Verifikasi laporan F-17',
      source: 'bot',
    });
    expect(result.requests.find((request) => request.id === 'PJD-001')?.evidence).toEqual([
      { name: 'Bukti', url: '', storagePath: 'trip-1/bukti.jpg' },
    ]);
  });
  it('membaca skema lama tanpa mengaktifkan pengelolaan karyawan', async () => {
    const legacyEmployee = {
      id: 'employee-1',
      name: 'Finance Uji',
      department: null,
      position: 'Finance',
      wa_number: '628123456789',
      role: 'finance',
    };
    const client = {
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
      from: vi.fn((table: string) => ({
        select: (columns: string) =>
          table === 'profiles'
            ? {
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { employee_id: 'employee-1', active: true },
                    error: null,
                  }),
                }),
              }
            : table === 'admin_accounts'
              ? {
                  eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: 'PGRST205' } }) }),
                }
              : table === 'employees'
              ? (() => {
                  const builder = {
                    order: () => builder,
                    range: async () => columns.includes('active')
                      ? { data: null, error: { code: '42703' } }
                      : { data: [legacyEmployee], error: null },
                  };
                  return builder;
                })()
              : table === 'bot_api_records'
              ? (() => { const builder = { order: () => builder, range: async () => ({ data: null, error: { code: 'PGRST205' } }) }; return builder; })()
              : (() => { const builder = { order: () => builder, range: async () => ({ data: [], error: null }) }; return builder; })(),
      })),
    } as unknown as SupabaseClient;
    const result = await loadDashboard(client);
    expect(result.employeeManagementReady).toBe(false);
    expect(result.employees).toHaveLength(1);
    expect(result.user.name).toBe('Finance Uji');
  });
});
