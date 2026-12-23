import type {
  Account,
  AdminAlert,
  AlertPriority,
  AppDataSnapshot,
  AuditLog,
  BackupExportPayload,
  BackupSnapshot,
  BackupSummary,
  CollectionEntry,
  CollectionMode,
  ExternalExpense,
  FieldReport,
  Handover,
  PendingQueueItem,
  TrashItem,
  UserRole,
  Zone,
} from '../types';

export const OperationType: Readonly<{
  CREATE: 'create';
  UPDATE: 'update';
  DELETE: 'delete';
  LIST: 'list';
  GET: 'get';
  WRITE: 'write';
}>;

export function getDataMode(): 'firebase' | 'demo';
export function isFirebaseActive(): boolean;
export function testConnection(): Promise<boolean>;
export function getPendingQueue(): PendingQueueItem[];
export function getSavedSession(): Account | null;
export function saveSession(account: Account | null): void;
export function ensureSeeded(): Promise<void>;

export function loginWithPhonePin(
  phoneInput: string,
  pinInput: string
): Promise<{ ok: true; account: Account } | { ok: false; error: string }>;

export function subscribeToAppData(opts: {
  onUpdate: (snapshot: Omit<AppDataSnapshot, 'mode'> & { mode: 'firebase' | 'demo' }) => void;
  onError?: (msg: string) => void;
  onModeChange?: (mode: 'firebase' | 'demo') => void;
}): () => void;

export function addCollectionEntry(input: {
  collector: Account;
  housesCount: number;
  actualAmount: number;
  collectionMode: CollectionMode;
  partner: Account | null;
  date: string;
  hasException: boolean;
  exceptionReason: string;
  citizenPhone: string;
  citizenAddress: string;
  zoneId?: string;
  zoneName?: string;
}): Promise<{ status: 'synced' | 'queued'; entry: CollectionEntry }>;

export function updateCollectionWithAudit(input: {
  existingEntry: CollectionEntry;
  editor: Account;
  housesCount: number;
  actualAmount: number;
  collectionMode: CollectionMode;
  partner: Account | null;
  hasException: boolean;
  exceptionReason: string;
  citizenPhone: string;
  citizenAddress: string;
  zoneId?: string;
  zoneName?: string;
  editReason: string;
}): Promise<{ status: 'synced' | 'queued'; updatedEntry: CollectionEntry; auditLog: AuditLog }>;

export function addHandoverEntry(input: {
  collector: Account;
  amount: number;
  note: string;
}): Promise<{ status: 'synced' | 'queued'; entry: Handover }>;

export function confirmHandoverStatus(input: {
  handoverId: string;
  adminName: string;
}): Promise<void>;

export function addFieldReport(input: {
  collector: Account;
  message: string;
}): Promise<{ status: 'synced' | 'queued'; entry: FieldReport }>;

export function markReportRead(reportId: string): Promise<void>;

export function saveExternalExpense(input: {
  id?: string;
  description: string;
  amount: number;
  date: string;
  notes: string;
  adminName: string;
}): Promise<void>;

export function deleteExternalExpense(id: string): Promise<void>;
export function flushPendingQueue(): Promise<number>;

export function saveAccount(input: {
  id?: string;
  name: string;
  phone: string;
  pin?: string;
  password?: string;
  role: UserRole;
  title?: string;
  active?: boolean;
}): Promise<Account>;

export function toggleAccountActive(
  accountId: string,
  nextActive: boolean
): Promise<void>;

export function deleteAccountById(accountId: string): Promise<void>;

export function deleteAccountWithAudit(input: {
  targetAccount: Account;
  actor: Account;
  reason?: string;
}): Promise<AuditLog>;

export function deleteCollectionWithAudit(input: {
  entry: CollectionEntry;
  actor: Account;
  reason?: string;
}): Promise<AuditLog>;

export function deleteHandoverWithAudit(input: {
  handover: Handover;
  actor: Account;
  reason?: string;
}): Promise<AuditLog>;

