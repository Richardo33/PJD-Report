'use client';
import { DemoEvidence } from '@/components/demo-evidence';
import { useState } from 'react';
import { ReceiptText, Check, X } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import { canDecide, rupiah, shortDate } from '@/lib/finance';
import type { FinanceRequest, RequestStatus } from '@/types/finance';
export function DetailDialog({
  request,
  readOnly = false,
  onClose,
  onDecision,
  onPayment,
}: {
  request: FinanceRequest | null;
  readOnly?: boolean;
  onClose: () => void;
  onPayment: (id: string, amount: number, note: string) => void;
  onDecision: (id: string, status: RequestStatus, reason: string) => void;
}) {
  const [action, setAction] = useState<'Disetujui' | 'Ditolak' | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [payment, setPayment] = useState<'Kasbon' | 'Pelunasan' | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  return (
    <Modal
      open={!!request}
      onOpenChange={(open) => {
        if (!open) {
          setAction(null);
          setReason('');
          setError('');
          onClose();
        }
      }}
      title={
        action
          ? `Konfirmasi ${action === 'Disetujui' ? 'persetujuan' : 'penolakan'}`
          : 'Detail pengajuan'
      }
      description={
        readOnly
          ? 'Data perjalanan dinas: hanya baca.'
          : 'Data contoh: keputusan berlaku selama sesi demo.'
      }
    >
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
                <span>
                  {request.botTrip?.settlement ? 'Selisih realisasi' : readOnly ? 'Sisa nominal' : 'Sisa nominal demo'}{' '}
                  <strong>
                    {request.botTrip?.settlement
                      ? rupiah(Math.abs(request.botTrip.settlement.selisih))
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
                      <span>{entry.kind === 'PENCAIRAN' ? 'Kasbon' : 'Pelunasan'}{entry.note ? ` · ${entry.note}` : ''}</span>
                      <strong>{rupiah(entry.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}
              {!action && canDecide(request) && !request.paid && (
                <div className="payment-buttons">
                  <Button
                    disabled={
                      readOnly ||
                      request.paid ||
                      request.stage === 'Menunggu atasan · F-16' ||
                      request.status === 'Ditolak'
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
                      request.stage === 'Menunggu atasan · F-16' ||
                      request.status === 'Ditolak'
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
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = Number(amount);
                    if (
                      !Number.isSafeInteger(value) ||
                      value <= 0 ||
                      value > request.amount - (request.disbursed ?? 0)
                    ) {
                      setError(
                        'Nominal harus positif dan tidak melebihi sisa nominal demo.',
                      );
                      return;
                    }
                    if (!note.trim()) {
                      setError('Catatan pembayaran wajib diisi.');
                      return;
                    }
                    onPayment(request.id, value, `${payment}: ${note}`);
                    onClose();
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
                    <Button type="button" onClick={() => setPayment(null)}>
                      Batal
                    </Button>
                    <Button type="submit" variant="primary">
                      Konfirmasi pembayaran demo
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
                <div><dt>Diputuskan oleh (WA)</dt><dd>{request.botReceipt.approvedBy || 'Belum diputuskan'}</dd></div>
                {request.botReceipt.tripId && <div><dt>PJD terkait</dt><dd>{request.botReceipt.tripId}</dd></div>}
              </dl>
            </section>
          )}
          {request.botTrip && (
            <section className="bot-detail-section">
              <h4 className="section-label">Perjalanan & laporan F-17</h4>
              <dl className="detail-grid">
                <div><dt>Tanggal perjalanan</dt><dd>{request.botTrip.departDate || '—'} – {request.botTrip.returnDate || '—'}</dd></div>
                <div><dt>Lama perjalanan</dt><dd>{request.botTrip.days ? `${request.botTrip.days} hari` : 'Belum tersedia'}</dd></div>
                <div><dt>Pendamping</dt><dd>{request.botTrip.companion || 'Tidak ada'}</dd></div>
                <div><dt>Status pengajuan F-16</dt><dd>{request.botTrip.tripStatus || 'Belum tersedia'}</dd></div>
                <div><dt>Status laporan F-17</dt><dd>{request.botTrip.reportStatus || 'Belum ada laporan'}</dd></div>
                <div><dt>Diakui oleh (WA)</dt><dd>{request.botTrip.acknowledgedBy || 'Belum tersedia'}</dd></div>
                {request.botTrip.tripStatus === 'Disetujui' && <div><dt>F-16 disetujui oleh</dt><dd>{request.botTrip.approvedBy || 'Nama belum tersedia'}{request.botTrip.approvedAt ? ` · ${request.botTrip.approvedAt}` : ''}</dd></div>}
                {request.botTrip.tripStatus === 'Ditolak' && <div><dt>F-16 ditolak oleh</dt><dd>{request.botTrip.rejectedBy || 'Nama belum tersedia'}{request.botTrip.rejectedAt ? ` · ${request.botTrip.rejectedAt}` : ''}</dd></div>}
                {request.botTrip.reportStatus === 'Disetujui' && <div><dt>F-17 disetujui oleh</dt><dd>{request.botTrip.reportApprovedBy || 'Nama belum tersedia'}{request.botTrip.reportApprovedAt ? ` · ${request.botTrip.reportApprovedAt}` : ''}</dd></div>}
                {request.botTrip.reportStatus === 'Ditolak' && <div><dt>F-17 ditolak oleh</dt><dd>{request.botTrip.reportRejectedBy || 'Nama belum tersedia'}{request.botTrip.reportRejectedAt ? ` · ${request.botTrip.reportRejectedAt}` : ''}</dd></div>}
              </dl>
              {request.botTrip.rejectReason && <p className="form-error">Alasan penolakan: {request.botTrip.rejectReason}</p>}
              {request.botTrip.tripStatus === 'Disetujui' && request.evidence?.some((file) => file.name === 'Form pengajuan F-16') && (
                <div className="approved-document">
                  <div>
                    <strong>Dokumen perjalanan disetujui</strong>
                    <p className="muted">Form F-16 siap dibuka dan dicetak oleh pengaju.</p>
                  </div>
                  <a className="button button-secondary" href={request.evidence.find((file) => file.name === 'Form pengajuan F-16')?.url} target="_blank" rel="noreferrer">Buka / cetak F-16</a>
                </div>
              )}
              {request.botTrip.realizations && request.botTrip.realizations.length > 0 && (
                <>
                  <h4 className="section-label">Realisasi biaya</h4>
                  <div className="bot-detail-list">
                    {request.botTrip.realizations.map((item, index) => (
                      <div key={`${item.description}-${index}`}>
                        <span>{item.description} · {item.category}{item.is_assumption ? ' · Asumsi/manual' : ''}{item.evidence_note ? ` · ${item.evidence_note}` : ''}{item.receipt_id ? ` · Struk ${item.receipt_id}` : ''}</span>
                        <strong>{rupiah(item.amount)}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {request.botTrip.linkedReceipts && request.botTrip.linkedReceipts.length > 0 && <p className="muted">Reimburse terkait: {request.botTrip.linkedReceipts.join(', ')}</p>}
            </section>
          )}
          <DemoEvidence evidence={(request.evidence ?? []).filter((file) =>
            !(request.kind === 'PJD' && file.name === 'Form pengajuan F-16')
            && !(request.kind === 'PJD' && file.name === 'Laporan realisasi F-17' && !request.botTrip?.reportStatus)
            && !(request.kind === 'PJD' && file.name.startsWith('Struk ') && !request.botTrip?.reportStatus)
            && !(request.kind === 'PJD' && file.name.startsWith('Tagihan ') && !request.botTrip?.reportStatus)
          )} />
          {action && (
            <div className="confirmation">
              <p>
                {action === 'Disetujui'
                  ? `Setujui ${request.id} senilai ${rupiah(request.amount)}?`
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
                } else onClose();
              }}
            >
              {action ? 'Kembali' : 'Tutup'}
            </Button>
            {!payment &&
              canDecide(request) &&
              (action ? (
                <Button
                  variant={action === 'Ditolak' ? 'danger' : 'primary'}
                  onClick={() => {
                    if (action === 'Ditolak' && !reason.trim()) {
                      setError('Alasan penolakan wajib diisi.');
                      return;
                    }
                    onDecision(request.id, action, reason);
                    setAction(null);
                    setReason('');
                    onClose();
                  }}
                >
                  Konfirmasi simulasi
                </Button>
              ) : (
                <>
                  <Button
                    variant="danger"
                    disabled={readOnly || !canDecide(request)}
                    onClick={() => setAction('Ditolak')}
                  >
                    <X size={16} />
                    Tolak
                  </Button>
                  <Button
                    variant="primary"
                    disabled={readOnly || !canDecide(request)}
                    onClick={() => setAction('Disetujui')}
                  >
                    <Check size={16} />
                    {request.kind === 'PJD' ? 'Verifikasi laporan' : 'Setujui'}
                  </Button>
                </>
              ))}
          </div>
        </>
      )}
    </Modal>
  );
}
