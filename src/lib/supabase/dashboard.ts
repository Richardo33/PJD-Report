import type { FinanceRequest, AuditEntry, UserProfile, RequestStatus } from '@/types/finance';
import type { Employee } from '@/types/finance';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { mapBotRecords, type BotApiRecord } from '@/lib/bot-api';
import { normalizePermissions } from '@/lib/access-control';

type EmployeeRow = {
  id: string;
  name: string;
  department: string | null;
  position: string;
  wa_number: string;
  role: string;
  active: boolean;
};
type TripRow = {
  id: string;
  external_id: string;
  employee_id: string;
  agenda: string;
  destination: string;
  status: string;
  report_status: string | null;
  created_at: string;
  trip_budget_items: { name: string; amount: number }[];
  trip_evidence: { name: string; storage_path: string; kind: string }[];
};

type Snapshot = {
  requests: FinanceRequest[];
  employees: Employee[];
  audit: AuditEntry[];
  user: UserProfile;
  employeeManagementReady: boolean;
  evidenceUnavailable: boolean;
  waitingFinanceCount: number | null;
};

const PAGE_SIZE = 1000;
type PageResponse<T> = { data: T[] | null; error: PostgrestError | null };

export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResponse<T>>,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { data: rows, error: null };
  }
}

export class ProfileAccessError extends Error {
  constructor() {
    super('Akun belum terhubung ke data karyawan aktif.');
    this.name = 'ProfileAccessError';
  }
}

export function toRequest(
  trip: TripRow,
  employee: EmployeeRow,
  evidence: FinanceRequest['evidence'],
): FinanceRequest {
  const items = trip.trip_budget_items.map((item) => {
    const amount = Number(item.amount);
    if (!Number.isSafeInteger(amount) || amount < 0)
      throw new Error('Nominal anggaran tidak dapat ditampilkan dengan aman.');
    return { label: item.name, amount };
  });
  const amount = items.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isSafeInteger(amount))
    throw new Error('Total anggaran tidak dapat ditampilkan dengan aman.');
  const stage =
    trip.report_status === 'Menunggu Verifikasi'
      ? 'Verifikasi laporan F-17'
      : trip.report_status
        ? `${trip.report_status} · F-17`
        : `${trip.status} · F-16`;
  const status = trip.report_status ?? trip.status;
  const requestStatus = (['Menunggu Finance', 'Menunggu Atasan', 'Menunggu Direktur', 'Menunggu Verifikasi', 'Disetujui', 'Ditolak', 'Dibatalkan'].includes(status)
    ? status
    : 'Menunggu') as RequestStatus;
  return {
    id: trip.external_id,
    name: employee.name,
    initials: employee.name
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
    department: employee.department ?? employee.position,
    title: `${trip.agenda} · ${trip.destination}`,
    date: new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(trip.created_at)),
    createdAt: trip.created_at,
    status: requestStatus,
    kind: 'PJD',
    stage,
    source: trip.external_id.startsWith('DEMO-') ? 'seed' : 'supabase',
    paid: undefined,
    items,
    amount,
    evidence,
  };
}