export function deleteExternalExpenseWithAudit(input: {
  expense: ExternalExpense;
  actor: Account;
  reason?: string;
}): Promise<AuditLog>;

export function moveAccountToTrashWithAudit(input: {
  targetAccount: Account;
  actor: Account;
  reason?: string;
}): Promise<TrashItem>;

export function moveCollectionToTrashWithAudit(input: {
  entry: CollectionEntry;
  actor: Account;
  reason?: string;
}): Promise<TrashItem>;

export function moveHandoverToTrashWithAudit(input: {
  handover: Handover;
  actor: Account;
  reason?: string;
}): Promise<TrashItem>;

export function moveExternalExpenseToTrashWithAudit(input: {
  expense: ExternalExpense;
  actor: Account;
  reason?: string;
}): Promise<TrashItem>;

export function restoreTrashItemWithAudit(input: {
  trashItem: TrashItem;
  actor: Account;
}): Promise<AuditLog>;

export function permanentlyDeleteTrashItemWithAudit(input: {
  trashItem: TrashItem;
  actor: Account;
  reason?: string;
}): Promise<AuditLog>;

export function markNotificationRead(notificationId: string): Promise<void>;
export function markAllNotificationsRead(unreadIds: string[]): Promise<void>;

export function sendAdminAlert(input: {
  title: string;
  message: string;
  priority: AlertPriority;
  targetType: 'all' | 'specific';
  targetCollector: Account | null;
  adminName: string;
}): Promise<AdminAlert>;

export function acknowledgeAlert(input: {
  alert: AdminAlert;
  collectorId: string;
}): Promise<void>;

export function deleteAdminAlert(alertId: string): Promise<void>;

export function saveZone(input: {
  id?: string;
  name: string;
  active?: boolean;
  sortOrder?: number;
  actor: Account;
}): Promise<Zone>;

export function toggleZoneActive(input: {
  zone: Zone;
  nextActive: boolean;
  actor: Account;
}): Promise<Zone>;

export function deleteZone(input: {
  zoneId: string;
  actor: Account;
}): Promise<void>;

export interface ProgressUpdate {
  percent: number;
  message: string;
}

export function buildFullBackupPayload(input: {
  actor: Account;
  reason?: string;
}): Promise<BackupExportPayload>;

export function createAutoSnapshot(input: {
  actor: Account;
  reason?: string;
  kind?: BackupSnapshot['kind'];
}): Promise<BackupSnapshot>;

export function maybeRunDailyAutoSnapshot(
  actor: Account
): Promise<BackupSnapshot | null>;

export function subscribeToBackups(input: {
  actor: Account;
  onUpdate: (backups: BackupSnapshot[]) => void;
  onError?: (msg: string) => void;
}): () => void;

export function deleteBackupSnapshot(input: {
  backupId: string;
  actor: Account;
}): Promise<void>;

export function parseAndValidateBackupPayload(
  rawText: string | Record<string, unknown>
): BackupExportPayload;

export function restoreFromBackupPayload(input: {
  payload: string | BackupExportPayload | Record<string, unknown>;
  actor: Account;
  onProgress?: (p: ProgressUpdate) => void;
}): Promise<BackupSummary>;

export function restoreLatestSnapshot(input: {
  backups: BackupSnapshot[];
  actor: Account;
  onProgress?: (p: ProgressUpdate) => void;
}): Promise<BackupSummary>;

export function factoryResetApp(input: {
  actor: Account;
  onProgress?: (p: ProgressUpdate) => void;
}): Promise<void>;

export interface ClearAllFinancialResult {
  deletedCount: number;
  batchesCommitted: number;
  breakdown: {
    collections: number;
    handovers: number;
    externalExpenses: number;
    auditLogs: number;
    reports: number;
    notifications: number;
    alerts: number;
    deletedAccounts: number;
    localNotificationsCleared: number;
  };
}

export function clearAllFinancialOperationsAndNotifications(input: {
  actor: Account;
  onProgress?: (p: ProgressUpdate) => void;
}): Promise<ClearAllFinancialResult>;
