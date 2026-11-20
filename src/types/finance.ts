export type Section =
  | 'overview'
  | 'reimburse'
  | 'pjd'
  | 'reports'
  | 'users'
  | 'audit'
  | 'admin';
export type RequestStatus = 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Dibatalkan';
export interface EvidenceFile {
  name: string;
  url: string;
  illustration?: boolean;
}
export interface FinanceRequest {
  id: string;
  name: string;
  initials: string;
  department: string;
  title: string;
  date: string;
  amount: number;
  status: RequestStatus;
  kind: 'Reimburse' | 'PJD';
  stage: string;
  paid?: boolean;
  disbursed?: number;
  items: { label: string; amount: number }[];
  evidence?: EvidenceFile[];
}
export interface AuditEntry {
  id: string;
  requestId: string;
  actor: string;
  action: string;
  date: string;
  channel: string;
}

export interface Employee {
  id: string;
  position: string;
  role: string;
  name: string;
  department: string;
  whatsapp: string;
}

export interface UserProfile {
  id: string;
  name: string;
  initials: string;
  role: string;
  position: string;
  department: string | null;
  whatsapp: string;
  email: string | null;
  accountRole?: 'super_admin' | 'staff' | null;
}
