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
});
