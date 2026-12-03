import type { AuditEntry, BotTripDocument, Employee, EvidenceFile, FinanceRequest } from '@/types/finance';

export type BotApiRecord = {
  entity: string;
  external_id: string;
  payload: Record<string, unknown>;
  source_updated_at?: string | null;
};

type BotItem = { name?: string; category?: string; amount?: number; qty?: number; price?: number };
type BotUser = { wa_number?: string; name?: string; position?: string; role?: string; golongan?: string; registered_at?: string; registered_by?: string };
type BotAudit = { ts?: string; actor?: string; actor_name?: string | null; action?: string; detail?: string | null; trip_id?: string; receipt_id?: string; channel?: string };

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
  if (value === 'Menunggu Finance' || value === 'Menunggu Atasan' || value === 'Menunggu Direktur' || value === 'Menunggu Verifikasi') return value;
  return 'Menunggu';
}
function requestDate(payload: Record<string, unknown>, fallback: string) {
  const value = text(payload.created_at, text(payload.receipt_date, text(payload.depart_date, fallback)));
  return value.slice(0, 10);
}
function evidenceLink(name: string, value: unknown): EvidenceFile[] {
  const url = text(value);
  if (!url) return [];
  let previewUrl: string | undefined;
  if (/foto|struk/i.test(name)) {
    try {
      const source = new URL(url);
      const fileId = source.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || source.searchParams.get('id');
      if (fileId && ['drive.google.com', 'docs.google.com'].includes(source.hostname.toLowerCase())) {
        previewUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1200`;
      }
    } catch { /* Keep the source link even when it has no previewable Drive ID. */ }
  }
  return [{ name, url, previewUrl, externalLink: true }];
}
function storedEvidence(name: string, value: unknown): EvidenceFile[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const file = value as Record<string, unknown>;
  const url = text(file.storage_url);
  const storagePath = text(file.storage_path);
  const mirrorError = text(file.mirror_error, text(file.photo_mirror_error)) || undefined;
  if (!url && !storagePath && !mirrorError) return [];
  const mime = text(file.mime) || undefined;
  return [{ name: text(file.filename, name), url, storagePath, mime, mirrorError, externalLink: !mirrorError && !mime?.startsWith('image/') }];
}
function uniqueEvidence(files: EvidenceFile[]): EvidenceFile[] {
  const byUrl = new Map<string, EvidenceFile>();
  for (const file of files) {
    const key = file.url || file.storagePath || (file.mirrorError ? `error:${file.name}` : '');
    if (key && !byUrl.has(key)) byUrl.set(key, file);
  }
  return [...byUrl.values()];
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
      golongan: text(user.golongan) || undefined,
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
  const receiptAudits = records.filter((record) => record.entity === 'receipt_audit').map((record) => record.payload as BotAudit);
  for (const audit of [...tripAudits, ...receiptAudits]) {
    const actor = text(audit.actor);
    const snapshot = text(audit.actor_name);
    if (actor && snapshot) nameByWa.set(actor, snapshot);
  }
  const actorName = (phone: string) => nameByWa.get(phone) ?? (phone || null);
  const mapDocument = (value: unknown): BotTripDocument | undefined => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const document = value as Record<string, unknown>;
    return {
      status: text(document.status) || null,
      available: document.available === true,
      filename: text(document.filename) || null,
      mime: text(document.mime) || null,
      storagePath: text(document.storage_path) || null,
      url: text(document.storage_url) || text(document.drive_url) || null,
      driveUrl: text(document.drive_url) || null,
      mirrorError: text(document.mirror_error) || null,
      acknowledgedBy: actorName(text(document.acknowledged_by) || ''),
      acknowledgedAt: text(document.ack_at) || null,
      approvedBy: actorName(text(document.approved_by) || '') ,
      approvedAt: text(document.approved_at) || text(document.decided_at) || null,
      verifiedBy: actorName(text(document.verified_by) || '') ,
      submittedAt: text(document.submitted_at) || null,
    };
  };
  const decisionAudit = (tripId: string, report: boolean, rejected: boolean) => {
    const target = rejected ? /reject|tolak|ditolak/i : /approve|setuju|disetujui/i;
    return tripAudits
      .filter((audit) => text(audit.trip_id) === tripId && target.test(`${text(audit.action)} ${text(audit.detail)}`)
        && (report ? /report|laporan|f-17/i.test(`${text(audit.action)} ${text(audit.detail)}`) : !/report|laporan|f-17/i.test(`${text(audit.action)} ${text(audit.detail)}`)))
      .sort((a, b) => text(b.ts).localeCompare(text(a.ts)))[0];
  };
  const uploadedDocumentUrl = (tripId: string, action: 'drive_f16_uploaded' | 'drive_f17_uploaded') => {
    const audit = tripAudits
      .filter((item) => text(item.trip_id) === tripId && text(item.action) === action)
      .sort((a, b) => text(b.ts).localeCompare(text(a.ts)))[0];
    return text(audit?.detail);
  };
  const requests: FinanceRequest[] = [];
  for (const record of records) {
    const payload = record.payload;
    if (record.entity === 'receipt') {
      const wa = text(payload.wa_number);
      const name = text(payload.name) || nameByWa.get(wa) || 'Nama tidak tersedia';
      const items = botItems(payload.items, true);
      const storedPhoto = storedEvidence('Foto struk', { filename: payload.photo_filename, mime: payload.photo_mime, storage_path: payload.photo_storage_path, storage_url: payload.photo_storage_url, mirror_error: payload.photo_mirror_error });
      const evidence = [
        ...(storedPhoto.some((file) => file.storagePath) ? storedPhoto : [...storedPhoto, ...evidenceLink('Foto struk', payload.photo_url)]),
        ...evidenceLink('Tagihan', payload.bill_url),
      ];
      requests.push({
        id: record.external_id,
        name,
        initials: initials(name),
        department: botEmployees.find((employee) => employee.whatsapp === wa)?.department ?? 'Belum tersedia',
        title: [text(payload.vendor), text(payload.purpose)].filter(Boolean).join(' · ') || text(payload.category, 'Reimburse'),
        date: requestDate(payload, fallbackDate),
        createdAt: text(payload.created_at) || text(payload.receipt_date) || fallbackDate,
        amount: money(payload.total),
        status: text(payload.status) === 'Dibayar' ? 'Disetujui' : status(payload.status),
        paid: text(payload.status) === 'Dibayar',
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
        approvedBy: actorName(text(payload.approved_by) || ''),
        approvedAt: text(payload.decided_at) || null,
        noReceipt: payload.no_receipt === true,
        paidBy: actorName(text(payload.paid_by) || ''),
        paidAt: text(payload.paid_at) || null,
          tripId: text(payload.trip_id) || null,
        },
      });
    }
    if (record.entity === 'trip') {
      const wa = text(payload.wa_number);
      const name = text(payload.name) || nameByWa.get(wa) || 'Nama tidak tersedia';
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
        const storedPhoto = storedEvidence(`Struk ${receiptId}`, { filename: receipt.photo_filename, mime: receipt.photo_mime, storage_path: receipt.photo_storage_path, storage_url: receipt.photo_storage_url, mirror_error: receipt.photo_mirror_error });
        return [
          ...(storedPhoto.some((file) => file.storagePath) ? storedPhoto : [...storedPhoto, ...evidenceLink(`Struk ${receiptId}`, receipt.photo_url)]),
          ...evidenceLink(`Tagihan ${receiptId}`, receipt.bill_url),
        ];
      });
      const linkedReceiptFiles = Array.isArray(payload.linked_receipt_files)
        ? payload.linked_receipt_files.filter((file): file is Record<string, unknown> => !!file && typeof file === 'object' && !Array.isArray(file))
        : [];
      const realizationEvidence = Array.isArray(payload.realizations)
        ? payload.realizations.flatMap((item) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
          const realization = item as Record<string, unknown>;
          const file = realization.evidence;
          const metadata = file && typeof file === 'object' && !Array.isArray(file)
            ? file as Record<string, unknown>
            : null;
          return metadata
            ? storedEvidence(text(metadata.filename, `Bukti ${text(realization.description, 'realisasi')}`), metadata)
            : [];
        })
        : [];
      const linkedEvidence = linkedReceiptFiles.flatMap((file) => {
        const receiptId = text(file.receipt_id);
        const label = `Struk ${receiptId || ''}`.trim();
        const storedFile = storedEvidence(label || text(file.filename, 'Foto struk'), file);
        return [
          ...(storedFile.some((entry) => entry.storagePath) ? storedFile : [...storedFile, ...evidenceLink(label || text(file.filename, 'Foto struk'), file.drive_url)]),
        ];
      });
      const rawDocuments = payload.documents && typeof payload.documents === 'object' && !Array.isArray(payload.documents)
        ? payload.documents as Record<string, unknown>
        : {};
      const documents = {
        f16: mapDocument(rawDocuments.f16),
        f17: mapDocument(rawDocuments.f17),
        f18: mapDocument(rawDocuments.f18),
      };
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
        createdAt: text(payload.created_at) || text(payload.depart_date) || fallbackDate,
        amount: money(payload.total_budget) || items.reduce((sum, item) => sum + item.amount, 0),
        status: status(currentStatus),
        kind: 'PJD',
        stage,
        items,
        evidence: uniqueEvidence([
          ...evidenceLink('Form pengajuan F-16', text(documents.f16?.url) || text(payload.pdf_url) || uploadedDocumentUrl(record.external_id, 'drive_f16_uploaded')),
          ...evidenceLink('Laporan realisasi F-17', text(documents.f17?.url) || text(payload.report_pdf_url) || uploadedDocumentUrl(record.external_id, 'drive_f17_uploaded')),
          ...evidenceLink('Laporan hasil perjalanan F-18', text(documents.f18?.url)),
          ...realizationEvidence,
          ...linkedEvidence,
          ...receiptEvidence,
        ]),
        source: 'bot',
        botTrip: {
          destination: text(payload.destination) || null,
          tripStatus: tripStatus || null,
          departDate: text(payload.depart_date) || null,
          returnDate: text(payload.return_date) || null,
          days: typeof payload.days === 'number' ? payload.days : null,
          companion: text(payload.companion) || null,
          supervisorName: actorName(text(payload.acknowledger) || ''),
          reportStatus: reportStatus || null,
          rejectReason: text(payload.reject_reason) || null,
          acknowledgedBy: actorName(text(payload.acknowledged_by) || ''),
          approvedBy: isApproved(tripStatus) ? actorName(f16ActorPhone) : null,
          approvedAt: isApproved(tripStatus) ? text(f16Audit?.ts) || text(payload.decided_at) || null : null,
          rejectedBy: isRejected(tripStatus) ? actorName(text(f16Audit?.actor) || text(payload.approved_by)) : null,
          rejectedAt: isRejected(tripStatus) ? text(f16Audit?.ts) || text(payload.decided_at) || null : null,
          reportApprovedBy: isApproved(reportStatus) ? actorName(f17ActorPhone) : null,
          reportApprovedAt: isApproved(reportStatus) ? text(f17Audit?.ts) || text(payload.report_decided_at) || null : null,
          reportRejectedBy: isRejected(reportStatus) ? actorName(text(f17Audit?.actor) || text(payload.report_approved_by)) : null,
          reportRejectedAt: isRejected(reportStatus) ? text(f17Audit?.ts) || text(payload.report_decided_at) || null : null,
          documents,
          ledger: Array.isArray(payload.ledger)
            ? payload.ledger.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object' && !Array.isArray(entry)).map((entry) => ({
              kind: text(entry.kind, 'Transaksi'),
              amount: money(entry.amount),
              note: text(entry.note) || null,
              recorded_by: actorName(text(entry.recorded_by) || ''),
              created_at: text(entry.created_at) || null,
            }))
            : [],
          realizations: Array.isArray(payload.realizations)
            ? payload.realizations.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object' && !Array.isArray(entry)).map((entry) => ({
              description: text(entry.description, 'Realisasi'),
              category: text(entry.category, 'Lainnya'),
              amount: money(entry.amount),
              evidence_type: text(entry.evidence_type, 'Belum tersedia'),
              evidence_note: text(entry.evidence_note) || null,
              is_assumption: entry.is_assumption === true,
              receipt_id: text(entry.receipt_id) || null,
              created_by: actorName(text(entry.created_by) || ''),
              created_at: text(entry.created_at) || null,
            }))
            : [],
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
      actor: text(audit.actor_name) || nameByWa.get(actorPhone) || (actorPhone || 'Tidak tersedia'),
      action: text(audit.action, 'Aktivitas bot'),
      date: text(audit.ts),
      channel: text(audit.channel, 'Telegram'),
    };
  });
  const latestSummary = records
    .filter((record) => record.entity === 'summary')
    .toSorted((a, b) => text(a.source_updated_at).localeCompare(text(b.source_updated_at)))
    .at(-1);
  const waiting = latestSummary?.payload.trips_waiting;
  const waitingFinanceCount = waiting && typeof waiting === 'object' && !Array.isArray(waiting)
    && Number.isSafeInteger((waiting as Record<string, unknown>).finance)
    && Number((waiting as Record<string, unknown>).finance) >= 0
    ? Number((waiting as Record<string, unknown>).finance)
    : null;
  return { requests, employees: botEmployees, audit: audits, waitingFinanceCount };
}
