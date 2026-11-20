'use client';
import { useState } from 'react';
import { currentMonth } from '@/lib/date';
import type { Employee } from '@/types/finance';
import { Download, FileSpreadsheet } from 'lucide-react';
import { EmployeeDirectory } from './employee-directory';
import { AdminManagement } from './admin-management';
import { Button, EmptyState } from '@/components/ui';
import { downloadReport, rupiah } from '@/lib/finance';
import type { AuditEntry, FinanceRequest, Section } from '@/types/finance';
import type { UserProfile } from '@/types/finance';
export function SecondaryViews({
  section,
  employees,
  canManageEmployees,
  canDeleteEmployees,
  canEditEmployeeProfiles,
  currentEmployeeId,
  onEmployeesChanged,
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
  currentEmployeeId: string | null;
  onEmployeesChanged: () => void;
  requests: FinanceRequest[];
  audit: AuditEntry[];
  notify: (message: string) => void;
  currentUser: UserProfile | null;
}) {
  const [month, setMonth] = useState(currentMonth);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  if (section === 'admin') return <AdminManagement currentUser={currentUser} />;
  if (section === 'reports') {
    const rows = requests.filter((r) => r.date.startsWith(month));
    return (
      <section className="panel report-panel">
        <div className="report-icon">
          <FileSpreadsheet size={30} />
        </div>
        <span className="eyebrow">Laporan bulanan</span>
        <h2>Semua angka, dalam satu rekap.</h2>
        <p>Pilih periode untuk melihat ringkasan dan mengunduh laporan.</p>
        <label className="form-field">
          Periode laporan
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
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
          disabled={busy || !rows.length}
          onClick={async () => {
            setBusy(true);
            try {
              await downloadReport(requests, month, false);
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
          Rekap dari data Supabase yang dapat diakses akun ini.
        </small>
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
        currentEmployeeId={currentEmployeeId}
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
          .map((a) => (
            <article key={a.id}>
              <span className="audit-point" />
              <div>
                <strong>{a.action}</strong>
                <p>
                  {a.actor} <span>·</span> {a.requestId}
                </p>
                <small>{a.date}</small>
              </div>
              <span className="subtle-chip">{a.channel}</span>
            </article>
          ))}
        {!audit.some((a) =>
          `${a.requestId} ${a.action} ${a.actor}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        ) && <EmptyState title="Aktivitas tidak ditemukan" />}
      </div>
    </section>
  );
}
