'use client';
import { ThemeToggle } from '@/components/theme-toggle';
import { CompanyLogo } from '@/components/company-logo';
import { AccountMenu } from './account-menu';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowDownToLine,
  Bell,
  ChevronRight,
  CircleHelp,
  Menu,
  X,
  CalendarDays,
  ArrowUpRight,
} from 'lucide-react';
import { company } from '@/constants/company';
import { navigation } from '@/constants/navigation';
import { Button, Modal } from '@/components/ui';
import { currentMonth } from '@/lib/date';
import { supabase, supabaseConfigured } from '@/lib/supabase/client';
import { loadDashboard, ProfileAccessError } from '@/lib/supabase/dashboard';
import { getFunctionErrorMessage } from '@/lib/supabase/function-error';
import { canDecide, downloadReport, formatBadgeCount, pendingCountForKind } from '@/lib/finance';
import { Overview } from './overview';
import { RequestTable } from './request-table';
import { DetailDialog } from './detail-dialog';
import type {
  AuditEntry,
  Employee,
  FinanceRequest,
  UserProfile,
  Section,
} from '@/types/finance';
const SecondaryViews = dynamic(
  () => import('./secondary-views').then((m) => m.SecondaryViews),
  {
    loading: () => (
      <div className="skeleton" role="status">
        Memuat tampilan…
      </div>
    ),
  },
);
const Login = dynamic(() => import('./login').then((m) => m.Login));
export function Workspace({
  initialSection = 'overview',
}: {
  initialSection?: Section;
}) {
  const [section, setSection] = useState<Section>(initialSection);
  const [requests, setRequests] = useState<FinanceRequest[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [pendingAdminCount, setPendingAdminCount] = useState(0);
  const [month, setMonth] = useState(currentMonth);
  const [dataReady, setDataReady] = useState(false);
  const [employeeManagementReady, setEmployeeManagementReady] = useState(false);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [authenticated, setAuthenticated] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [dataVersion, setDataVersion] = useState(0);
  const [selected, setSelected] = useState<FinanceRequest | null>(null);
  const [sidebar, setSidebar] = useState(false);

  const [toast, setToast] = useState('');
  const [help, setHelp] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [syncingBot, setSyncingBot] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let alive = true;
    let generation = 0;
    const refresh = async () => {
      const version = ++generation;
      setRequests([]);
      setEmployees([]);
      setAudit([]);
      setCurrentUser(null);
      setPendingAdminCount(0);
      setSelected(null);
      setDataReady(false);
      setEmployeeManagementReady(false);
      try {
        const { data: identity, error: authError } =
          await client.auth.getUser();
        if (!alive || version !== generation) return;
        if (authError || !identity.user) {
          setAuthenticated(false);
          setAuthReady(true);
          return;
        }
        const result = await loadDashboard(client);
        if (!alive || version !== generation) return;
        let adminRequestsCount = 0;
        if (result.user.accountRole === 'super_admin') {
          const { count, error } = await client
            .from('registration_requests')
            .select('auth_user_id', { count: 'exact', head: true })
            .or('status.eq.pending,and(status.eq.rejected,auth_deleted_at.is.null)');
          if (!alive || version !== generation) return;
          if (!error) adminRequestsCount = count ?? 0;
        }
        setAuthenticated(true);
        setAuthReady(true);
        setAuthNotice('');
        setRequests(result.requests);
        setEmployees(result.employees);
        setAudit(result.audit);
        setCurrentUser(result.user);
        setPendingAdminCount(adminRequestsCount);
        setDataReady(true);
        setEmployeeManagementReady(result.employeeManagementReady);
        if (result.user.accountRole !== 'super_admin') {
          setSection('overview');
          if (location.hash === '#admin')
            window.history.replaceState(null, '', '#overview');
        }
      } catch (error) {
        if (alive && version === generation) {
          setAuthReady(true);
          if (error instanceof ProfileAccessError) {
            setAuthenticated(false);
            setAuthNotice(
              'Akun belum terhubung ke data karyawan aktif. Minta admin mengaktifkan akses Anda.',
            );
            void client.auth.signOut({ scope: 'local' });
            return;
          }
          setAuthenticated(true);
          setToast(error instanceof Error ? error.message : 'Supabase tidak dapat diakses.');
        }
      }
    };
    void refresh();
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        setSection('overview');
        window.history.replaceState(null, '', '#overview');
      }
      setTimeout(() => {
        if (alive) void refresh();
      }, 0);
    });
    return () => {
      alive = false;
      generation++;
      data.subscription.unsubscribe();
    };
  }, [dataVersion]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const handler = () => {
      const hash = location.hash.slice(1);
      if (hash === 'admin' && currentUser?.accountRole !== 'super_admin') {
        setSection('overview');
        window.history.replaceState(null, '', '#overview');
        return;
      }
      if (navigation.some((n) => n.id === hash)) setSection(hash as Section);
    };
    handler();
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, [currentUser?.accountRole]);
  function navigate(id: Section) {
    if (id === 'admin' && currentUser?.accountRole !== 'super_admin') return;
    setSection(id);
    setSidebar(false);
    window.history.replaceState(null, '', `#${id}`);
    document.title = 'PJD-Report';
  }
  async function syncBotData() {
    if (!supabase || syncingBot) return;
    setSyncingBot(true);
    try {
      const { data, error } = await supabase.functions.invoke('bot-data-sync', {
        body: { month },
      });
      if (error || data?.error) {
        setToast(data?.error ?? (error ? await getFunctionErrorMessage(error) : 'Sinkronisasi gagal.'));
        setDataVersion((version) => version + 1);
      } else {
        setToast(data?.hasMore
          ? 'Batch tersimpan. Klik Sinkronkan bot lagi untuk melanjutkan data berikutnya.'
          : 'Data bot berhasil disimpan dan digabungkan dengan data seeder.');
        setDataVersion((version) => version + 1);
      }
    } catch {
      setToast('API bot belum dapat dihubungi. Periksa URL, API key, dan Edge Function.');
    } finally {
      setSyncingBot(false);
    }
  }
  if (!authReady)
    return (
      <main className="main-content" role="status">
        Memeriksa sesi?
      </main>
    );
  if (!authenticated)
    return <Login notice={authNotice} onEnter={() => setAuthenticated(true)} />;
  const period = new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const monthRequests = requests.filter((request) =>
    request.date.startsWith(month),
  );
  const user = currentUser;
  const resolvedSection: Section = section === 'admin' && user?.accountRole !== 'super_admin'
    ? 'overview'
    : section;
  const active = navigation.find((n) => n.id === resolvedSection)!;
  const pendingReimburseCount = pendingCountForKind(requests, 'Reimburse');
  const pendingPjdCount = pendingCountForKind(requests, 'PJD');
  const actionableFinanceCount = pendingReimburseCount + pendingPjdCount;
  const badgeCountForSection = (id: Section) => {
    if (id === 'reimburse') return pendingReimburseCount;
    if (id === 'pjd') return pendingPjdCount;
    if (id === 'admin') return pendingAdminCount;
    return 0;
  };
  const visibleNavigation = navigation.filter(
    (item) => item.id !== 'admin' || user?.accountRole === 'super_admin',
  );
  return (
    <div className="workspace">
      <a href="#main-content" className="skip-link">
        Lewati ke konten utama
      </a>
      {sidebar && (
        <button
          className="sidebar-backdrop"
          aria-label="Tutup navigasi"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside
        className={`sidebar ${sidebar ? 'is-open' : ''}`}
        aria-label="Navigasi utama"
      >
        <a
          className="brand"
          href="#overview"
          onClick={() => navigate('overview')}
        >
          <CompanyLogo />
        </a>
        <nav>
          {visibleNavigation.map((item, index) => (
            <div key={item.id}>
              {(index === 0 || item.group !== visibleNavigation[index - 1].group) && (
                <p className="nav-label">{item.group}</p>
              )}
              <a
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.id);
                }}
                className={`nav-item ${resolvedSection === item.id ? 'active' : ''}`}
                aria-current={resolvedSection === item.id ? 'page' : undefined}
              >
                <item.icon size={19} />
                <span>{item.label}</span>
                {badgeCountForSection(item.id) > 0 && (
                  <span
                    className="nav-count"
                    aria-label={`${badgeCountForSection(item.id)} perlu diproses`}
                  >
                    {formatBadgeCount(badgeCountForSection(item.id))}
                  </span>
                )}
              </a>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-light" />
            Supabase
            <span>v1.0</span>
          </div>
          <div className="profile" aria-label="Identitas akun">
            <span className="avatar profile-avatar">
              {user?.initials ?? '?'}
            </span>
            <span>
              <strong>{user?.name ?? 'Pengguna belum tersedia'}</strong>
              <small>{user?.role ?? 'Belum terhubung'}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu"
              aria-label="Buka navigasi"
              aria-expanded={sidebar}
              onClick={() => setSidebar(true)}
            >
              <Menu size={22} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{active.label}</strong>
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            <button
              className="icon-button notification-button"
              aria-label={
                actionableFinanceCount > 0
                  ? `Lihat notifikasi, ${formatBadgeCount(actionableFinanceCount)} perlu diproses`
                  : 'Lihat notifikasi'
              }
              onClick={() => setNotifications(true)}
            >
              <Bell size={19} />
              {actionableFinanceCount > 0 && <i aria-hidden="true" />}
            </button>
            <span className="topbar-divider" />
            <AccountMenu user={user} onError={setToast}>
              <button className="topbar-avatar" aria-label="Menu akun">
                {user?.initials ?? '?'}
              </button>
            </AccountMenu>
          </div>
        </header>
        <main id="main-content" className="main-content">
          <div className="page-heading">
            <div className="page-heading-copy">
              <h1>
                {resolvedSection === 'overview' ? 'Dashboard PJD' : active.label}
              </h1>
              <div className="page-heading-description" aria-hidden="true" />
            </div>
            <div
              className={`heading-actions ${resolvedSection === 'overview' ? '' : 'is-empty'}`}
              aria-hidden={resolvedSection !== 'overview'}
            >
              {resolvedSection === 'overview' && (
                <>
                  <label className="date-chip dashboard-month">
                    <CalendarDays size={16} />
                    <input
                      type="month"
                      aria-label="Pilih bulan dan tahun dashboard"
                      value={month}
                      onChange={(event) => {
                        if (event.target.value) setMonth(event.target.value);
                      }}
                    />
                  </label>
                  <Button
                    disabled={exporting || !dataReady || !monthRequests.length}
                    onClick={async () => {
                      setExporting(true);
                      try {
                        await downloadReport(requests, month, false);
                        setToast('Rekap berhasil diunduh.');
                      } catch {
                        setToast('Unduhan gagal. Silakan coba lagi.');
                      } finally {
                        setExporting(false);
                      }
                    }}
                  >
                    <ArrowDownToLine size={16} />
                    {exporting ? 'Menyiapkan…' : 'Ekspor laporan'}
                  </Button>
                </>
              )}
            </div>
          </div>
          {dataReady &&
            (resolvedSection === 'overview' ? (
              <>
                <Overview
                  requests={requests}
                  month={month}
                  period={period}
                  onNavigate={navigate}
                  onSelect={setSelected}
                />
                <RequestTable
                  requests={monthRequests}
                  compact
                  onSelect={setSelected}
                  onViewAll={() => navigate('reimburse')}
                />
              </>
            ) : resolvedSection === 'reimburse' || resolvedSection === 'pjd' ? (
              <RequestTable
                key={resolvedSection}
                requests={requests}
                kind={resolvedSection === 'pjd' ? 'PJD' : 'Reimburse'}
                title={
                  resolvedSection === 'pjd'
                    ? 'Pengajuan perjalanan dinas'
                    : 'Daftar reimburse'
                }
                onSelect={setSelected}
                onSyncBot={syncBotData}
                syncingBot={syncingBot}
              />
            ) : (
              <SecondaryViews
                key={`${resolvedSection}-${employees.map((e) => e.name).join('|')}`}
                section={resolvedSection}
                employees={employees}
                canManageEmployees={
                  user?.accountRole === 'super_admin' && employeeManagementReady
                }
                canDeleteEmployees={
                  user?.accountRole === 'super_admin' && employeeManagementReady
                }
                canEditEmployeeProfiles={
                  user?.accountRole === 'super_admin' && employeeManagementReady
                }
                currentEmployeeId={user?.id ?? null}
                onEmployeesChanged={() => setDataVersion((v) => v + 1)}
                requests={requests}
                audit={audit}
                notify={setToast}
                currentUser={currentUser}
              />
            ))}
          <footer className="page-footer">
            <span>© 2026 {company.legalName}</span>
          </footer>
        </main>
      </div>
      <DetailDialog
        key={selected?.id ?? 'none'}
        request={selected}
        readOnly
        onClose={() => setSelected(null)}
        onDecision={() => {}}
        onPayment={() => {}}
      />
      <Modal
        open={help}
        onOpenChange={setHelp}
        title="Panduan Finance Workspace"
        description="Panduan dashboard perjalanan dinas."
      >
        <div className="guide-content">
          <h3>1. Tinjau pengajuan</h3>
          <p>
            Buka Perjalanan dinas, cari ID atau nama, lalu pilih baris untuk
            membuka detail.
          </p>
          <h3>2. Buat keputusan sesuai tahap</h3>
          <p>Aksi persetujuan dan pencatatan belum tersedia di web.</p>
          <h3>3. Unduh rekap</h3>
          <p>
            Pilih periode di Rekap & laporan. XLSX berisi data yang dapat
            diakses akun Anda.
          </p>
        </div>
      </Modal>
      <Modal
        open={notifications}
        onOpenChange={setNotifications}
        title="Pusat notifikasi"
        description="Pengajuan yang menunggu tindakan."
      >
        <div className="notification-list">
          {requests
            .filter(canDecide)
            .map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  setNotifications(false);
                  setSelected(r);
                }}
              >
                <strong>{r.id}</strong>
                <span>
                  {r.name} · {r.stage}
                </span>
                <ArrowUpRight size={16} />
              </button>
            ))}
        </div>
      </Modal>
      {toast && (
        <div className="toast" role="status">
          <CircleHelp size={18} />
          <span>{toast}</span>
          <button aria-label="Tutup notifikasi" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
