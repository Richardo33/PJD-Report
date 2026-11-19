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
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  X,
  CalendarDays,
  ArrowUpRight,
} from 'lucide-react';
import { company } from '@/constants/company';
import { navigation } from '@/constants/navigation';
import { Button, Modal } from '@/components/ui';
import { currentMonth } from '@/lib/date';
import { supabase, supabaseConfigured } from '@/lib/supabase/client';
import { loadDashboard } from '@/lib/supabase/dashboard';
import { downloadReport } from '@/lib/finance';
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
const subtitles: Record<Section, string> = {
  overview: 'Pantau pengajuan dan kelola keputusan, dalam satu tempat.',
  reimburse: 'Tinjau bukti dan proses pengajuan reimburse tim Anda.',
  pjd: 'Pantau anggaran, realisasi, dan tahapan perjalanan dinas.',
  reports: 'Ringkasan keuangan yang siap untuk pelaporan.',
  users: 'Kelola data karyawan pengaju reimburse dan perjalanan dinas.',
  audit: 'Setiap proses tercatat, setiap keputusan dapat ditelusuri.',
};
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
  const [month, setMonth] = useState(currentMonth);
  const [dataReady, setDataReady] = useState(false);
  const [employeeManagementReady, setEmployeeManagementReady] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState(
    supabaseConfigured
      ? 'Memuat data Supabase?'
      : 'Konfigurasi Supabase belum tersedia.',
  );
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [authenticated, setAuthenticated] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [selected, setSelected] = useState<FinanceRequest | null>(null);
  const [sidebar, setSidebar] = useState(false);

  const [toast, setToast] = useState('');
  const [help, setHelp] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [exporting, setExporting] = useState(false);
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
        setAuthenticated(true);
        setAuthReady(true);
        const result = await loadDashboard(client);
        if (!alive || version !== generation) return;
        setRequests(result.requests);
        setEmployees(result.employees);
        setAudit(result.audit);
        setCurrentUser(result.user);
        setDataReady(true);
        setEmployeeManagementReady(result.employeeManagementReady);
        setConnectionMessage(
          !result.employeeManagementReady
            ? 'Data PJD berhasil dimuat. Pengelolaan karyawan memerlukan migration database terbaru.'
            : result.evidenceUnavailable
              ? 'Data PJD berhasil dimuat, tetapi sebagian bukti belum dapat diakses.'
              : 'Data Supabase terhubung. Aksi persetujuan dan pencatatan masih dalam tahap pengembangan.',
        );
      } catch (error) {
        if (alive && version === generation) {
          setAuthReady(true);
          setConnectionMessage(
            error instanceof Error
              ? error.message
              : 'Supabase tidak dapat diakses.',
          );
        }
      }
    };
    void refresh();
    const { data } = client.auth.onAuthStateChange(() => {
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
      if (navigation.some((n) => n.id === hash)) setSection(hash as Section);
    };
    handler();
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  function navigate(id: Section) {
    setSection(id);
    setSidebar(false);
    window.history.replaceState(null, '', `#${id}`);
    document.title = `${navigation.find((n) => n.id === id)?.label} | Indotek Finance`;
  }
  if (!authReady)
    return (
      <main className="main-content" role="status">
        Memeriksa sesi?
      </main>
    );
  if (!authenticated) return <Login onEnter={() => setAuthenticated(true)} />;
  const period = new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const monthRequests = requests.filter((request) =>
    request.date.startsWith(month),
  );
  const today = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());
  const user = currentUser;
  const active = navigation.find((n) => n.id === section)!;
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
          {navigation.map((item, index) => (
            <div key={item.id}>
              {(index === 0 || item.group !== navigation[index - 1].group) && (
                <p className="nav-label">{item.group}</p>
              )}
              <a
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.id);
                }}
                className={`nav-item ${section === item.id ? 'active' : ''}`}
                aria-current={section === item.id ? 'page' : undefined}
              >
                <item.icon size={19} />
                <span>{item.label}</span>
                {item.id === 'reimburse' && (
                  <span className="nav-count">
                    {
                      requests.filter(
                        (r) =>
                          r.kind === 'Reimburse' && r.status === 'Menunggu',
                      ).length
                    }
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
            <span className="demo-chip">Supabase workspace</span>
            <button
              className="icon-button"
              aria-label="Cari pengajuan"
              onClick={() => {
                navigate('reimburse');
                setTimeout(
                  () =>
                    document
                      .querySelector<HTMLInputElement>(
                        'input[aria-label="Cari pengajuan"]',
                      )
                      ?.focus(),
                  0,
                );
              }}
            >
              <Search size={19} />
            </button>
            <button
              className="icon-button notification-button"
              aria-label="Lihat notifikasi"
              onClick={() => setNotifications(true)}
            >
              <Bell size={19} />
              <i />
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
            <div>
              <div className="page-eyebrow">
                Ringkasan Finance <span>/</span> {period}
              </div>
              <h1>
                {section === 'overview' ? 'Dashboard PJD' : active.label}
                <span className="heading-dot">.</span>
              </h1>
              <p>{subtitles[section]}</p>
            </div>
            <div className="heading-actions">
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
            </div>
          </div>
          <div className="welcome-line">
            <span>
              <span className="status-light" />
              Selamat bekerja.{' '}
              <span className="welcome-muted">
                Berikut aktivitas keuangan tim Anda.
              </span>
            </span>
            <span>{today}</span>
          </div>
          <div className="info-banner" role="status">
            {connectionMessage}
          </div>
          {dataReady &&
            (section === 'overview' ? (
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
            ) : section === 'reimburse' || section === 'pjd' ? (
              <>
                <div className="info-banner">
                  <ShieldCheck size={18} />
                  <span>
                    {section === 'pjd'
                      ? 'Aksi Finance mencakup verifikasi F-17. Tahapan atasan dan Direktur tetap melalui WhatsApp.'
                      : 'Pengajuan baru dilakukan melalui WhatsApp. Tinjau detail sebelum membuat keputusan.'}
                  </span>
                </div>
                <RequestTable
                  key={section}
                  requests={requests}
                  kind={section === 'pjd' ? 'PJD' : 'Reimburse'}
                  title={
                    section === 'pjd'
                      ? 'Pengajuan perjalanan dinas'
                      : 'Daftar reimburse'
                  }
                  onSelect={setSelected}
                />
              </>
            ) : (
              <SecondaryViews
                key={`${section}-${employees.map((e) => e.name).join('|')}`}
                section={section}
                employees={employees}
                canManageEmployees={
                  user?.role === 'finance' && employeeManagementReady
                }
                currentEmployeeId={user?.id ?? null}
                onEmployeesChanged={() => setDataVersion((v) => v + 1)}
                requests={requests}
                audit={audit}
                notify={setToast}
              />
            ))}
          <footer className="page-footer">
            <span>© 2026 {company.legalName}</span>
            <span>
              <ShieldCheck size={13} />
              PJD: akses baca
              <span className="footer-divider">·</span>
              <button
                onClick={() => {
                  if (supabase) void supabase.auth.signOut();
                }}
              >
                <LogOut size={13} />
                Keluar
              </button>
            </span>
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
          <div className="info-banner">
            Sinkronisasi bot dan aksi perubahan data belum tersedia.
          </div>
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
            .filter((r) => r.status === 'Menunggu')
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
