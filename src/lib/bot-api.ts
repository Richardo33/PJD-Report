import type { AuditEntry, Employee, EvidenceFile, FinanceRequest } from '@/types/finance';

export type BotApiRecord = {
  entity: string;
  external_id: string;
  payload: Record<string, unknown>;
};

type BotItem = { name?: string; category?: string; amount?: number; qty?: number; price?: number };
type BotUser = { wa_number?: string; name?: string; position?: string; role?: string; registered_at?: string; registered_by?: string };
type BotAudit = { ts?: string; actor?: string; action?: string; detail?: string | null; trip_id?: string; receipt_id?: string };

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}
function money(value: unknown): number {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : 0;
}
function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';
}
function status(value: unknown): FinanceRequest['status'] {
  if (value === 'Disetujui' || value === 'Ditolak' || value === 'Dibatalkan') return value;
  return 'Menunggu';
}
function requestDate(payload: Record<string, unknown>, fallback: string) {
  const value = text(payload.created_at, text(payload.receipt_date, text(payload.depart_date, fallback)));
  return value.slice(0, 10);
}
function evidenceLink(name: string, value: unknown): EvidenceFile[] {
  const url = text(value);
  return url ? [{ name, url, externalLink: true }] : [];
}
function botItems(value: unknown, reimburse = false): FinanceRequest['items'] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is BotItem => !!item && typeof item === 'object').map((item) => {
    const quantity = reimburse ? money(item.qty ?? 1) : undefined;
    const unitPrice = reimburse ? money(item.price ?? item.amount) : undefined;
    return {
      label: text(item.name, text(item.category, 'Rincian')),
      amount: reimburse ? (quantity ?? 1) * (unitPrice ?? 0) : money(item.amount),
      ...(reimburse ? { quantity, unitPrice } : {}),
    };
  });
}

