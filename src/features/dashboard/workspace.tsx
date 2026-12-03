'use client';
import { ThemeToggle } from '@/components/theme-toggle';
import { CompanyLogo } from '@/components/company-logo';
import { AccountMenu } from './account-menu';
import { useEffect, useRef, useState } from 'react';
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
  RefreshCw,
} from 'lucide-react';
import { company } from '@/constants/company';
import { navigation } from '@/constants/navigation';
import { Button, Modal } from '@/components/ui';
import { currentMonth } from '@/lib/date';
import { supabase, supabaseConfigured } from '@/lib/supabase/client';
import { loadDashboard, ProfileAccessError } from '@/lib/supabase/dashboard';
import { getFunctionErrorMessage } from '@/lib/supabase/function-error';
import { sectionFromPath, sectionPath } from '@/lib/section-routes';
import { canDecide, downloadReport, formatBadgeCount, pendingCountForKind } from '@/lib/finance';
import { canAccess, normalizePermissions, permissionForSection } from '@/lib/access-control';
import { Overview } from './overview';
import { RequestTable } from './request-table';
import { DetailPage } from './detail-page';
import type {
  AuditEntry,
  Employee,
  FinanceRequest,
  UserProfile,
  Section,
  RequestStatus,
} from '@/types/finance';