export async function loadDashboard(client: SupabaseClient): Promise<Snapshot> {
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error('Belum masuk ke Supabase.');
  const profile = await client
    .from('profiles')
    .select('employee_id,active')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle();
  if (profile.error)
    throw new Error('Status akun belum dapat diperiksa. Coba lagi sebentar.');
  if (!profile.data?.active) throw new ProfileAccessError();
  const employeeId = profile.data.employee_id;
  const [accountAccess, roleAccessRows, initialPeople, trips, logs, botApiRows] = await Promise.all([
    client
      .from('admin_accounts')
      .select('role,active')
      .eq('auth_user_id', auth.user.id)
      .maybeSingle(),
    client.from('role_access').select('role,permissions'),
    readAllPages((from, to) => client
      .from('employees')
      .select('id,name,department,position,wa_number,role,active')
      .order('id', { ascending: true })
      .range(from, to)),
    readAllPages((from, to) => client
      .from('trips')
      .select(
        'id,external_id,employee_id,agenda,destination,status,report_status,created_at,trip_budget_items(name,amount),trip_evidence(name,storage_path,kind)',
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)),
    readAllPages((from, to) => client
      .from('trip_audit')
      .select('trip_id,actor_id,action,detail,channel,created_at')
      .order('created_at', { ascending: false })
      .order('trip_id', { ascending: true })
      .range(from, to)),
    readAllPages((from, to) => client
      .from('bot_api_records')
      .select('entity,external_id,payload,source_updated_at')
      .order('entity', { ascending: true })
      .order('external_id', { ascending: true })
      .range(from, to)),
  ]);
  const accountSchemaReady = !accountAccess.error || accountAccess.error.code === 'PGRST205';
  if (accountAccess.error && !accountSchemaReady)
    throw new Error('Role akun belum dapat diperiksa. Periksa migration dan hak akses.');
  const employeeManagementReady = initialPeople.error?.code !== '42703';
  const people = employeeManagementReady
    ? initialPeople
    : await readAllPages((from, to) => client
        .from('employees')
        .select('id,name,department,position,wa_number,role')
        .order('id', { ascending: true })
        .range(from, to));
  const botApiTableMissing = botApiRows.error?.code === 'PGRST205' || botApiRows.error?.code === '42P01';
  if (roleAccessRows.error || people.error || !people.data || trips.error || !trips.data || logs.error || !logs.data || (botApiRows.error && !botApiTableMissing))
    throw new Error(
      roleAccessRows.error ? 'Pengaturan akses belum tersedia. Jalankan migration role permissions di Supabase.' : 'Data Supabase tidak dapat dimuat. Periksa skema dan hak akses.',
    );
  const supabaseEmployees = (people.data as EmployeeRow[]).map((employee) => ({
    ...employee,
    active: employeeManagementReady ? employee.active : true,
  }));
  const records = trips.data as TripRow[];
  const user = supabaseEmployees.find((e) => e.id === employeeId);
  // RLS hides the employee row when that employee has been deactivated.
  // All relevant reads succeeded, so a missing self row means access is no longer active.
  if (!user) throw new ProfileAccessError();
  const accountRole = accountSchemaReady && accountAccess.data?.active
    ? accountAccess.data.role as 'super_admin' | 'finance'
    : null;
  const roleAccess = (roleAccessRows.data ?? []).find((item) => item.role === accountRole);
  const mapped = records.map((trip) => {
      const employee = supabaseEmployees.find((e) => e.id === trip.employee_id);
      if (!employee)
        throw new Error(
          'Data pengaju tidak tersedia untuk salah satu perjalanan.',
        );
      const images = trip.trip_evidence.filter((file) => file.kind === 'foto');
      const evidence = images.map((file) => {
          // Hanya referensi ilustrasi dari seed development; file asli tetap di Storage.
          const prefix = `demo/${trip.external_id}/`;
          const localName = file.storage_path.startsWith(prefix)
            ? file.storage_path.slice(prefix.length)
            : '';
          if (
            trip.external_id.startsWith('DEMO-') &&
            ['alfamart.svg', 'pertamina.svg', 'restoran.svg'].includes(
              localName,
            )
          ) {
            return {
              name: file.name,
              url: `/images/evidence/${localName}`,
              illustration: true,
            };
          }
          return { name: file.name, url: '', storagePath: file.storage_path };
        });
      return toRequest(
        trip,
        employee,
        evidence,
      );
    });
  const botRecords = botApiTableMissing ? [] : (botApiRows.data ?? []) as BotApiRecord[];
  const botData = mapBotRecords(
    botRecords,
    supabaseEmployees.filter((employee) => employee.active).map((employee) => ({
      id: employee.id,
      name: employee.name,
      position: employee.position,
      role: employee.role,
      department: employee.department ?? 'Belum ditentukan',
      whatsapp: employee.wa_number,
      source: 'supabase' as const,
    })),
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()),
  );
  const requestsById = new Map<string, FinanceRequest>();
  for (const request of mapped) requestsById.set(request.id, request);
  for (const request of botData.requests) requestsById.set(request.id, request);
  const combinedAudit = [
    ...logs.data.map((log) => ({
      id: `${log.trip_id}-${log.created_at}-${log.action}`,
      requestId: records.find((t) => t.id === log.trip_id)?.external_id ?? '—',
      actor: supabaseEmployees.find((e) => e.id === log.actor_id)?.name ?? 'Tidak tersedia',
      action: log.action,
      date: log.created_at,
      channel: log.channel,
    })),
    ...botData.audit,
  ].toSorted((a, b) => b.date.localeCompare(a.date));
  return {
    employeeManagementReady,
    evidenceUnavailable: false,
    waitingFinanceCount: botData.waitingFinanceCount,
    requests: [...requestsById.values()].toSorted((a, b) => b.date.localeCompare(a.date)),
    employees: botData.employees,
    audit: combinedAudit,
    user: {
      id: user.id,
      name: user.name,
      initials: user.name
        .split(/\s+/)
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase(),
      role: user.role,
      position: user.position,
      department: user.department,
      whatsapp: user.wa_number,
      email: auth.user.email ?? null,
      accountRole,
      permissions: normalizePermissions(roleAccess?.permissions),
    },
  };
}
