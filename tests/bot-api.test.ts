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
          expect.objectContaining({ name: 'Laporan realisasi F-17', url: 'https://drive.test/f17', externalLink: true }),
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

  it('mengambil dokumen F-16 dan F-17 dari audit jika URL tidak ada di payload detail', () => {
    const mapped = mapBotRecords([
      { entity: 'trip', external_id: 'PJD-2026-11-0005', payload: { status: 'Disetujui', report_status: 'Disetujui' } },
      { entity: 'trip_audit', external_id: 'upload-f16', payload: {
        trip_id: 'PJD-2026-11-0005', action: 'drive_f16_uploaded', detail: 'https://drive.test/f16', ts: '2026-11-20 10:00:00',
      } },
      { entity: 'trip_audit', external_id: 'upload-f17', payload: {
        trip_id: 'PJD-2026-11-0005', action: 'drive_f17_uploaded', detail: 'https://drive.test/f17', ts: '2026-11-21 10:00:00',
      } },
    ], [], '2026-11-20');

    expect(mapped.requests[0].evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Form pengajuan F-16', url: 'https://drive.test/f16' }),
      expect.objectContaining({ name: 'Laporan realisasi F-17', url: 'https://drive.test/f17' }),
    ]));
  });

  it('memetakan dokumen F-16/F-17/F-18 dan menampilkan foto bukti tersimpan sebagai gambar', () => {
    const mapped = mapBotRecords([{
      entity: 'trip', external_id: 'PJD-2026-11-0006', payload: {
        id: 'PJD-2026-11-0006', status: 'Disetujui', report_status: 'Disetujui',
        documents: {
          f16: { status: 'Disetujui', available: true, filename: 'f16.pdf', mime: 'application/pdf', storage_path: 'bot/trips/6/documents/f16/f16.pdf', storage_url: 'https://storage.test/f16' },
          f17: { status: 'Disetujui', available: true, filename: 'f17.pdf', mime: 'application/pdf', storage_path: 'bot/trips/6/documents/f17/f17.pdf', storage_url: 'https://storage.test/f17' },
          f18: { status: 'Selesai', available: true, filename: 'f18.pdf', mime: 'application/pdf', storage_path: 'bot/trips/6/documents/f18/f18.pdf', storage_url: 'https://storage.test/f18' },
        },
        realizations: [{
          id: 1, description: 'Bensin', category: 'Transport Lokal', amount: 300000,
          evidence_type: 'photo', is_assumption: false,
          evidence: { filename: 'bensin.jpg', mime: 'image/jpeg', storage_path: 'bot/trips/6/realizations/1/bensin.jpg', storage_url: 'https://storage.test/bensin' },
        }],
        linked_receipt_files: [{
          receipt_id: 'RMB-2026-11-0006', filename: 'struk.jpg', mime: 'image/jpeg',
          storage_path: 'bot/receipts/6/photo/struk.jpg', storage_url: 'https://storage.test/struk', drive_url: null,
        }],
      },
    }], [], '2026-11-26');
    const request = mapped.requests[0];

    expect(request.botTrip?.documents).toMatchObject({
      f16: { status: 'Disetujui', filename: 'f16.pdf', url: 'https://storage.test/f16' },
      f17: { status: 'Disetujui', filename: 'f17.pdf', url: 'https://storage.test/f17' },
      f18: { status: 'Selesai', filename: 'f18.pdf', url: 'https://storage.test/f18' },
    });
    expect(request.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Form pengajuan F-16', url: 'https://storage.test/f16' }),
      expect.objectContaining({ name: 'Laporan realisasi F-17', url: 'https://storage.test/f17' }),
      expect.objectContaining({ name: 'Laporan hasil perjalanan F-18', url: 'https://storage.test/f18' }),
      expect.objectContaining({ name: 'bensin.jpg', url: 'https://storage.test/bensin', externalLink: false }),
      expect.objectContaining({ name: 'struk.jpg', url: 'https://storage.test/struk', externalLink: false }),
    ]));
  });

  it('menggunakan path Storage foto struk hasil mirror Supabase', () => {
    const mapped = mapBotRecords([{
      entity: 'receipt', external_id: 'RMB-2026-11-0008', payload: {
        id: 'RMB-2026-11-0008', status: 'Menunggu', total: 125000,
        photo_storage_path: 'bot/receipts/RMB-2026-11-0008/photo/struk.jpg',
        photo_filename: 'struk.jpg', photo_mime: 'image/jpeg',
      },
    }], [], '2026-11-26');

    expect(mapped.requests[0].evidence).toEqual([
      expect.objectContaining({
        name: 'struk.jpg', mime: 'image/jpeg',
        storagePath: 'bot/receipts/RMB-2026-11-0008/photo/struk.jpg',
        externalLink: false,
      }),
    ]);
  });

  it('menampilkan tautan Drive cadangan dokumen dan thumbnail struk bot', () => {
    const mapped = mapBotRecords([
      { entity: 'receipt', external_id: 'RMB-DRIVE', payload: {
        id: 'RMB-DRIVE', name: 'Ayu Bot', status: 'Menunggu', total: 125000,
        photo_url: 'https://drive.google.com/file/d/receipt-image-123/view?usp=sharing',
      } },
      { entity: 'trip', external_id: 'PJD-DRIVE', payload: {
        id: 'PJD-DRIVE', status: 'Disetujui', documents: {
          f16: { status: 'Disetujui', available: false, drive_url: 'https://drive.google.com/file/d/f16-document-123/view' },
        },
      } },
    ], [], '2026-11-26');

    expect(mapped.requests.find((request) => request.kind === 'Reimburse')?.evidence).toEqual([
      expect.objectContaining({
        name: 'Foto struk',
        url: 'https://drive.google.com/file/d/receipt-image-123/view?usp=sharing',
        previewUrl: 'https://drive.google.com/thumbnail?id=receipt-image-123&sz=w1200',
      }),
    ]);
    expect(mapped.requests.find((request) => request.kind === 'PJD')?.botTrip?.documents?.f16).toMatchObject({
      url: 'https://drive.google.com/file/d/f16-document-123/view',
      available: false,
    });
  });

  it('tetap menampilkan catatan file bila mirror Supabase gagal dan memakai Drive sebagai cadangan', () => {
    const mapped = mapBotRecords([
      { entity: 'receipt', external_id: 'RMB-MIRROR-ERROR', payload: {
        id: 'RMB-MIRROR-ERROR', status: 'Menunggu', total: 85000,
        photo_mirror_error: 'File bot merespons HTTP 404.',
        photo_url: 'https://drive.google.com/file/d/receipt-backup-123/view',
      } },
      { entity: 'trip', external_id: 'PJD-MIRROR-ERROR', payload: {
        id: 'PJD-MIRROR-ERROR', status: 'Disetujui', documents: {
          f16: { status: 'Disetujui', available: true, mirror_error: 'File bot merespons HTTP 404.' },
        },
        realizations: [{ description: 'Taksi', evidence: { filename: 'taksi.jpg', mime: 'image/jpeg', mirror_error: 'File bot merespons HTTP 404.' } }],
      } },
    ], [], '2026-11-26');

    expect(mapped.requests.find((request) => request.kind === 'Reimburse')?.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Foto struk', mirrorError: 'File bot merespons HTTP 404.' }),
      expect.objectContaining({ name: 'Foto struk', url: 'https://drive.google.com/file/d/receipt-backup-123/view' }),
    ]));
    expect(mapped.requests.find((request) => request.kind === 'PJD')).toMatchObject({
      botTrip: { documents: { f16: { available: true, mirrorError: 'File bot merespons HTTP 404.' } } },
      evidence: expect.arrayContaining([expect.objectContaining({ name: 'taksi.jpg', mirrorError: 'File bot merespons HTTP 404.' })]),
    });
  });
});
