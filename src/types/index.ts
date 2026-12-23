export const HOUSE_FEE_IQD = 7000;

export type UserRole = 'collector' | 'manager' | 'owner' | 'admin';
export type CollectionMode = 'solo' | 'pair';
export type HandoverStatus = 'pending' | 'confirmed';
export type SyncState = 'online' | 'sending' | 'synced' | 'offline';
export type PeriodFilter = 'daily' | 'weekly' | 'monthly' | 'all';
export type NotificationType =
  | 'collection_add'
  | 'collection_edit'
  | 'handover'
  | 'report';
export type AlertPriority = 'normal' | 'urgent';

export const ACCOUNT_ADMIN_PHONE = '07711370408';

export function isAdminRole(role?: UserRole | string): boolean {
  return role === 'admin' || role === 'manager' || role === 'owner';
}

export function canManageAccounts(
  account?: { role?: UserRole | string; phone?: string; active?: boolean } | null
): boolean {
  if (!account || account.active === false) return false;
  const cleanPhone = String(account.phone || '').replace(/\D/g, '');
  return (
    account.role === 'admin' &&
    (cleanPhone === ACCOUNT_ADMIN_PHONE || cleanPhone === '9647711370408')
  );
}

export function getRoleLabel(role?: UserRole | string): string {
  switch (role) {
    case 'owner':
      return 'المؤسس';
    case 'manager':
      return 'الإدارة';
    case 'admin':
      return 'مدير النظام';
    case 'collector':
    default:
      return 'جابي';
  }
}

export interface Account {
  id: string;
  name: string;
  role: UserRole;
  title?: string;
  phone: string;
  pin?: string;
  pinHash?: string;
  password?: string;
  passwordHash?: string;
  active: boolean;
}

export interface CollectionEntry {
  id: string;
  collectorId: string;
  collectorName: string;
  collectionMode: CollectionMode;
  partnerId: string;
  partnerName: string;
  date: string; // YYYY-MM-DD
  housesCount: number;
  expectedAmount: number;
  actualAmount: number;
  shortageAmount: number;
  hasException: boolean;
  exceptionReason: string;
  citizenPhone: string;
  citizenAddress: string;
  zoneId?: string;
  zoneName?: string;
  isEdited: boolean;
  editCount: number;
  lastEditedAt: string;
  lastEditedBy: string;
  createdAt: string;
  updatedAt: string;
  _pending?: boolean;
}

export interface AuditLog {
  id: string;
  collectionId: string;
  editorId: string;
  editorName: string;
  editedAt: string;
  oldHousesCount: number;
  newHousesCount: number;
  oldExpectedAmount: number;
  newExpectedAmount: number;
  oldActualAmount: number;
  newActualAmount: number;
  oldCollectionMode: CollectionMode;
  newCollectionMode: CollectionMode;
  oldPartnerName: string;
  newPartnerName: string;
  editReason: string;
}

export interface Handover {
  id: string;
  collectorId: string;
  collectorName: string;
  amount: number;
  note: string;
  date: string; // YYYY-MM-DD
  submittedAt: string; // ISO string
  status: HandoverStatus;
  confirmedBy?: string;
  confirmedAt?: string;
  _pending?: boolean;
}

export interface FieldReport {
  id: string;
  collectorId: string;
  collectorName: string;
  message: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO string
  isRead: boolean;
  _pending?: boolean;
}

export interface ExternalExpense {
  id: string;
  description: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  actorId: string;
  actorName: string;
  relatedId: string;
  createdAt: string;
  isRead: boolean;
}

export interface AdminAlert {
  id: string;
  title: string;
  message: string;
  priority: AlertPriority;
  targetType: 'all' | 'specific';
  targetCollectorId: string;
  targetCollectorName: string;
  sentBy: string;
  createdAt: string;
  readByIds: string[];
  readReceipts: Record<string, string>;
}

export type TrashItemKind = 'person' | 'transaction';
export type TrashEntityType = 'account' | 'collection' | 'handover' | 'expense';

export interface TrashItem {
  id: string;
  kind: TrashItemKind;
  entityType: TrashEntityType;
  originalId: string;
  displayName: string;
  amount: number;
  date: string;
  subtitle: string;
  deletedAt: string;
  deletedBy: string;
  deletedById: string;
  deleteReason: string;
  originalData: Record<string, unknown>;
}

export interface Zone {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  createdAt?: string;
}

export const DEFAULT_ZONES: Zone[] = [
  {
    id: 'zone_muthanna_1',
    name: 'المثنى الأولى',
    active: true,
    sortOrder: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'zone_muthanna_2',
    name: 'المثنى الثانية',
    active: true,
    sortOrder: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export interface BackupSummary {
  accountsCount: number;
  collectionsCount: number;
  handoversCount: number;
  reportsCount: number;
  externalExpensesCount: number;
  auditLogsCount: number;
  notificationsCount: number;
  alertsCount: number;
  zonesCount: number;
  trashCount: number;
  totalCollected: number;
  totalExpected: number;
  totalShortage: number;
  totalHandedOver: number;
  totalExternalExpenses: number;
}

export interface BackupExportPayload {
  version: number;
  appName: string;
  projectId: string;
  exportedAt: string;
  exportedBy: string;
  reason?: string;
  summary: BackupSummary;
  data: {
    accounts: Record<string, unknown>[];
    collections: Record<string, unknown>[];
    handovers: Record<string, unknown>[];
    reports: Record<string, unknown>[];
    external_expenses: Record<string, unknown>[];
    audit_logs: Record<string, unknown>[];
    notifications: Record<string, unknown>[];
    alerts: Record<string, unknown>[];
    zones: Record<string, unknown>[];
  };
}

export interface BackupSnapshot {
  id: string;
  reason: string;
  createdAt: string;
  createdBy: string;
  projectId: string;
  kind: 'auto' | 'manual' | 'pre_reset' | 'pre_delete' | 'pre_restore';
  summary: BackupSummary;
  payloadJson: string;
  truncated?: boolean;
}

export interface PendingQueueItem {
  id: string;
  type: 'addCollection' | 'updateCollection' | 'addHandover' | 'addReport';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AppDataSnapshot {
  accounts: Account[];
  collections: CollectionEntry[];
  auditLogs: AuditLog[];
  handovers: Handover[];
  reports: FieldReport[];
  externalExpenses: ExternalExpense[];
  notifications: AppNotification[];
  alerts: AdminAlert[];
  zones: Zone[];
  trashItems: TrashItem[];
  mode: 'firebase' | 'demo';
  loading: boolean;
  error: string | null;
}
