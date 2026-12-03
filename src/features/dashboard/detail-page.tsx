'use client';
import { DemoEvidence } from '@/components/demo-evidence';
import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, FileText, ReceiptText, Check, X } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { canDecide, rupiah, shortDate } from '@/lib/finance';
import type { BotTripDocument, EvidenceFile, FinanceRequest, RequestStatus } from '@/types/finance';
import { supabase } from '@/lib/supabase/client';

function DocumentStageCard({
  stage,
  title,
  description,
  status,
  document,
  fallback,
  downloadAllowed,
}: {
  stage: string;
  title: string;
  description: string;
  status: string;
  document?: BotTripDocument;
  fallback?: EvidenceFile;
  downloadAllowed: boolean;
}) {
  const url = document?.url || fallback?.url;
  const complete = /disetujui|selesai/i.test(document?.status || status);
  const actors = [
    document?.submittedAt && `Dikirim ${document.submittedAt}`,
    document?.verifiedBy && `Diverifikasi ${document.verifiedBy}`,
    document?.acknowledgedBy && `Dikonfirmasi ${document.acknowledgedBy}${document.acknowledgedAt ? ` · ${document.acknowledgedAt}` : ''}`,
    document?.approvedBy && `Disetujui ${document.approvedBy}${document.approvedAt ? ` · ${document.approvedAt}` : ''}`,
  ].filter((item): item is string => Boolean(item));
  const label = stage.replace('F', 'F-');
  return (
    <article className={`document-stage-card document-stage-${stage.toLowerCase()}`}>
      <div className="document-stage-meta">
        <span>{label}</span>
        <span className={`document-stage-status ${complete ? 'is-complete' : ''}`}>
          {document?.status || status}
        </span>
      </div>
      <div className="document-stage-body">
        <span className="document-stage-icon"><FileText size={20} /></span>
        <div>
          <strong>{title}</strong>
          <p>{url ? 'Dokumen dari bot siap dibuka.' : document?.mirrorError || description}</p>
        </div>
      </div>
      <div className="document-stage-history">
        <span className="document-stage-history-label">Riwayat</span>
        {actors.length > 0 ? (
          <ul className="document-stage-actors">
            {actors.map((actor) => <li key={actor}>{actor}</li>)}
          </ul>
        ) : <p className="document-stage-no-history">Belum ada riwayat status.</p>}
      </div>
      {url && downloadAllowed ? (
        <a className="button button-secondary document-stage-link" href={url} target="_blank" rel="noreferrer">
          Buka dokumen {label} <ExternalLink size={15} />
        </a>
      ) : <span className="document-stage-unavailable">{!downloadAllowed && (document?.available || fallback) ? 'Izin unduh tidak aktif untuk role ini' : document?.mirrorError ? 'File terdeteksi, tetapi belum tersimpan di Supabase Storage' : 'Belum ada file'}</span>}
    </article>
  );
}