export function mapBotRecords(records: BotApiRecord[], currentEmployees: Employee[], fallbackDate: string) {
  const users = records.filter((record) => record.entity === 'user').map((record) => record.payload as BotUser);
  const employeeByWa = new Map(currentEmployees.map((employee) => [employee.whatsapp, employee]));
  const botEmployees: Employee[] = [...currentEmployees].map((employee) => ({ ...employee, source: 'supabase' }));
  for (const user of users) {
    const wa = text(user.wa_number);
    if (!wa) continue;
    const existing = employeeByWa.get(wa);
    const synced: Employee = {
      id: existing?.id ?? `bot:${wa}`,
      name: text(user.name, existing?.name ?? 'Nama tidak tersedia'),
      position: text(user.position, existing?.position ?? 'Belum tersedia'),
      role: text(user.role, existing?.role ?? 'staff'),
      department: existing?.department ?? 'Belum tersedia',
      whatsapp: wa,
      source: 'bot',
    };
    const existingIndex = botEmployees.findIndex((employee) => employee.whatsapp === wa);
    if (existingIndex >= 0) botEmployees[existingIndex] = synced;
    else botEmployees.push(synced);
  }

  const nameByWa = new Map(botEmployees.map((employee) => [employee.whatsapp, employee.name]));
  const receiptPayloadById = new Map(records.filter((record) => record.entity === 'receipt').map((record) => [record.external_id, record.payload]));
  const tripAudits = records.filter((record) => record.entity === 'trip_audit').map((record) => record.payload as BotAudit);
  const actorName = (phone: string) => nameByWa.get(phone) ?? (phone || null);
  const decisionAudit = (tripId: string, report: boolean, rejected: boolean) => {
    const target = rejected ? /reject|tolak|ditolak/i : /approve|setuju|disetujui/i;
    return tripAudits
      .filter((audit) => text(audit.trip_id) === tripId && target.test(`${text(audit.action)} ${text(audit.detail)}`)
        && (report ? /report|laporan|f-17/i.test(`${text(audit.action)} ${text(audit.detail)}`) : !/report|laporan|f-17/i.test(`${text(audit.action)} ${text(audit.detail)}`)))
      .sort((a, b) => text(b.ts).localeCompare(text(a.ts)))[0];
  };
  const requests: FinanceRequest[] = [];
  for (const record of records) {
    const payload = record.payload;
    if (record.entity === 'receipt') {
      const wa = text(payload.wa_number);
      const name = nameByWa.get(wa) ?? text(payload.name, 'Nama tidak tersedia');
      const items = botItems(payload.items, true);
      const evidence = [
        ...evidenceLink('Foto struk', payload.photo_url),
        ...evidenceLink('Tagihan', payload.bill_url),
      ];
      requests.push({
        id: record.external_id,
        name,
        initials: initials(name),
        department: botEmployees.find((employee) => employee.whatsapp === wa)?.department ?? 'Belum tersedia',
        title: [text(payload.vendor), text(payload.purpose)].filter(Boolean).join(' · ') || text(payload.category, 'Reimburse'),
        date: requestDate(payload, fallbackDate),
        amount: money(payload.total),
        status: status(payload.status),
        kind: 'Reimburse',
        stage: text(payload.status, 'Menunggu'),
        items,
        evidence,
        source: 'bot',
        botReceipt: {
          receiptDate: text(payload.receipt_date) || null,
          vendor: text(payload.vendor) || null,
          category: text(payload.category) || null,
          purpose: text(payload.purpose) || null,
          financeNote: text(payload.finance_note) || null,
          approvedBy: text(payload.approved_by) || null,
          tripId: text(payload.trip_id) || null,
        },
      });
    }
    if (record.entity === 'trip') {
      const wa = text(payload.wa_number);
      const name = nameByWa.get(wa) ?? text(payload.name, 'Nama tidak tersedia');
      const items = botItems(payload.items);
      const reportStatus = text(payload.report_status);
      const tripStatus = text(payload.status);
      const isRejected = (value: string) => /tolak|ditolak/i.test(value);
      const isApproved = (value: string) => /setuju|disetujui/i.test(value);
      const f16Audit = decisionAudit(record.external_id, false, isRejected(tripStatus));
      const f17Audit = decisionAudit(record.external_id, true, isRejected(reportStatus));
      const f16ActorPhone = text(f16Audit?.actor) || text(payload.approved_by);
      const f17ActorPhone = text(f17Audit?.actor) || text(payload.report_approved_by) || (isApproved(reportStatus) ? text(payload.approved_by) : '');
      const linkedReceiptIds = Array.isArray(payload.linked_receipts) ? payload.linked_receipts.filter((item): item is string => typeof item === 'string') : [];
      const realizationReceiptIds = Array.isArray(payload.realizations)
        ? payload.realizations.flatMap((item) => item && typeof item === 'object' && typeof (item as Record<string, unknown>).receipt_id === 'string' ? [(item as Record<string, unknown>).receipt_id as string] : [])
        : [];
      const tripReceiptIds = records.filter((item) => item.entity === 'receipt' && text(item.payload.trip_id) === record.external_id).map((item) => item.external_id);
      const receiptIds = [...new Set([...linkedReceiptIds, ...realizationReceiptIds, ...tripReceiptIds])];
      const receiptEvidence = receiptIds.flatMap((receiptId) => {
        const receipt = receiptPayloadById.get(receiptId);
        if (!receipt) return [];
        return [
          ...evidenceLink(`Struk ${receiptId}`, receipt.photo_url),
          ...evidenceLink(`Tagihan ${receiptId}`, receipt.bill_url),
        ];
      });
      const currentStatus = reportStatus || text(payload.status);
      const stage = reportStatus
        ? reportStatus === 'Menunggu Verifikasi' ? 'Verifikasi laporan F-17' : `${reportStatus} · F-17`
        : `${text(payload.status, 'Menunggu')} · F-16`;
      requests.push({
        id: record.external_id,
        name,
        initials: initials(name),
        department: botEmployees.find((employee) => employee.whatsapp === wa)?.department ?? 'Belum tersedia',
        title: [text(payload.agenda), text(payload.destination)].filter(Boolean).join(' · ') || 'Perjalanan dinas',
        date: requestDate(payload, fallbackDate),
        amount: money(payload.total_budget) || items.reduce((sum, item) => sum + item.amount, 0),
        status: status(currentStatus),
        kind: 'PJD',
        stage,
        items,
        evidence: [
          ...evidenceLink('Form pengajuan F-16', payload.pdf_url),
          ...evidenceLink('Laporan realisasi F-17', payload.report_pdf_url),
          ...receiptEvidence,
        ],
        source: 'bot',
        botTrip: {
          tripStatus: tripStatus || null,
          departDate: text(payload.depart_date) || null,
          returnDate: text(payload.return_date) || null,
          days: typeof payload.days === 'number' ? payload.days : null,
          companion: text(payload.companion) || null,
          reportStatus: reportStatus || null,
          rejectReason: text(payload.reject_reason) || null,
          acknowledgedBy: text(payload.acknowledged_by) || text(payload.acknowledger) || null,
          approvedBy: isApproved(tripStatus) ? actorName(f16ActorPhone) : null,
          approvedAt: isApproved(tripStatus) ? text(f16Audit?.ts) || text(payload.decided_at) || null : null,
          rejectedBy: isRejected(tripStatus) ? actorName(text(f16Audit?.actor) || text(payload.approved_by)) : null,
          rejectedAt: isRejected(tripStatus) ? text(f16Audit?.ts) || text(payload.decided_at) || null : null,
          reportApprovedBy: isApproved(reportStatus) ? actorName(f17ActorPhone) : null,
          reportApprovedAt: isApproved(reportStatus) ? text(f17Audit?.ts) || text(payload.report_decided_at) || null : null,
          reportRejectedBy: isRejected(reportStatus) ? actorName(text(f17Audit?.actor) || text(payload.report_approved_by)) : null,
          reportRejectedAt: isRejected(reportStatus) ? text(f17Audit?.ts) || text(payload.report_decided_at) || null : null,
          ledger: Array.isArray(payload.ledger) ? payload.ledger as NonNullable<FinanceRequest['botTrip']>['ledger'] : [],
          realizations: Array.isArray(payload.realizations) ? payload.realizations as NonNullable<FinanceRequest['botTrip']>['realizations'] : [],
          settlement: payload.settlement && typeof payload.settlement === 'object'
            ? payload.settlement as NonNullable<FinanceRequest['botTrip']>['settlement'] : null,
          linkedReceipts: receiptIds,
          receiptEvidence,
        },
      });
    }
  }

  const audits: AuditEntry[] = records.filter((record) => record.entity === 'trip_audit' || record.entity === 'receipt_audit').map((record) => {
    const audit = record.payload as BotAudit;
    const requestId = text(audit.trip_id, text(audit.receipt_id));
    const actorPhone = text(audit.actor);
    return {
      id: `${record.entity}-${record.external_id}`,
      requestId,
      actor: nameByWa.get(actorPhone) ?? (actorPhone || 'Tidak tersedia'),
      action: text(audit.action, 'Aktivitas bot'),
      date: text(audit.ts),
      channel: 'WhatsApp',
    };
  });
  return { requests, employees: botEmployees, audit: audits };
}
