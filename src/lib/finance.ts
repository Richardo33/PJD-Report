import type { FinanceRequest, RequestStatus } from '@/types/finance';
export const rupiah = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
export const shortDate = (value: string) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value + 'T00:00:00+07:00'));
export function filterRequests(
  requests: FinanceRequest[],
  search: string,
  status: string,
  kind: string,
  month = '',
) {
  const term = search.toLocaleLowerCase('id');
  return requests.filter(
    (r) =>
      (!month || r.date.startsWith(month)) &&
      (status === 'Semua status' || r.status === status) &&
      (kind === 'Semua' || r.kind === kind) &&
      `${r.id} ${r.name} ${r.title}`.toLocaleLowerCase('id').includes(term),
  );
}
export function isPendingStatus(status: RequestStatus) {
  return status === 'Menunggu' || status.startsWith('Menunggu ');
}
export function canDecide(request: FinanceRequest) {
  if (request.kind === 'Reimburse') return request.status === 'Menunggu';
  const stage = request.stage.toLocaleLowerCase('id');
  return (
    (request.status === 'Menunggu Finance' && stage.includes('f-16')) ||
    (request.status === 'Menunggu Verifikasi' && request.stage === 'Verifikasi laporan F-17') ||
    (request.status === 'Menunggu' && request.stage === 'Verifikasi laporan F-17')
  );
}
export function pendingCountForKind(
  requests: FinanceRequest[],
  kind: FinanceRequest['kind'],
) {
  return requests.filter((request) => request.kind === kind && canDecide(request)).length;
}
export function formatBadgeCount(count: number) {
  return count > 99 ? '99+' : String(count);
}
export function decideRequest(
  request: FinanceRequest,
  status: RequestStatus,
  reason: string,
): FinanceRequest {
  if (!canDecide(request))
    throw new Error('Pengajuan ini tidak dapat diputuskan oleh Finance.');
  if (status === 'Ditolak' && !reason.trim())
    throw new Error('Alasan penolakan wajib diisi.');
  if (status !== 'Disetujui' && status !== 'Ditolak')
    throw new Error('Keputusan tidak valid.');
  return {
    ...request,
    status: status === 'Disetujui' && request.kind === 'PJD' && request.status === 'Menunggu Finance'
      ? 'Menunggu Direktur'
      : status,
    stage: status === 'Ditolak'
      ? reason.trim()
      : request.kind === 'PJD'
        ? request.status === 'Menunggu Finance' && status === 'Disetujui'
          ? 'Menunggu Direktur · F-16'
          : 'Menunggu atasan · F-17'
        : 'Selesai ditinjau',
  };
}
export async function downloadReport(
  requests: FinanceRequest[],
  month: string,
  demo = true,
  endMonth = month,
  employeeName?: string,
) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const sheets = buildReportSheets(requests, month, endMonth, employeeName);
  await writeExcelFile(sheets, { fontFamily: 'Aptos', fontSize: 11 })
    .toFile(reportFilename(month, endMonth, employeeName, demo));
}

