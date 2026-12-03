import { describe, expect, it } from 'vitest';
import { initialRequests } from './finance-fixture';
import {
  canDecide,
  buildReportSheets,
  decideRequest,
  filterRequests,
  formatBadgeCount,
  pendingCountForKind,
  reportFilename,
} from '@/lib/finance';
describe('Finance demo behavior', () => {
  it('filters search, month, kind and status together', () => {
    expect(
      filterRequests(
        initialRequests,
        'Ilham',
        'Menunggu',
        'Reimburse',
        '2026-11',
      ).map((r) => r.id),
    ).toEqual(['RMB-2611-041']);
    expect(
      filterRequests(initialRequests, '', 'Semua status', 'Semua', '2026-10'),
    ).toEqual([]);
  });
  it('requires a meaningful rejection reason', () => {
    expect(() => decideRequest(initialRequests[0], 'Ditolak', '  ')).toThrow(
      'Alasan',
    );
  });
  it('preserves payment status independently from approval', () => {
    const result = decideRequest(initialRequests[1], 'Disetujui', '');
    expect(result.paid).toBe(false);
    expect(result.stage).toBe('Menunggu atasan · F-17');
  });
  it('blocks Director and supervisor steps for Finance', () => {
    expect(canDecide(initialRequests[7])).toBe(false);
    expect(() => decideRequest(initialRequests[7], 'Disetujui', '')).toThrow();
  });
  it('lets Finance acknowledge new F-16 requests but leaves old supervisor requests alone', () => {
    const waitingFinance = { ...initialRequests[7], status: 'Menunggu Finance' as const, stage: 'Menunggu Finance · F-16' };
    const acknowledged = decideRequest(waitingFinance, 'Disetujui', '');
    expect(canDecide(waitingFinance)).toBe(true);
    expect(acknowledged.status).toBe('Menunggu Direktur');
    expect(acknowledged.stage).toBe('Menunggu Direktur · F-16');
    expect(canDecide(initialRequests[7])).toBe(false);
    expect(filterRequests([waitingFinance], '', 'Menunggu Finance', 'PJD')).toEqual([waitingFinance]);
  });
  it('counts only actionable items per tab and caps notification badges at 99+', () => {
    expect(pendingCountForKind(initialRequests, 'Reimburse')).toBe(2);
    expect(pendingCountForKind(initialRequests, 'PJD')).toBe(1);
    expect(formatBadgeCount(0)).toBe('0');
    expect(formatBadgeCount(99)).toBe('99');
    expect(formatBadgeCount(100)).toBe('99+');
  });
  it('does not allow a second decision or mutate its input', () => {
    const approved = decideRequest(initialRequests[0], 'Disetujui', '');
    expect(initialRequests[0].status).toBe('Menunggu');
    expect(() => decideRequest(approved, 'Ditolak', 'Alasan')).toThrow();
  });
  it('exports a report workbook using the selected period and employee filters', () => {
    const personRequests = initialRequests.filter((request) => request.name === 'Feri');
    const sheets = buildReportSheets(personRequests, '2026-11', '2026-12', 'Feri');
    expect(sheets.map((sheet) => sheet.sheet)).toEqual(['Ringkasan', 'PJD', 'Reimburse']);
    expect(sheets[0].data[2][0]).toMatchObject({ value: 'Karyawan: Feri' });
    expect(sheets[2].data[1][1]).toBe(personRequests[0].id);
    expect(reportFilename('2026-01', '2026-12', 'Siti Syarah')).toBe(
      'rekap-2026-01-sampai-2026-12-siti-syarah.xlsx',
    );
  });
  it('separates demo records from the operational report sheets', () => {
    const demoRequest = { ...initialRequests[0], id: 'DEMO-RMB-001', source: 'seed' as const };
    const sheets = buildReportSheets([initialRequests[0], demoRequest], '2026-11', '2026-11');
    expect(sheets.map((sheet) => sheet.sheet)).toEqual(['Ringkasan', 'PJD', 'Reimburse', 'Data Demo']);
    expect(sheets[2].data.some((row) => row[1] === demoRequest.id)).toBe(false);
    expect(sheets[3].data[2][1]).toBe(demoRequest.id);
  });
});