export function DetailPage({
  request,
  readOnly = false,
  onClose,
  onDecision,
  onPayment,
  onReceiptPaid,
  canReview = false,
  canManagePjdSettlement = false,
  canPayReceipt = false,
  canDownloadPjd = true,
  canDownloadReceipt = true,
}: {
  request: FinanceRequest | null;
  readOnly?: boolean;
  onClose: () => void;
  onPayment: (request: FinanceRequest, kind: 'PENCAIRAN' | 'PELUNASAN', amount: number, note: string) => Promise<void>;
  onDecision: (request: FinanceRequest, status: RequestStatus, reason: string) => Promise<void>;
  onReceiptPaid: (request: FinanceRequest, note: string) => Promise<void>;
  canReview?: boolean;
  canManagePjdSettlement?: boolean;
  canPayReceipt?: boolean;
  canDownloadPjd?: boolean;
  canDownloadReceipt?: boolean;
}) {
  const [action, setAction] = useState<'Disetujui' | 'Ditolak' | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [payment, setPayment] = useState<'Kasbon' | 'Pelunasan' | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState(false);
  const [signedResult, setSignedResult] = useState<{ key: string; urls: Record<string, string> }>({ key: '', urls: {} });
  const filePaths = (request?.kind === 'PJD' ? canDownloadPjd : canDownloadReceipt) ? [
    ...(request?.evidence ?? []).flatMap((file) => file.storagePath ? [file.storagePath] : []),
    ...Object.values(request?.botTrip?.documents ?? {}).flatMap((file) => file?.storagePath ? [file.storagePath] : []),
  ] : [];
  const fileKey = JSON.stringify([request?.id ?? '', [...new Set(filePaths)].sort()]);
  const signedUrls = signedResult.key === fileKey ? signedResult.urls : {};
  const signingFiles = filePaths.length > 0 && signedResult.key !== fileKey;
  useEffect(() => {
    let active = true;
    const [, paths] = JSON.parse(fileKey) as [string, string[]];
    const client = supabase;
    if (!paths.length) return () => { active = false; };
    void Promise.all(paths.map(async (path) => {
      const { data } = client ? await client.storage.from('pjd-evidence').createSignedUrl(path, 3600) : { data: null };
      return data?.signedUrl ? [path, data.signedUrl] as const : null;
    })).then((results) => {
      if (active) setSignedResult({ key: fileKey, urls: Object.fromEntries(results.filter((entry): entry is readonly [string, string] => entry !== null)) });
    }).catch(() => {
      if (active) setSignedResult({ key: fileKey, urls: {} });
    });
    return () => { active = false; };
  }, [fileKey]);
  const f16Document = request?.evidence?.find((file) => file.name === 'Form pengajuan F-16');
  const f17Document = request?.evidence?.find((file) => file.name === 'Laporan realisasi F-17');
  const f18Document = request?.evidence?.find((file) => file.name === 'Laporan hasil perjalanan F-18');
  const hasF17Report = Boolean(request?.botTrip?.reportStatus || request?.stage.includes('F-17'));
  const close = () => {
    setAction(null);
    setReason('');
    setError('');
    onClose();
  };
  async function submitDecision() {
    if (!request || !action || writing) return;
    if (action === 'Ditolak' && !reason.trim()) {
      setError('Alasan penolakan wajib diisi.');
      return;
    }
    setWriting(true);
    setError('');
    try {
      await onDecision(request, action, reason);
      setAction(null);
      setReason('');
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Keputusan belum dapat disimpan.');
    } finally { setWriting(false); }
  }
  return (
    <section className="request-detail-page" aria-labelledby="detail-page-title">
      <header className="request-detail-heading">
        <Button className="request-detail-back" onClick={close}>
          <ArrowLeft size={17} />
          Kembali ke daftar
        </Button>
        <div>
          <h1 id="detail-page-title">Detail pengajuan</h1>
        </div>
      </header>
      <article className="request-detail-card">
      {request && (
        <>
          <div className="detail-summary">
            <span className="icon-tile blue">
              <ReceiptText size={23} />
            </span>
            <div>
              <h3>{request.id}</h3>
              <p>{request.title}</p>
            </div>
            <Badge status={request.status} />
          </div>
          {request.kind === 'PJD' && (
            <section className="document-stage-section" aria-labelledby="document-stage-title">
              <div className="document-stage-heading">
                <div>
                  <h3 id="document-stage-title">Dokumen perjalanan dinas</h3>
                  <p>Dokumen dikelompokkan berdasarkan tahap pengajuan dan realisasi.</p>
                </div>
              </div>
              <div className="document-stage-list">
                <DocumentStageCard
                  stage="F16"
                  title="Form pengajuan perjalanan"
                  description="Dokumen F-16 belum tersedia dari bot."
                  status={request.botTrip?.tripStatus || 'Belum tersedia'}
                  document={request.botTrip?.documents?.f16 ? { ...request.botTrip.documents.f16, url: (request.botTrip.documents.f16.storagePath ? signedUrls[request.botTrip.documents.f16.storagePath] : undefined) ?? request.botTrip.documents.f16.driveUrl ?? request.botTrip.documents.f16.url } : undefined}
                  fallback={f16Document}
                  downloadAllowed={canDownloadPjd}
                />
                <DocumentStageCard
                  stage="F17"
                  title="Laporan realisasi perjalanan"
                  description="Dokumen F-17 muncul setelah laporan dikirim melalui bot."
                  status={request.botTrip?.reportStatus || 'Belum diajukan'}
                  document={request.botTrip?.documents?.f17 ? { ...request.botTrip.documents.f17, url: (request.botTrip.documents.f17.storagePath ? signedUrls[request.botTrip.documents.f17.storagePath] : undefined) ?? request.botTrip.documents.f17.driveUrl ?? request.botTrip.documents.f17.url } : undefined}
                  fallback={f17Document}
                  downloadAllowed={canDownloadPjd}
                />
                <DocumentStageCard
                  stage="F18"
                  title="Laporan hasil perjalanan"
                  description="Dokumen F-18 muncul setelah laporan hasil dibuat melalui bot."
                  status="Belum dibuat"
                  document={request.botTrip?.documents?.f18 ? { ...request.botTrip.documents.f18, url: (request.botTrip.documents.f18.storagePath ? signedUrls[request.botTrip.documents.f18.storagePath] : undefined) ?? request.botTrip.documents.f18.driveUrl ?? request.botTrip.documents.f18.url } : undefined}
                  fallback={f18Document}
                  downloadAllowed={canDownloadPjd}
                />
              </div>
            </section>
          )}
          <dl className="detail-grid">
            <div>
              <dt>Pengaju</dt>
              <dd>{request.name}</dd>
            </div>
            <div>
              <dt>Tanggal pengajuan</dt>
              <dd>{shortDate(request.date)}</dd>
            </div>
            <div>
              <dt>Departemen</dt>
              <dd>{request.department}</dd>
            </div>
            <div>
              <dt>Tahap saat ini</dt>
              <dd>{request.stage}</dd>
            </div>
          </dl>
          {request.kind === 'PJD' && (
            <p className="detail-payment-note">
              Status pembayaran:{' '}
              <strong>
                {readOnly
                  ? 'Belum tersedia'
                  : request.paid
                    ? 'Lunas'
                    : 'Belum lunas'}
              </strong>
              . Persetujuan atasan dan Direktur dilakukan melalui WhatsApp.
            </p>
          )}
          {request.kind === 'PJD' && (
            <section className="payment-section">
              <h4 className="section-label">Kasbon & pelunasan</h4>
              <div className="payment-summary">
                <span>
                  Tercatat cair{' '}
                  <strong>
                    {request.botTrip?.settlement
                      ? rupiah(request.botTrip.settlement.kasbon)
                      : readOnly
                      ? 'Belum tersedia'
                      : rupiah(request.disbursed ?? 0)}
                  </strong>
                </span>
                {request.botTrip?.settlement && <>
                  <span>Realisasi <strong>{rupiah(request.botTrip.settlement.realisasi)}</strong></span>
                  <span>Pelunasan <strong>{rupiah(request.botTrip.settlement.pelunasan)}</strong></span>
                </>}
                <span>
                  {request.botTrip?.settlement ? 'Selisih realisasi' : readOnly ? 'Sisa nominal' : 'Sisa nominal demo'}{' '}
                  <strong>
                    {request.botTrip?.settlement
                      ? rupiah(request.botTrip.settlement.selisih)
                      : readOnly
                      ? 'Belum tersedia'
                      : rupiah(request.amount - (request.disbursed ?? 0))}
                  </strong>
                </span>
              </div>
              <p className="muted">
                {request.botTrip?.settlement
                  ? request.botTrip.settlement.lunas
                    ? 'Status pelunasan: lunas.'
                    : request.botTrip.settlement.selisih > 0
                      ? 'Masih ada kekurangan yang perlu dibayar kantor.'
                      : request.botTrip.settlement.selisih < 0
                        ? 'Ada kelebihan kasbon yang perlu dikembalikan.'
                        : 'Tidak ada selisih kasbon dan realisasi.'
                  : readOnly
                  ? 'Data kasbon dan pelunasan belum ditampilkan dari Supabase.'
                  : 'Simulasi nominal berdasarkan total contoh. Ketentuan riil mengikuti backend existing.'}
              </p>
              {request.botTrip?.ledger && request.botTrip.ledger.length > 0 && (
                <div className="bot-detail-list" aria-label="Riwayat kasbon dan pelunasan">
                  {request.botTrip.ledger.map((entry, index) => (
                    <div key={`${entry.kind}-${entry.created_at}-${index}`}>
                      <span>{entry.kind === 'PENCAIRAN' ? 'Kasbon' : 'Pelunasan'}{entry.note ? ` · ${entry.note}` : ''}{(entry.recorded_by || entry.created_at) && <small>{[entry.recorded_by, entry.created_at].filter(Boolean).join(' · ')}</small>}</span>
                      <strong>{rupiah(entry.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}
              {!readOnly && canManagePjdSettlement && request.source === 'bot' && !action && request.status === 'Disetujui' && (
                <div className="payment-buttons">
                  <Button
                    disabled={
                      readOnly ||
                      request.paid ||
                      writing
                    }
                    onClick={() => {
                      setPayment('Kasbon');
                      setAmount('');
                      setError('');
                    }}
                  >
                    Catat kasbon
                  </Button>
                  <Button
                    disabled={
                      readOnly ||
                      request.paid ||
                      writing
                    }
                    onClick={() => {
                      setPayment('Pelunasan');
                      setAmount(
                        String(request.amount - (request.disbursed ?? 0)),
                      );
                      setError('');
                    }}
                  >
                    Catat pelunasan
                  </Button>
                </div>
              )}
              {payment && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const value = Number(amount);
                    if (!Number.isSafeInteger(value) || value <= 0) {
                      setError('Nominal harus berupa angka bulat lebih dari nol.');
                      return;
                    }
                    if (!note.trim()) {
                      setError('Catatan pembayaran wajib diisi.');
                      return;
                    }
                    setWriting(true);
                    setError('');
                    try {
                      await onPayment(request, payment === 'Kasbon' ? 'PENCAIRAN' : 'PELUNASAN', value, note.trim());
                      setPayment(null);
                      onClose();
                    } catch (failure) {
                      setError(failure instanceof Error ? failure.message : 'Pembayaran belum dapat disimpan.');
                    } finally { setWriting(false); }
                  }}
                >
                  <h4 className="section-label">
                    Konfirmasi {payment.toLowerCase()} · {request.id}
                  </h4>
                  <label className="form-field">
                    Nominal (Rp)
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={amount}
                      required
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <label className="form-field">
                    Catatan pembayaran
                    <textarea
                      value={note}
                      required
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  {error && (
                    <p className="form-error" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="payment-buttons">
                    <Button type="button" disabled={writing} onClick={() => setPayment(null)}>
                      Batal
                    </Button>
                    <Button type="submit" variant="primary" disabled={writing}>
                      {writing ? 'Menyimpan...' : 'Konfirmasi pembayaran'}
                    </Button>
                  </div>
                </form>
              )}
            </section>
          )}
          <h4 className="section-label">
            {request.kind === 'PJD'
              ? readOnly
                ? 'Rincian pos anggaran'
                : 'Rincian pos anggaran / realisasi contoh'
              : 'Rincian biaya'}
          </h4>
          <div className="line-items">
            {request.items.map((item) => (
              <div key={`${item.label}-${item.amount}`}>
                <span>{item.label}{item.quantity !== undefined ? ` · ${item.quantity} × ${rupiah(item.unitPrice ?? 0)}` : ''}</span>
                <strong>{rupiah(item.amount)}</strong>
              </div>
            ))}
            <div className="total-row">
              <strong>Total pengajuan</strong>
              <strong>{rupiah(request.amount)}</strong>
            </div>
          </div>
          {request.botReceipt && (
            <section className="bot-detail-section">
              <h4 className="section-label">Detail reimburse</h4>
              <dl className="detail-grid">
                <div><dt>Tanggal struk</dt><dd>{request.botReceipt.receiptDate || 'Belum tersedia'}</dd></div>
                <div><dt>Kategori</dt><dd>{request.botReceipt.category || 'Belum tersedia'}</dd></div>
                <div><dt>Catatan Finance</dt><dd>{request.botReceipt.financeNote || 'Tidak ada catatan'}</dd></div>
                <div><dt>Diputuskan oleh (WA)</dt><dd>{request.botReceipt.approvedBy || 'Belum diputuskan'}{request.botReceipt.approvedAt ? ` · ${request.botReceipt.approvedAt}` : ''}</dd></div>
                <div><dt>Nomor struk</dt><dd>{request.botReceipt.noReceipt ? 'Tanpa struk' : 'Belum tersedia'}</dd></div>
                <div><dt>Dibayar oleh</dt><dd>{request.botReceipt.paidBy || 'Belum tersedia'}{request.botReceipt.paidAt ? ` · ${request.botReceipt.paidAt}` : ''}</dd></div>
                {request.botReceipt.tripId && <div><dt>PJD terkait</dt><dd>{request.botReceipt.tripId}</dd></div>}
              </dl>
            </section>
          )}
          {request.kind === 'Reimburse' && !readOnly && canPayReceipt && request.status === 'Disetujui' && !request.botReceipt?.paidAt && (
            <section className="payment-section">
              <h4 className="section-label">Pembayaran reimburse</h4>
              <label className="form-field">Catatan pembayaran
                <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Opsional" />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <Button variant="primary" disabled={writing} onClick={async () => {
                setWriting(true); setError('');
                try { await onReceiptPaid(request, note.trim()); onClose(); }
                catch (failure) { setError(failure instanceof Error ? failure.message : 'Status pembayaran belum dapat disimpan.'); }
                finally { setWriting(false); }
              }}>{writing ? 'Menyimpan...' : 'Tandai sudah dibayar'}</Button>
            </section>
          )}
          {request.botTrip && (
            <section className="bot-detail-section">
              <h4 className="section-label">Perjalanan & laporan F-17</h4>
              <dl className="detail-grid">
                <div><dt>Tanggal perjalanan</dt><dd>{request.botTrip.departDate || '—'} – {request.botTrip.returnDate || '—'}</dd></div>
                <div><dt>Lama perjalanan</dt><dd>{request.botTrip.days ? `${request.botTrip.days} hari` : 'Belum tersedia'}</dd></div>
                <div><dt>Pendamping</dt><dd>{request.botTrip.companion || 'Tidak ada'}</dd></div>
                {request.botTrip.supervisorName && <div><dt>Atasan laporan F-17/F-18</dt><dd>{request.botTrip.supervisorName}</dd></div>}
                <div><dt>Status pengajuan F-16</dt><dd>{request.botTrip.tripStatus || 'Belum tersedia'}</dd></div>
                <div><dt>Status laporan F-17</dt><dd>{request.botTrip.reportStatus || 'Belum ada laporan'}</dd></div>
                <div><dt>Diakui oleh (WA)</dt><dd>{request.botTrip.acknowledgedBy || 'Belum tersedia'}</dd></div>
                {request.botTrip.tripStatus === 'Disetujui' && <div><dt>F-16 disetujui oleh</dt><dd>{request.botTrip.approvedBy || 'Nama belum tersedia'}{request.botTrip.approvedAt ? ` · ${request.botTrip.approvedAt}` : ''}</dd></div>}
                {request.botTrip.tripStatus === 'Ditolak' && <div><dt>F-16 ditolak oleh</dt><dd>{request.botTrip.rejectedBy || 'Nama belum tersedia'}{request.botTrip.rejectedAt ? ` · ${request.botTrip.rejectedAt}` : ''}</dd></div>}
                {request.botTrip.reportStatus === 'Disetujui' && <div><dt>F-17 disetujui oleh</dt><dd>{request.botTrip.reportApprovedBy || 'Nama belum tersedia'}{request.botTrip.reportApprovedAt ? ` · ${request.botTrip.reportApprovedAt}` : ''}</dd></div>}
                {request.botTrip.reportStatus === 'Ditolak' && <div><dt>F-17 ditolak oleh</dt><dd>{request.botTrip.reportRejectedBy || 'Nama belum tersedia'}{request.botTrip.reportRejectedAt ? ` · ${request.botTrip.reportRejectedAt}` : ''}</dd></div>}
              </dl>
              {request.botTrip.rejectReason && <p className="form-error">Alasan penolakan: {request.botTrip.rejectReason}</p>}
              {request.botTrip.realizations && request.botTrip.realizations.length > 0 && (
                <>
                  <h4 className="section-label">Realisasi biaya</h4>
                  <div className="bot-detail-list">
                    {request.botTrip.realizations.map((item, index) => (
                      <div key={`${item.description}-${index}`}>
                        <span>{item.description} · {item.category}{item.is_assumption ? ' · Asumsi/manual' : ''}{item.evidence_note ? ` · ${item.evidence_note}` : ''}{item.receipt_id ? ` · Struk ${item.receipt_id}` : ''}<small>{[item.evidence_type, item.created_by, item.created_at].filter(Boolean).join(' · ')}</small></span>
                        <strong>{rupiah(item.amount)}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {request.botTrip.linkedReceipts && request.botTrip.linkedReceipts.length > 0 && <p className="muted">Reimburse terkait: {request.botTrip.linkedReceipts.join(', ')}</p>}
            </section>
          )}
          <DemoEvidence
            title={request.kind === 'PJD' ? 'Lampiran realisasi F-17' : 'Bukti reimburse'}
            downloadAllowed={request.kind === 'PJD' ? canDownloadPjd : canDownloadReceipt}
            loading={signingFiles}
            evidence={(request.evidence ?? []).map((file) => ({ ...file, url: file.storagePath ? signedUrls[file.storagePath] ?? file.url : file.url })).filter((file) => (Boolean(file.url) || Boolean(file.mirrorError) || signingFiles) && (
            !(request.kind === 'PJD' && file.name === 'Form pengajuan F-16')
            && !(request.kind === 'PJD' && file.name === 'Laporan realisasi F-17')
            && !(request.kind === 'PJD' && file.name === 'Laporan hasil perjalanan F-18')
            && !(request.kind === 'PJD' && file.name.startsWith('Struk ') && !hasF17Report)
            && !(request.kind === 'PJD' && file.name.startsWith('Tagihan ') && !hasF17Report)
            ))}
          />
          {action && (
            <div className="confirmation">
              <p>
                {action === 'Disetujui'
                  ? request.kind === 'PJD' && request.status === 'Menunggu Finance'
                    ? `Konfirmasi bahwa Finance sudah mengetahui pengajuan ${request.id}?`
                    : `Setujui ${request.id} senilai ${rupiah(request.amount)}?`
                  : `Tolak pengajuan ${request.id}?`}
              </p>
              {action === 'Ditolak' && (
                <label className="form-field">
                  Alasan penolakan{' '}
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-invalid={!!error}
                    aria-describedby={error ? 'reason-error' : undefined}
                    placeholder="Jelaskan alasan penolakan…"
                  />
                </label>
              )}
              {error && (
                <p id="reason-error" className="form-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
          <div className="dialog-actions">
            <Button
              onClick={() => {
                if (action) {
                  setAction(null);
                  setError('');
                } else close();
              }}
            >
              {action ? 'Kembali' : 'Kembali ke daftar'}
            </Button>
            {!readOnly && canReview && !payment && canDecide(request) && request.source === 'bot' &&
              (action ? (
                <Button
                  variant={action === 'Ditolak' ? 'danger' : 'primary'}
                  disabled={writing}
                  onClick={() => void submitDecision()}
                >
                  {writing ? 'Menyimpan...' : 'Konfirmasi keputusan'}
                </Button>
              ) : (
                <>
                  <Button
                    variant="danger"
                    disabled={readOnly || !canReview || writing}
                    onClick={() => setAction('Ditolak')}
                  >
                    <X size={16} />
                    Tolak
                  </Button>
                  <Button
                    variant="primary"
                    disabled={readOnly || !canReview || writing}
                    onClick={() => setAction('Disetujui')}
                  >
                    <Check size={16} />
                    {request.kind === 'PJD'
                      ? request.status === 'Menunggu Finance'
                        ? 'Ketahui'
                        : request.stage.toLocaleLowerCase('id').includes('f-16')
                          ? 'Setujui F-16'
                          : 'Verifikasi F-17'
                      : 'Setujui'}
                  </Button>
                </>
              ))}
          </div>
        </>
      )}
      </article>
    </section>
  );
}
