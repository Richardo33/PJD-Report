import { describe, expect, it } from 'vitest';
import { mapBotRecords, type BotApiRecord } from '@/lib/bot-api';

describe('arsip bot', () => {
  it('mempertahankan nama pemohon dan penyetuju setelah mereka dikeluarkan dari master aktif', () => {
    const records: BotApiRecord[] = [
      {
        entity: 'trip',
        external_id: 'PJD-2026-11-0001',
        payload: {
          wa_number: '628111111111', name: 'Nama saat mengajukan', status: 'Disetujui',
          created_at: '2026-11-28 10:00:00', total_budget: 100000,
          approved_by: '628222222222', items: [],
        },
      },
      {
        entity: 'trip_audit',
        external_id: 'approval-1',
        payload: {
          trip_id: 'PJD-2026-11-0001', actor: '628222222222',
          actor_name: 'Nama Finance Tersimpan', action: 'trip_approved',
          ts: '2026-11-28 11:00:00',
        },
      },
    ];

    const mapped = mapBotRecords(records, [], '2026-11-29');
    expect(mapped.requests[0].name).toBe('Nama saat mengajukan');
    expect(mapped.requests[0].botTrip?.approvedBy).toBe('Nama Finance Tersimpan');
    expect(mapped.audit[0].actor).toBe('Nama Finance Tersimpan');
    expect(mapped.audit[0].channel).toBe('Telegram');
  });
  it('keeps an explicit audit source for future integrations', () => {
    const records: BotApiRecord[] = [{
      entity: 'receipt_audit', external_id: 'payment-1',
      payload: { receipt_id: 'RMB-2026-11-0001', actor: '628111111111', action: 'receipt_paid', ts: '2026-11-28 11:00:00', channel: 'WhatsApp' },
    }];
    expect(mapBotRecords(records, [], '2026-11-29').audit[0].channel).toBe('WhatsApp');
  });
  it('preserves Finance F-16 status and uses acknowledged_by instead of the selected supervisor', () => {
    const mapped = mapBotRecords([{
      entity: 'trip', external_id: 'PJD-2026-12-0001', payload: {
        wa_number: '628111111111', name: 'Pengaju', status: 'Menunggu Finance', acknowledger: '628222222222',
        acknowledged_by: '628333333333', created_at: '2026-12-03 09:00:00', total_budget: 100000, items: [],
      },
    }, {
      entity: 'summary', external_id: '2026-12', source_updated_at: '2026-12-03T02:00:00Z',
      payload: { trips_waiting: { atasan: 1, direktur: 2, finance: 3 } },
    }], [], '2026-12-03');
    expect(mapped.requests[0]).toMatchObject({
      status: 'Menunggu Finance',
      stage: 'Menunggu Finance · F-16',
      botTrip: { acknowledgedBy: '628333333333', supervisorName: '628222222222' },
    });
    expect(mapped.waitingFinanceCount).toBe(3);
  });
});
