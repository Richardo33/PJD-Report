'use client';
import { useState } from 'react';
import { currentMonth } from '@/lib/date';
import type { Employee } from '@/types/finance';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react';
import { EmployeeDirectory } from './employee-directory';
import { AdminManagement } from './admin-management';
import { Button, EmptyState } from '@/components/ui';
import { downloadReport, rupiah, shortDate } from '@/lib/finance';
import type { AuditEntry, FinanceRequest, Section } from '@/types/finance';
import type { UserProfile } from '@/types/finance';
import { canAccess } from '@/lib/access-control';
export function SecondaryViews({
  section,
  employees,
  canManageEmployees,
  canDeleteEmployees,
  canEditEmployeeProfiles,
  currentEmployeeWhatsapp,
  onEmployeesChanged,
  onPermissionsChanged,
  requests,
  audit,
  notify,
  currentUser,
}: {
  section: Section;
  employees: Employee[];
  canManageEmployees: boolean;
  canDeleteEmployees: boolean;
  canEditEmployeeProfiles: boolean;
  currentEmployeeWhatsapp: string;
  onEmployeesChanged: () => void;
  onPermissionsChanged: () => void;
  requests: FinanceRequest[];
  audit: AuditEntry[];
  notify: (message: string) => void;
  currentUser: UserProfile | null;
}) {
  const [startMonth, setStartMonth] = useState(currentMonth);
  const [endMonth, setEndMonth] = useState(currentMonth);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [reportPage, setReportPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  if (section === 'admin') return currentUser?.permissions?.['admins.manage'] ? <AdminManagement currentUser={currentUser} onPermissionsChanged={onPermissionsChanged} /> : <EmptyState title="Akses tidak tersedia" description="Bagian ini hanya dapat dibuka oleh role yang memiliki izin Manajemen Admin." />;
  if (section === 'reports' && !canAccess(currentUser?.permissions, 'reports.view')) return <EmptyState title="Akses laporan tidak tersedia" />;
  if (section === 'audit' && !canAccess(currentUser?.permissions, 'audit.view')) return <EmptyState title="Akses aktivitas tidak tersedia" />;
  if (section === 'users' && !canAccess(currentUser?.permissions, 'employees.view')) return <EmptyState title="Akses karyawan tidak tersedia" />;
  if (section === 'reports') {
    const invalidPeriod = startMonth > endMonth;
    const employeeNames = [...new Set(requests.map((request) => request.name).filter(Boolean))]
      .toSorted((a, b) => a.localeCompare(b, 'id'));
    const rows = requests
      .filter((request) => {
        const requestMonth = request.date.slice(0, 7);
        return !invalidPeriod && requestMonth >= startMonth && requestMonth <= endMonth
          && (!selectedEmployee || request.name === selectedEmployee);
      })
      .toSorted((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date) || b.id.localeCompare(a.id));
    const reportPageSize = 10;
    const reportPages = Math.max(1, Math.ceil(rows.length / reportPageSize));
    const currentReportPage = Math.min(reportPage, reportPages);
    const visibleRows = rows.slice((currentReportPage - 1) * reportPageSize, currentReportPage * reportPageSize);
    return (
      <section className="panel report-panel">
        <div className="report-icon">
          <FileSpreadsheet size={30} />
        </div>
        <span className="eyebrow">Rekap pengajuan</span>
        <h2>Semua angka, dalam satu rekap.</h2>
        <p>Pilih bulan atau rentang waktu dan karyawan untuk melihat data yang sesuai.</p>
        <div className="report-filters">
          <label className="form-field">
            Dari bulan
            <input type="month" value={startMonth} max={endMonth} onChange={(e) => { setStartMonth(e.target.value); setReportPage(1); }} />
          </label>
          <label className="form-field">
            Sampai bulan
            <input type="month" value={endMonth} min={startMonth} onChange={(e) => { setEndMonth(e.target.value); setReportPage(1); }} />
          </label>
          <label className="form-field">
            Karyawan
            <select value={selectedEmployee} onChange={(e) => { setSelectedEmployee(e.target.value); setReportPage(1); }}>
              <option value="">Semua karyawan</option>
              {employeeNames.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </div>
        {invalidPeriod && <p className="report-period-error" role="alert">Bulan awal tidak boleh melewati bulan akhir.</p>}
        <div className="report-stats">
          <div>
            <span>Total pengajuan</span>
            <strong>{rows.length}</strong>
          </div>
          <div>
            <span>Nominal pengajuan</span>
            <strong>
              {rupiah(rows.reduce((sum, r) => sum + r.amount, 0))}
            </strong>
          </div>
          <div>
            <span>Disetujui</span>
            <strong>
              {rows.filter((r) => r.status === 'Disetujui').length}
            </strong>
          </div>
        </div>
        <Button
          variant="primary"
          disabled={busy || !rows.length || invalidPeriod}
          onClick={async () => {
            setBusy(true);
            try {
              await downloadReport(rows, startMonth, false, endMonth, selectedEmployee || undefined);
              notify('Rekap berhasil diunduh.');
            } catch {
              notify('Unduhan gagal. Silakan coba lagi.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download size={17} />
          {busy ? 'Menyiapkan file…' : 'Unduh rekap XLSX'}
        </Button>
        <small className="report-caption">
          {selectedEmployee ? `Menampilkan data ${selectedEmployee}.` : 'Menampilkan data semua karyawan.'} Periode {startMonth}–{endMonth}.
        </small>
        <div className="report-preview">
          <div className="report-preview-heading">
            <h3>Pratinjau data</h3>
            <span>{rows.length} pengajuan</span>
          </div>
          <div className="report-preview-scroll">
            <table className="report-preview-table">
              <thead><tr><th>ID</th><th>Tanggal</th><th>Pengaju</th><th>Jenis</th><th>Nominal</th><th>Status</th></tr></thead>
              <tbody>
                {visibleRows.map((request) => (
                  <tr key={request.id}>
                    <td><strong>{request.id}</strong></td>
                    <td>{shortDate(request.date)}</td>
                    <td>{request.name}</td>
                    <td>{request.kind}</td>
                    <td className="report-preview-amount">{rupiah(request.amount)}</td>
                    <td>{request.status}</td>
                  </tr>
                ))}
                {!visibleRows.length && <tr><td colSpan={6} className="report-preview-empty">{invalidPeriod ? 'Periksa rentang bulan yang dipilih.' : 'Tidak ada pengajuan pada filter ini.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>Menampilkan {rows.length ? (currentReportPage - 1) * reportPageSize + 1 : 0}–{Math.min(currentReportPage * reportPageSize, rows.length)} dari {rows.length} pengajuan</span>
            <div className="pagination">
              <button disabled={currentReportPage === 1} onClick={() => setReportPage(currentReportPage - 1)} aria-label="Halaman sebelumnya"><ChevronLeft size={16} /></button>
              <span aria-live="polite">{currentReportPage} / {reportPages}</span>
              <button disabled={currentReportPage === reportPages} onClick={() => setReportPage(currentReportPage + 1)} aria-label="Halaman berikutnya"><ChevronRight size={16} /></button>
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (section === 'users')
    return (
      <EmployeeDirectory
        employees={employees}
        canManage={canManageEmployees}
        canDelete={canDeleteEmployees}
        canEditProfile={canEditEmployeeProfiles}
        currentEmployeeWhatsapp={currentEmployeeWhatsapp}
        onChanged={onEmployeesChanged}
        notify={notify}
      />
    );
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Jejak aktivitas</h2>
          <p>Riwayat pengajuan dan simulasi keputusan Finance.</p>
        </div>
        <input
          className="standalone-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari ID atau aktivitas…"
          aria-label="Cari aktivitas"
        />
      </div>
      <div className="audit-list">
        {audit
          .filter((a) =>
            `${a.requestId} ${a.action} ${a.actor}`
              .toLowerCase()
              .includes(search.toLowerCase()),
          )
          .map((a) => {
            const source = a.channel.toLocaleLowerCase('id').replace(/[^a-z]/g, '');
            const channel = source === 'wa' || source.includes('whatsapp')
              ? 'WhatsApp'
              : source === 'tele' || source.includes('telegram')
                ? 'Telegram'
                : a.channel;
            const sourceClass = channel === 'WhatsApp'
              ? 'is-whatsapp'
              : channel === 'Telegram' ? 'is-telegram' : '';
            return (
            <article key={a.id}>
              <span className="audit-point" />
              <div>
                <strong>{a.action}</strong>
                <p>
                  {a.actor} <span>·</span> {a.requestId}
                </p>
                <small>{a.date}</small>
              </div>
              <span className={`subtle-chip audit-source-chip ${sourceClass}`}>{channel || 'Sumber tidak diketahui'}</span>
            </article>
            );
          })}
        {!audit.some((a) =>
          `${a.requestId} ${a.action} ${a.actor}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        ) && <EmptyState title="Aktivitas tidak ditemukan" />}
      </div>
    </section>
  );
}
