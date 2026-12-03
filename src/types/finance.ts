export type Section =
  | 'overview'
  | 'reimburse'
  | 'pjd'
  | 'reports'
  | 'users'
  | 'audit'
  | 'admin';
export type RequestStatus =
  | 'Menunggu'
  | 'Menunggu Finance'
  | 'Menunggu Atasan'
  | 'Menunggu Direktur'
  | 'Menunggu Verifikasi'
  | 'Disetujui'
  | 'Ditolak'
  | 'Dibatalkan';
export interface EvidenceFile {
  name: string;
  url: string;
  previewUrl?: string;
  storagePath?: string;
  mime?: string;
  mirrorError?: string;
  illustration?: boolean;
  externalLink?: boolean;
}
export type BotTripDocument = {
  status?: string | null;
  available?: boolean;
  filename?: string | null;
  mime?: string | null;
  url?: string | null;
  driveUrl?: string | null;
  storagePath?: string | null;
  mirrorError?: string | null;
  acknowledgedBy?: string | null;
  acknowledgedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  verifiedBy?: string | null;
  submittedAt?: string | null;
};
export type BotReceiptDetails = {
  receiptDate?: string | null;
  vendor?: string | null;
  category?: string | null;
  purpose?: string | null;
  financeNote?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  noReceipt?: boolean;
  paidBy?: string | null;
  paidAt?: string | null;
  tripId?: string | null;
};
export type BotTripDetails = {
  destination?: string | null;
  tripStatus?: string | null;
  departDate?: string | null;
  returnDate?: string | null;
  days?: number | null;
  companion?: string | null;
  supervisorName?: string | null;
  reportStatus?: string | null;
  rejectReason?: string | null;
  acknowledgedBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  reportApprovedBy?: string | null;
  reportApprovedAt?: string | null;
  reportRejectedBy?: string | null;
  reportRejectedAt?: string | null;
  documents?: {
    f16?: BotTripDocument;
    f17?: BotTripDocument;
    f18?: BotTripDocument;
  };
  ledger?: { kind: string; amount: number; note?: string | null; recorded_by?: string | null; created_at?: string | null }[];
  realizations?: { description: string; category: string; amount: number; evidence_type: string; evidence_note?: string | null; is_assumption: boolean; receipt_id?: string | null; created_by?: string | null; created_at?: string | null }[];
  settlement?: { kasbon: number; realisasi: number; selisih: number; pelunasan: number; lunas: boolean } | null;
  linkedReceipts?: string[];
  receiptEvidence?: EvidenceFile[];
};
export interface FinanceRequest {
  id: string;
  name: string;
  initials: string;
  department: string;
  title: string;
  date: string;
  createdAt?: string;
  amount: number;
  status: RequestStatus;
  kind: 'Reimburse' | 'PJD';
  stage: string;
  paid?: boolean;
  disbursed?: number;
  items: { label: string; amount: number; quantity?: number; unitPrice?: number }[];
  evidence?: EvidenceFile[];
  source?: 'seed' | 'supabase' | 'bot';
  botReceipt?: BotReceiptDetails;
  botTrip?: BotTripDetails;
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
  golongan?: string;
  name: string;
  department: string;
  whatsapp: string;
  source?: 'supabase' | 'bot';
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
  accountRole?: 'super_admin' | 'finance' | null;
  permissions?: import('@/lib/access-control').RolePermissions;
}
