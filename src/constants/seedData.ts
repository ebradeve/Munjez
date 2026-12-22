import type {
  Account,
  AdminAlert,
  AppNotification,
  AuditLog,
  CollectionEntry,
  ExternalExpense,
  FieldReport,
  Handover,
} from '../types';

// Only the primary authorized system admin account (no mock/sample users or demo data)
export const PRESET_ACCOUNTS: Account[] = [
  {
    id: 'admin_main',
    name: 'admin',
    role: 'admin',
    title: 'مدير النظام',
    phone: '07711370408',
    passwordHash: '84b6f722f12c3d028804f6225e918a507816ca8f1ac8fe4de2bacc6597298831',
    active: true,
  },
];

// Clean empty initial dataset — zero mock collections, handovers, reports, alerts, or notifications
export function buildSeedData(): {
  accounts: Account[];
  collections: CollectionEntry[];
  auditLogs: AuditLog[];
  handovers: Handover[];
  reports: FieldReport[];
  externalExpenses: ExternalExpense[];
  notifications: AppNotification[];
  alerts: AdminAlert[];
} {
  return {
    accounts: [...PRESET_ACCOUNTS],
    collections: [],
    auditLogs: [],
    handovers: [],
    reports: [],
    externalExpenses: [],
    notifications: [],
    alerts: [],
  };
}