function isPasswordSetupRoute() {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return query.get('mode') === 'reset' || ['recovery', 'invite'].includes(hash.get('type') ?? '');
}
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
  const [waitingFinanceCount, setWaitingFinanceCount] = useState<number | null>(null);
  const [month, setMonth] = useState(currentMonth);
  const [dataReady, setDataReady] = useState(false);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [authenticated, setAuthenticated] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [dataVersion, setDataVersion] = useState(0);
  const refreshDashboard = useRef<null | (() => Promise<void>)>(null);
  const sessionKnown = useRef(false);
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
    let refreshing = false;
    const lastRefreshAt = { current: 0 };
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      const version = ++generation;
      lastRefreshAt.current = Date.now();
      try {
        if (isPasswordSetupRoute()) {
          setAuthenticated(false);
          setDataReady(false);
          setAuthReady(true);
          return;
        }
        const { data: identity, error: authError } =
          await client.auth.getUser();
        if (!alive || version !== generation) return;
        if (authError || !identity.user) {
          sessionKnown.current = false;
          setRequests([]);
          setEmployees([]);
          setAudit([]);
          setCurrentUser(null);
          setPendingAdminCount(0);
          setWaitingFinanceCount(null);
          setSelected(null);
          setDataReady(false);
          setAuthenticated(false);
          setAuthReady(true);
          return;
        }
        sessionKnown.current = true;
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
        setWaitingFinanceCount(result.waitingFinanceCount);
        setDataReady(true);
        if (result.user.accountRole !== 'super_admin') {
          if (location.pathname === '/admin') {
            setSection('overview');
            window.history.replaceState(null, '', '/overview');
          }
        }
      } catch (error) {
        if (alive && version === generation) {
          setAuthReady(true);
          if (error instanceof ProfileAccessError) {
            setRequests([]);
            setEmployees([]);
            setAudit([]);
            setCurrentUser(null);
            setSelected(null);
            setDataReady(false);
            sessionKnown.current = false;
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
      } finally {
        refreshing = false;
      }
    };
    refreshDashboard.current = refresh;
    void refresh();
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        generation++;
        sessionKnown.current = false;
        setRequests([]);
        setEmployees([]);
        setAudit([]);
        setCurrentUser(null);
        setPendingAdminCount(0);
        setWaitingFinanceCount(null);
        setSelected(null);
        setDataReady(false);
        setAuthenticated(false);
        setAuthReady(true);
        setSection('overview');
        window.history.replaceState(null, '', '/login');
        return;
      }
      if (event === 'SIGNED_IN' && !sessionKnown.current && !refreshing) {
        // Only redirect after a fresh sign-in from the public entry route.
        // Supabase can emit SIGNED_IN again when a tab regains focus; preserve
        // deep links (including an open request detail) in that case.
        const pathname = window.location.pathname;
        if (!isPasswordSetupRoute() && (pathname === '/' || pathname === '/login' || pathname === '/dashboard')) {
          setSection('overview');
          window.history.replaceState(null, '', '/overview');
        }
        setTimeout(() => {
          if (alive) void refresh();
        }, 0);
      }
    });
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshAt.current > 60_000) {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const refreshTimer = window.setInterval(() => void refresh(), 5 * 60_000);
    return () => {
      alive = false;
      generation++;
      refreshDashboard.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(refreshTimer);
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (dataVersion > 0) void refreshDashboard.current?.();
  }, [dataVersion]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const syncRoute = () => {
      const pathname = window.location.pathname;
      const requested = sectionFromPath(pathname);
      if (!requested) {
        window.history.replaceState(null, '', authenticated ? '/overview' : '/login');
        setSection('overview');
        return;
      }
      if (authReady && !authenticated && pathname !== '/login' && pathname !== '/') {
        window.history.replaceState(null, '', '/login');
        setSection('overview');
        return;
      }
      if (authenticated && (pathname === '/login' || pathname === '/' || pathname === '/dashboard')) {
        window.history.replaceState(null, '', '/overview');
        setSection('overview');
        return;
      }
      const requestedPermission = permissionForSection(requested);
      if (authReady && authenticated && !canAccess(currentUser?.permissions, requestedPermission)) {
        const fallback = (['overview', 'pjd', 'reimburse', 'reports', 'users', 'audit', 'admin'] as const)
          .find((candidate) => canAccess(currentUser?.permissions, permissionForSection(candidate))) ?? 'overview';
        window.history.replaceState(null, '', sectionPath(fallback));
        setSection(fallback);
        return;
      }
      setSection(requested);
      const detailId = new URLSearchParams(window.location.search).get('detail');
      setSelected(detailId ? requests.find((request) => request.id === detailId) ?? null : null);
    };
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, [authReady, authenticated, currentUser?.permissions, requests]);
  function navigate(id: Section) {
    if (!canAccess(currentUser?.permissions, permissionForSection(id))) return;
    setSelected(null);
    setSection(id);
    setSidebar(false);
    window.history.pushState(null, '', sectionPath(id));
    document.title = 'PJD-Report';
  }
  async function openRequestDetail(request: FinanceRequest) {
    const requiredPermission = request.kind === 'PJD' ? 'pjd.view' : 'reimburse.view';
    let permissions = currentUser?.permissions;
    if (!canAccess(permissions, requiredPermission) && supabase) {
      const { data: allowed, error } = await supabase.rpc('can_access', { p_permission: requiredPermission });
      if (!error && allowed === true) {
        permissions = { ...normalizePermissions(permissions), [requiredPermission]: true };
        setCurrentUser((user) => user ? { ...user, permissions } : user);
      }
    }
    if (!canAccess(permissions, requiredPermission)) {
      setToast('Role Anda belum memiliki izin untuk melihat detail pengajuan ini.');
      return;
    }
    const detailSection: Section = request.kind === 'PJD' ? 'pjd' : 'reimburse';
    setSection(detailSection);
    setSelected(request);
    setSidebar(false);
    window.history.pushState(null, '', `${sectionPath(detailSection)}?detail=${encodeURIComponent(request.id)}`);
    document.title = `${request.id} | PJD-Report`;
  }
  function closeRequestDetail() {
    setSelected(null);
    window.history.replaceState(null, '', sectionPath(section));
    document.title = 'PJD-Report';
  }
  async function syncBotData() {
    if (!supabase || syncingBot) return;
    setSyncingBot(true);
    try {
      const { data, error } = await supabase.functions.invoke('bot-data-sync', {
        body: { month, refresh_files: true },
      });
      if (error || data?.error) {
        setToast(data?.error ?? (error ? await getFunctionErrorMessage(error) : 'Sinkronisasi gagal.'));
        setDataVersion((version) => version + 1);
      } else {
        const fileWarningCount = Array.isArray(data?.fileWarnings) ? data.fileWarnings.length : 0;
        setToast(fileWarningCount
          ? `Data berhasil diperbarui. ${fileWarningCount} lampiran belum tersedia dan tautan cadangan ditampilkan bila ada.${data?.hasMore ? ' Pilih Sinkronkan bot lagi untuk memuat data lainnya.' : ''}`
          : data?.hasMore
            ? 'Data berhasil diperbarui sebagian. Pilih Sinkronkan bot lagi untuk memuat data lainnya.'
            : 'Data berhasil diperbarui.');
        setDataVersion((version) => version + 1);
      }
    } catch {
      setToast('API bot belum dapat dihubungi. Periksa URL, API key, dan Edge Function.');
    } finally {
      setSyncingBot(false);
    }
  }
  async function writeBot(operation: string, payload: Record<string, unknown>, successMessage?: string) {
    if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
    const { data, error } = await supabase.functions.invoke('bot-data-write', { body: { operation, ...payload } });
    if (error || data?.error) throw new Error(data?.error ?? await getFunctionErrorMessage(error));
    if (data?.warning) setToast(String(data.warning));
    else setToast(successMessage ?? 'Perubahan berhasil dikirim ke bot. Menyinkronkan data terbaru...');
    setDataVersion((version) => version + 1);
  }
  async function decideRequest(request: FinanceRequest, status: RequestStatus, reason: string) {
    if (status !== 'Disetujui' && status !== 'Ditolak') throw new Error('Keputusan tidak valid.');
    const action = status === 'Disetujui' ? 'approve' : 'reject';
    if (request.source !== 'bot') throw new Error('Aksi hanya tersedia untuk pengajuan yang berasal dari bot.');
    if (request.kind === 'Reimburse') {
      await writeBot('receipt.decision', { id: request.id, action, reason });
      return;
    }
    const stage = request.stage.toLocaleLowerCase('id');
    const scope = stage.includes('f-18') ? 'hasil' : stage.includes('f-17') ? 'laporan' : 'pengajuan';
    const successMessage = request.kind === 'PJD' && request.status === 'Menunggu Finance' && action === 'approve'
      ? 'Pengajuan sudah diketahui Finance dan diteruskan ke tahap berikutnya. Sinkronkan bot untuk melihat status terbaru.'
      : undefined;
    await writeBot('pjd.decision', { id: request.id, scope, action, reason }, successMessage);
  }
  async function recordPayment(request: FinanceRequest, kind: 'PENCAIRAN' | 'PELUNASAN', amount: number, note: string) {
    if (request.source !== 'bot' || request.kind !== 'PJD') throw new Error('Kasbon hanya tersedia untuk PJD dari bot.');
    await writeBot('pjd.settlement', { id: request.id, kind, amount, note });
  }
  async function markReceiptPaid(request: FinanceRequest, note: string) {
    if (request.source !== 'bot' || request.kind !== 'Reimburse') throw new Error('Aksi hanya tersedia untuk reimburse dari bot.');
    await writeBot('receipt.paid', { id: request.id, note });
  }
  if (!authReady)
    return (
      <main className="workspace-refresh" role="status" aria-label="Memuat workspace" aria-busy="true">
        <aside className="workspace-refresh-sidebar">
          <div className="workspace-refresh-logo"><CompanyLogo /></div>
          <span className="workspace-refresh-line short" />
          <span className="workspace-refresh-line" />
          <span className="workspace-refresh-line" />
          <span className="workspace-refresh-line" />
          <span className="workspace-refresh-line" />
        </aside>
        <section className="workspace-refresh-content">
          <header><span className="workspace-refresh-line short" /><span className="workspace-refresh-avatar" /></header>
          <div className="workspace-refresh-title" />
          <div className="workspace-refresh-cards"><i /><i /><i /><i /></div>
          <div className="workspace-refresh-panel"><span /><span /><span /><span /></div>
          <p>Menyiapkan workspace…</p>
        </section>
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
  const resolvedSection: Section = canAccess(user?.permissions, permissionForSection(section)) ? section : 'overview';
  const active = navigation.find((n) => n.id === resolvedSection)!;
  const pendingReimburseCount = pendingCountForKind(requests, 'Reimburse');
  const localFinanceWaitingCount = requests.filter((request) => request.kind === 'PJD' && request.status === 'Menunggu Finance' && canDecide(request)).length;
  const otherPendingPjdCount = Math.max(0, pendingCountForKind(requests, 'PJD') - localFinanceWaitingCount);
  const pendingPjdCount = otherPendingPjdCount + (waitingFinanceCount ?? localFinanceWaitingCount);
  const actionableFinanceCount = pendingReimburseCount + pendingPjdCount;
  const badgeCountForSection = (id: Section) => {
    if (id === 'reimburse') return pendingReimburseCount;
    if (id === 'pjd') return pendingPjdCount;
    if (id === 'admin') return pendingAdminCount;
    return 0;
  };
  const visibleNavigation = navigation.filter(
    (item) => canAccess(user?.permissions, permissionForSection(item.id)),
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
          href="/overview"
          onClick={(event) => {
            event.preventDefault();
            navigate('overview');
          }}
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
                href={sectionPath(item.id)}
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
            {canAccess(user?.permissions, 'bot.sync') && <Button
              className="topbar-sync-button"
              onClick={syncBotData}
              disabled={syncingBot}
              aria-label={syncingBot ? 'Menyinkronkan data bot' : 'Sinkronkan data bot'}
            >
              <RefreshCw size={16} className={syncingBot ? 'spin' : undefined} />
              <span>{syncingBot ? 'Menyinkronkan…' : 'Sinkronkan bot'}</span>
            </Button>}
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
          {!selected && <div className="page-heading">
            <div className="page-heading-copy">
              <h1>
                {selected ? 'Detail pengajuan' : resolvedSection === 'overview' ? 'Dashboard PJD' : active.label}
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
                  disabled={exporting || !dataReady || !monthRequests.length || !canAccess(user?.permissions, 'reports.view')}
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
          </div>}
          {selected ? (
            <DetailPage
              key={selected.id}
              request={selected}
              readOnly={selected.source !== 'bot'}
              onClose={closeRequestDetail}
              onDecision={decideRequest}
              onPayment={recordPayment}
              onReceiptPaid={markReceiptPaid}
              canReview={selected.kind === 'PJD'
                ? canAccess(user?.permissions, 'pjd.review') && (selected.status !== 'Menunggu Finance' || user?.accountRole === 'finance')
                : canAccess(user?.permissions, 'reimburse.review')}
              canManagePjdSettlement={canAccess(user?.permissions, 'pjd.settlement')}
              canPayReceipt={canAccess(user?.permissions, 'reimburse.pay')}
              canDownloadPjd={canAccess(user?.permissions, 'pjd.documents')}
              canDownloadReceipt={canAccess(user?.permissions, 'reimburse.documents')}
            />
          ) : !dataReady ? (
            <section className="workspace-loading" role="status" aria-live="polite">
              <span className="loading-spinner" aria-hidden="true" />
              Memuat data workspace...
            </section>
          ) : (
            resolvedSection === 'overview' ? (
              <>
                <Overview
                  requests={requests}
                  month={month}
                  period={period}
                  onNavigate={navigate}
                  onSelect={openRequestDetail}
                />
                <RequestTable
                  requests={monthRequests}
                  onSelect={openRequestDetail}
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
                onSelect={openRequestDetail}
              />
            ) : (
              <SecondaryViews
                key={`${resolvedSection}-${employees.map((e) => e.name).join('|')}`}
                section={resolvedSection}
                employees={employees}
                canManageEmployees={canAccess(user?.permissions, 'employees.create')}
                canDeleteEmployees={canAccess(user?.permissions, 'employees.delete')}
                canEditEmployeeProfiles={canAccess(user?.permissions, 'employees.update')}
                currentEmployeeWhatsapp={user?.whatsapp ?? ''}
                onEmployeesChanged={() => void syncBotData()}
                onPermissionsChanged={() => setDataVersion((version) => version + 1)}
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
                  openRequestDetail(r);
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
