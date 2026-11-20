import { describe, expect, it } from 'vitest';
import { mapBotRecords, type BotApiRecord } from '@/lib/bot-api';

describe('pemetaan mirror API bot', () => {
  it('menggabungkan PJD F-16/F-17 dan reimburse dengan baris lain memakai ID bot', () => {
    const records: BotApiRecord[] = [
      { entity: 'user', external_id: '628111111111', payload: { wa_number: '628111111111', name: 'Ayu Bot', position: 'Engineer', role: 'staff' } },
      { entity: 'trip', external_id: 'PJD-2026-11-0003', payload: {
        id: 'PJD-2026-11-0003', wa_number: '628111111111', name: 'Nama lama', agenda: 'Visit client', destination: 'Bandung',
        depart_date: '2026-11-20', return_date: '2026-11-21', days: 2, status: 'Disetujui', report_status: 'Menunggu Verifikasi',
        total_budget: 500000, items: [{ name: 'Kereta', category: 'Transportasi', amount: 500000 }],
        pdf_url: 'https://drive.test/f16', report_pdf_url: 'https://drive.test/f17',
        ledger: [{ kind: 'PENCAIRAN', amount: 740000, note: 'Kasbon' }],
        realizations: [{ description: 'Hotel', category: 'Akomodasi', amount: 300000, evidence_type: 'struk', is_assumption: false }],
        settlement: { kasbon: 740000, realisasi: 300000, selisih: -440000, pelunasan: 0, lunas: false },
      } },
      { entity: 'receipt', external_id: 'RMB-2026-11-0007', payload: {
        id: 'RMB-2026-11-0007', wa_number: '628111111111', receipt_date: '2026-11-17', vendor: 'Pertamina',
        purpose: 'Bensin perjalanan', category: 'Transportasi', items: [{ name: 'Pertamax', qty: 2, price: 100000 }],
        total: 200000, status: 'Menunggu', photo_url: 'https://drive.test/photo', trip_id: 'PJD-2026-11-0003',
      } },
    ];
    const mapped = mapBotRecords(records, [], '2026-11-20');
    expect(mapped.requests).toHaveLength(2);
    expect(mapped.requests).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'PJD-2026-11-0003', name: 'Ayu Bot', kind: 'PJD', stage: 'Verifikasi laporan F-17',
        amount: 500000, botTrip: expect.objectContaining({ days: 2, settlement: expect.objectContaining({ lunas: false }) }),
        evidence: expect.arrayContaining([
          expect.objectContaining({ name: 'Form pengajuan F-16', externalLink: true }),
          expect.objectContaining({ name: 'Struk RMB-2026-11-0007', url: 'https://drive.test/photo', externalLink: true }),
        ]),
      }),
      expect.objectContaining({
        id: 'RMB-2026-11-0007', name: 'Ayu Bot', kind: 'Reimburse', amount: 200000,
        items: [expect.objectContaining({ label: 'Pertamax', quantity: 2, unitPrice: 100000, amount: 200000 })],
        botReceipt: expect.objectContaining({ tripId: 'PJD-2026-11-0003' }),
      }),
    ]));
    expect(mapped.employees).toHaveLength(1);
    expect(mapped.employees[0]).toMatchObject({ id: 'bot:628111111111', source: 'bot', position: 'Engineer' });
  });

  it('mempertahankan ID karyawan Supabase dan departemennya saat user bot cocok nomor WhatsApp', () => {
    const mapped = mapBotRecords(
      [{ entity: 'user', external_id: '628122222222', payload: { wa_number: '628122222222', name: 'Nama Bot', position: 'Finance', role: 'finance' } }],
      [{ id: 'employee-1', name: 'Nama Lama', position: 'Staff', role: 'staff', department: 'Keuangan', whatsapp: '628122222222' }],
      '2026-11-20',
    );
    expect(mapped.employees).toEqual([
      expect.objectContaining({ id: 'employee-1', name: 'Nama Bot', position: 'Finance', department: 'Keuangan', source: 'bot' }),
    ]);
  });

  it('mencatat nama dan waktu pengambil keputusan dari detail dan audit PJD', () => {
    const mapped = mapBotRecords([
      { entity: 'user', external_id: '628111111111', payload: { wa_number: '628111111111', name: 'Ayu Finance' } },
      { entity: 'trip', external_id: 'PJD-2026-11-0004', payload: {
        status: 'Disetujui', approved_by: '628111111111', decided_at: '2026-11-20 10:00:00',
        report_status: 'Ditolak', reject_reason: 'Bukti tidak lengkap',
      } },
      { entity: 'trip_audit', external_id: 'audit-1', payload: {
        trip_id: 'PJD-2026-11-0004', actor: '628111111111', action: 'status:Ditolak', ts: '2026-11-21 11:00:00',
        detail: 'report_status:Ditolak',
      } },
    ], [], '2026-11-20');

    expect(mapped.requests[0].botTrip).toMatchObject({
      approvedBy: 'Ayu Finance', approvedAt: '2026-11-20 10:00:00',
      reportRejectedBy: 'Ayu Finance', reportRejectedAt: '2026-11-21 11:00:00',
    });
  });
});