const reportHeader = (value: string) => ({
  value,
  type: String,
  fontWeight: 'bold' as const,
  textColor: '#FFFFFF',
  backgroundColor: '#1F4E79',
  align: 'center' as const,
  alignVertical: 'center' as const,
  wrap: true,
});
const reportAmount = (value: number) => ({
  value,
  type: Number,
  format: '"Rp" #,##0',
});
const reportDate = (value: string) => ({
  value: new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
  type: Date,
  format: 'dd mmm yyyy',
});
const reportMonthLabel = (value: string) => new Intl.DateTimeFormat('id-ID', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${value}-01T00:00:00.000Z`));

export function reportFilename(startMonth: string, endMonth: string, employeeName?: string, demo = false) {
  const period = startMonth === endMonth ? startMonth : `${startMonth}-sampai-${endMonth}`;
  const person = employeeName?.trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('id').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `rekap-${demo ? 'demo-' : ''}${period}${person ? `-${person}` : ''}.xlsx`;
}

export function buildReportSheets(
  requests: FinanceRequest[],
  startMonth: string,
  endMonth: string,
  employeeName?: string,
) {
  const selected = requests.filter((request) => {
    const requestMonth = request.date.slice(0, 7);
    return requestMonth >= startMonth && requestMonth <= endMonth
      && (!employeeName || request.name === employeeName);
  });
  const isDemo = (request: FinanceRequest) => request.source === 'seed' || request.id.startsWith('DEMO-');
  const demoRequests = selected.filter(isDemo);
  const realRequests = selected.filter((request) => !isDemo(request));
  const pjd = realRequests.filter((request) => request.kind === 'PJD');
  const reimburse = realRequests.filter((request) => request.kind === 'Reimburse');
  const countAndAmount = (items: FinanceRequest[]) => [items.length, items.reduce((total, item) => total + item.amount, 0)];
  const summaryRows: (string | number | object | null)[][] = [
    [{ value: 'Rekap Pengajuan Perjalanan Dinas & Reimburse', columnSpan: 4, fontSize: 16, fontWeight: 'bold' }, null, null, null],
    [{ value: `Periode: ${reportMonthLabel(startMonth)}${startMonth === endMonth ? '' : ` – ${reportMonthLabel(endMonth)}`}`, columnSpan: 4, fontWeight: 'bold' }, null, null, null],
    [{ value: employeeName ? `Karyawan: ${employeeName}` : 'Karyawan: Semua karyawan', columnSpan: 4 }, null, null, null],
    [{ value: 'Nominal PJD adalah anggaran yang diajukan, bukan realisasi.', columnSpan: 4, fontStyle: 'italic', textColor: '#666666' }, null, null, null],
    ['Kelompok', 'Jumlah', 'Total Nominal', 'Keterangan'].map(reportHeader),
  ];
  const summaryCategory = (label: string, items: FinanceRequest[], note: string) => {
    const [count, amount] = countAndAmount(items);
    summaryRows.push([label, { value: count, align: 'center' }, reportAmount(amount), note]);
  };
  summaryCategory('Reimburse – disetujui, belum lunas', reimburse.filter((r) => r.status === 'Disetujui' && r.paid !== true), 'Kewajiban pembayaran perusahaan');
  summaryCategory('Reimburse – menunggu keputusan', reimburse.filter((r) => isPendingStatus(r.status)), 'Menunggu proses Finance');
  summaryCategory('Reimburse – ditolak atau dibatalkan', reimburse.filter((r) => r.status === 'Ditolak' || r.status === 'Dibatalkan'), 'Tidak masuk kewajiban pembayaran');
  summaryCategory('Reimburse – sudah dibayar', reimburse.filter((r) => r.status === 'Disetujui' && r.paid === true), 'Pembayaran selesai');
  summaryCategory('PJD – disetujui', pjd.filter((r) => r.status === 'Disetujui'), 'Total anggaran');
  summaryCategory('PJD – menunggu keputusan', pjd.filter((r) => isPendingStatus(r.status)), 'Total anggaran');
  summaryCategory('PJD – ditolak', pjd.filter((r) => r.status === 'Ditolak'), 'Tidak masuk total disetujui');
  summaryCategory('PJD – dibatalkan', pjd.filter((r) => r.status === 'Dibatalkan'), 'Tidak masuk total disetujui');
  if (demoRequests.length) summaryCategory('Data DEMO (dikecualikan)', demoRequests, 'Data contoh; dirinci di sheet Data Demo');

  const pjdHeader = ['No', 'ID', 'Tanggal Pengajuan', 'Pengaju', 'Nominal Anggaran', 'Status Persetujuan', 'Keterangan'].map(reportHeader);
  const pjdRows = pjd.map((request, index) => [
    { value: index + 1, align: 'center' }, request.id, reportDate(request.date), request.name,
    reportAmount(request.amount), request.status,
    request.status === 'Dibatalkan' ? 'Tidak masuk total rekap' : request.status === 'Ditolak' ? 'Tidak masuk total disetujui' : '',
  ]);
  const pjdApproved = pjd.filter((r) => r.status === 'Disetujui').reduce((sum, r) => sum + r.amount, 0);
  const pjdPending = pjd.filter((r) => isPendingStatus(r.status)).reduce((sum, r) => sum + r.amount, 0);
  const pjdRowsWithTotals: (string | number | object | null)[][] = [pjdHeader, ...pjdRows, [null, null, null, null, null, null, null], [null, null, null, { value: 'Total disetujui:', fontWeight: 'bold' }, { ...reportAmount(pjdApproved), fontWeight: 'bold' }], [null, null, null, { value: 'Total menunggu:', fontWeight: 'bold' }, { ...reportAmount(pjdPending), fontWeight: 'bold' }]];

  const reimburseHeader = ['No', 'ID', 'Tanggal', 'Pengaju', 'Nominal', 'Status Persetujuan', 'Status Pembayaran', 'Keterangan'].map(reportHeader);
  const reimburseRows = reimburse.map((request, index) => [
    { value: index + 1, align: 'center' }, request.id, reportDate(request.date), request.name,
    reportAmount(request.amount), request.status,
    request.paid == null ? 'Belum tersedia' : request.paid ? 'Lunas' : 'Belum lunas',
    request.status !== 'Disetujui' ? 'Tidak masuk kewajiban pembayaran' : request.paid ? 'Pembayaran selesai' : 'Menunggu pembayaran oleh Finance',
  ]);
  const unpaidReimburse = reimburse.filter((r) => r.status === 'Disetujui' && r.paid !== true).reduce((sum, r) => sum + r.amount, 0);
  const reimburseRowsWithTotals: (string | number | object | null)[][] = [reimburseHeader, ...reimburseRows, [null, null, null, { value: 'Total belum lunas:', fontWeight: 'bold' }, { ...reportAmount(unpaidReimburse), fontWeight: 'bold' }]];

  const sheets = [
    { data: summaryRows, sheet: 'Ringkasan', columns: [{ width: 42 }, { width: 12 }, { width: 20 }, { width: 46 }], stickyRowsCount: 5, showGridLines: false },
    { data: pjdRowsWithTotals, sheet: 'PJD', columns: [{ width: 6 }, { width: 22 }, { width: 21 }, { width: 34 }, { width: 20 }, { width: 22 }, { width: 34 }], stickyRowsCount: 1, showGridLines: false },
    { data: reimburseRowsWithTotals, sheet: 'Reimburse', columns: [{ width: 6 }, { width: 22 }, { width: 18 }, { width: 34 }, { width: 18 }, { width: 22 }, { width: 22 }, { width: 38 }], stickyRowsCount: 1, showGridLines: false },
  ];
  if (demoRequests.length) {
    const demoRows = demoRequests.map((request, index) => [
      { value: index + 1, align: 'center' }, request.id, reportDate(request.date), request.name,
      reportAmount(request.amount), request.status,
    ]);
    sheets.push({
      data: [[{ value: 'Baris-baris berikut berasal dari data contoh (DEMO) dan dikecualikan dari rekap utama.', columnSpan: 6 }, null, null, null, null, null], ['No', 'ID', 'Tanggal', 'Pengaju', 'Nominal', 'Status Persetujuan'].map(reportHeader), ...demoRows],
      sheet: 'Data Demo', columns: [{ width: 6 }, { width: 24 }, { width: 18 }, { width: 32 }, { width: 18 }, { width: 24 }], stickyRowsCount: 3, showGridLines: false,
    });
  }
  return sheets;
}
