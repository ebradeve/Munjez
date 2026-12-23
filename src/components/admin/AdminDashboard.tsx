import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  X,
  LayoutDashboard,
  Banknote,
  FileSpreadsheet,
  MessageSquareWarning,
  WalletCards,
  LogOut,
  Printer,
  CheckCircle2,
  AlertTriangle,
  History,
  Trash2,
  Pencil,
  Plus,
  Loader2,
  Eye,
  Lock,
  Home,
  UsersRound,
  BellRing,
  Image as ImageIcon,
  DatabaseBackup,
  MapPin,
  Layers,
} from 'lucide-react';
import type {
  Account,
  AdminAlert,
  AppNotification,
  AuditLog,
  BackupSnapshot,
  CollectionEntry,
  ExternalExpense,
  FieldReport,
  Handover,
  NotificationType,
  PeriodFilter,
  SyncState,
  TrashItem,
  Zone,
} from '../../types';
import { canManageAccounts, DEFAULT_ZONES } from '../../types';
import {
  confirmHandoverStatus,
  moveCollectionToTrashWithAudit,
  moveExternalExpenseToTrashWithAudit,
  moveHandoverToTrashWithAudit,
  markAllNotificationsRead,
  markNotificationRead,
  markReportRead,
  saveExternalExpense,
} from '../../services/dataService';
import {
  playNotificationChime,
  showBrowserNotification,
} from '../../services/notificationService';
import {
  detectPotentialDuplicatePairs,
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
  formatNumber,
  isDateInPeriod,
  normalizeDigits,
  todayISO,
} from '../../utils/format';
import { BrandMark } from '../BrandMark';
import { SyncStatusBar } from '../SyncStatusBar';
import { PWAInstallButton } from '../PWAInstallButton';
import { AuditModal } from './AuditModal';
import { PrintReport } from './PrintReport';
import { NotificationsBell } from './NotificationsBell';
import { AccountsManager } from './AccountsManager';
import { AdminAlertsManager } from './AdminAlertsManager';
import {
  ReportImageExportModal,
  type ExportPeriod,
} from './ReportImageExportModal';
import {
  DeleteConfirmModal,
  type DeleteModalTarget,
} from './DeleteConfirmModal';
import { TrashBinManager } from './TrashBinManager';
import { BackupResetManager } from './BackupResetManager';

type AdminTab =
  | 'overview'
  | 'handovers'
  | 'collections'
  | 'reports'
  | 'expenses'
  | 'alerts'
  | 'accounts'
  | 'trash'
  | 'backups';

interface AdminDashboardProps {
  user: Account;
  accounts: Account[];
  collections: CollectionEntry[];
  auditLogs: AuditLog[];
  handovers: Handover[];
  reports: FieldReport[];
  externalExpenses: ExternalExpense[];
  notifications: AppNotification[];
  alerts: AdminAlert[];
  zones?: Zone[];
  backups?: BackupSnapshot[];
  trashItems?: TrashItem[];
  syncState: SyncState;
  pendingCount: number;
  dataMode: 'firebase' | 'demo';
  initialTab?: AdminTab;
  onReturnHome?: () => void;
  onRetryQueue: () => void;
  onSyncPulse: (state: 'sending' | 'synced') => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
  onLogout: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  accounts,
  collections,
  auditLogs,
  handovers,
  reports,
  externalExpenses,
  notifications,
  alerts,
  zones = DEFAULT_ZONES,
  backups = [],
  trashItems = [],
  syncState,
  pendingCount,
  dataMode,
  initialTab = 'overview',
  onReturnHome,
  onRetryQueue,
  onSyncPulse,
  onNotify,
  onLogout,
}) => {
  const allowAccountManagement = canManageAccounts(user);
  const isStrictAdminTab = (tab: AdminTab) =>
    tab === 'accounts' || tab === 'trash' || tab === 'backups';
  const safeInitialTab: AdminTab =
    isStrictAdminTab(initialTab) && !allowAccountManagement
      ? 'overview'
      : initialTab;
  const [activeTab, setActiveTab] = useState<AdminTab>(safeInitialTab);
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [collectorFilter, setCollectorFilter] = useState<string>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [groupByZone, setGroupByZone] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setActiveTab(
      isStrictAdminTab(initialTab) && !allowAccountManagement
        ? 'overview'
        : initialTab
    );
  }, [initialTab, allowAccountManagement]);

  useEffect(() => {
    if (!allowAccountManagement && isStrictAdminTab(activeTab)) {
      setActiveTab('overview');
    }
  }, [allowAccountManagement, activeTab]);

  // Real-time floating alert + optional chime when NEW collector notifications arrive
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const newlyArrived = notifications.filter(
      (n) => !seenNotifIdsRef.current!.has(n.id)
    );
    newlyArrived.forEach((n) => seenNotifIdsRef.current!.add(n.id));
    if (newlyArrived.length > 0) {
      const latest = newlyArrived[0];
      playNotificationChime(latest.type === 'report' || latest.type === 'collection_edit');
      onNotify(`${latest.title}: ${latest.message}`, 'warning');
      showBrowserNotification(latest.title, latest.message);
    }
  }, [notifications, onNotify]);

  useEffect(() => {
    const clearSeenNotifs = () => {
      seenNotifIdsRef.current = new Set();
    };
    window.addEventListener('munjiz-financial-reset', clearSeenNotifs);
    window.addEventListener('munjiz-snapshot-reset', clearSeenNotifs);
    return () => {
      window.removeEventListener('munjiz-financial-reset', clearSeenNotifs);
      window.removeEventListener('munjiz-snapshot-reset', clearSeenNotifs);
    };
  }, []);

  // Audit comparison modal
  const [auditModalEntry, setAuditModalEntry] = useState<CollectionEntry | null>(
    null
  );

  // External expenses form state (Confidential Admin-Only)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayISO());
  const [expNotes, setExpNotes] = useState('');
  const [expError, setExpError] = useState('');
  const [savingExp, setSavingExp] = useState(false);
  const [printTimestamp, setPrintTimestamp] = useState(() =>
    new Date().toISOString()
  );
  const [showExportImageModal, setShowExportImageModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    modalTarget: DeleteModalTarget;
    record: CollectionEntry | Handover | ExternalExpense;
  } | null>(null);

  const collectors = useMemo(
    () => accounts.filter((a) => a.role === 'collector'),
    [accounts]
  );

  const allZones = useMemo(
    () => (zones && zones.length > 0 ? zones : DEFAULT_ZONES),
    [zones]
  );

  const getEntryZoneLabel = (entry: CollectionEntry): string => {
    if (entry.zoneName) return entry.zoneName;
    if (entry.zoneId) {
      const found = allZones.find((z) => z.id === entry.zoneId);
      if (found) return found.name;
    }
    return 'غير محدد';
  };

  const matchesZoneFilter = (entry: CollectionEntry): boolean => {
    if (zoneFilter === 'all') return true;
    const label = getEntryZoneLabel(entry);
    if (zoneFilter === '__unassigned__') return label === 'غير محدد';
    return entry.zoneId === zoneFilter || label === zoneFilter;
  };

  // Period-filtered datasets
  const periodCollectionsAllCollectors = useMemo(
    () => collections.filter((c) => isDateInPeriod(c.date, period)),
    [collections, period]
  );

  const filteredCollections = useMemo(
    () =>
      periodCollectionsAllCollectors.filter((c) => {
        if (collectorFilter !== 'all' && c.collectorId !== collectorFilter) {
          return false;
        }
        if (!matchesZoneFilter(c)) return false;
        return true;
      }),
    [periodCollectionsAllCollectors, collectorFilter, zoneFilter, allZones]
  );

  const zoneSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        entriesCount: number;
        housesCount: number;
        collected: number;
        shortage: number;
      }
    >();
    allZones.forEach((z) => {
      map.set(z.id, {
        key: z.id,
        name: z.name,
        entriesCount: 0,
        housesCount: 0,
        collected: 0,
        shortage: 0,
      });
    });
    periodCollectionsAllCollectors.forEach((c) => {
      const matchedZone = allZones.find(
        (z) => z.id === c.zoneId || (c.zoneName && z.name === c.zoneName)
      );
      const key = matchedZone ? matchedZone.id : c.zoneName || '__unassigned__';
      const name = matchedZone ? matchedZone.name : c.zoneName || 'غير محدد';
      const prev = map.get(key) || {
        key,
        name,
        entriesCount: 0,
        housesCount: 0,
        collected: 0,
        shortage: 0,
      };
      prev.entriesCount += 1;
      prev.housesCount += c.housesCount || 0;
      prev.collected += c.actualAmount || 0;
      prev.shortage += c.shortageAmount > 0 ? c.shortageAmount : 0;
      map.set(key, prev);
    });
    return Array.from(map.values());
  }, [allZones, periodCollectionsAllCollectors]);

  const groupedCollections = useMemo(() => {
    const map = new Map<string, CollectionEntry[]>();
    filteredCollections.forEach((c) => {
      const label = getEntryZoneLabel(c);
      const existing = map.get(label) || [];
      existing.push(c);
      map.set(label, existing);
    });
    return Array.from(map.entries()).map(([zoneLabel, rows]) => ({
      zoneLabel,
      rows,
      totalHouses: rows.reduce((s, r) => s + (r.housesCount || 0), 0),
      totalCollected: rows.reduce((s, r) => s + (r.actualAmount || 0), 0),
      totalShortage: rows.reduce(
        (s, r) => s + (r.shortageAmount > 0 ? r.shortageAmount : 0),
        0
      ),
    }));
  }, [filteredCollections, allZones]);

  const filteredHandovers = useMemo(
    () => handovers.filter((h) => isDateInPeriod(h.date, period)),
    [handovers, period]
  );

  const filteredReports = useMemo(
    () => reports.filter((r) => isDateInPeriod(r.date, period)),
    [reports, period]
  );

  const filteredExpenses = useMemo(
    () => externalExpenses.filter((e) => isDateInPeriod(e.date, period)),
    [externalExpenses, period]
  );

  // Potential mirrored pair duplicate check
  const duplicatePairIds = useMemo(
    () => detectPotentialDuplicatePairs(periodCollectionsAllCollectors),
    [periodCollectionsAllCollectors]
  );

  // Authoritative KPIs (no double-counting paired rounds!)
  const kpis = useMemo(() => {
    const totalCollected = periodCollectionsAllCollectors.reduce(
      (s, c) => s + (c.actualAmount || 0),
      0
    );
    const totalHouses = periodCollectionsAllCollectors.reduce(
      (s, c) => s + (c.housesCount || 0),
      0
    );
    const totalShortage = periodCollectionsAllCollectors.reduce(
      (s, c) => s + (c.shortageAmount > 0 ? c.shortageAmount : 0),
      0
    );
    const exceptionsCount = periodCollectionsAllCollectors.filter(
      (c) => c.shortageAmount > 0 || c.hasException || c.exceptionReason
    ).length;
    const totalHandedOver = filteredHandovers.reduce(
      (s, h) => s + (h.amount || 0),
      0
    );
    const unreadReports = reports.filter((r) => !r.isRead).length;
    const pendingHandovers = handovers.filter((h) => h.status === 'pending').length;
    const totalExpenses = filteredExpenses.reduce(
      (s, e) => s + (e.amount || 0),
      0
    );

    return {
      totalCollected,
      totalHandedOver,
      remainingWithCollectors: totalCollected - totalHandedOver,
      totalHouses,
      totalShortage,
      exceptionsCount,
      unreadReports,
      pendingHandovers,
      totalExpenses,
      netAfterExpenses: totalHandedOver - totalExpenses,
      netCollectedAfterExpenses: totalCollected - totalExpenses,
    };
  }, [
    periodCollectionsAllCollectors,
    filteredHandovers,
    filteredExpenses,
    reports,
    handovers,
  ]);

  // Separate breakdown for each of the 4 collectors
  const collectorSummaries = useMemo(() => {
    return collectors.map((collector) => {
      const submitted = periodCollectionsAllCollectors.filter(
        (c) => c.collectorId === collector.id
      );
      const solo = submitted.filter((c) => c.collectionMode === 'solo');
      const pairSubmitted = submitted.filter((c) => c.collectionMode === 'pair');
      const pairPartner = periodCollectionsAllCollectors.filter(
        (c) => c.collectionMode === 'pair' && c.partnerId === collector.id
      );
      const totalSubmittedAmount = submitted.reduce(
        (s, c) => s + (c.actualAmount || 0),
        0
      );
      const totalHandedOver = filteredHandovers
        .filter((h) => h.collectorId === collector.id)
        .reduce((s, h) => s + (h.amount || 0), 0);

      return {
        collector,
        soloRounds: solo.length,
        soloAmount: solo.reduce((s, c) => s + (c.actualAmount || 0), 0),
        pairSubmittedRounds: pairSubmitted.length,
        pairSubmittedAmount: pairSubmitted.reduce(
          (s, c) => s + (c.actualAmount || 0),
          0
        ),
        pairPartnerRounds: pairPartner.length,
        totalSubmittedAmount,
        totalHandedOver,
        remaining: totalSubmittedAmount - totalHandedOver,
      };
    });
  }, [collectors, periodCollectionsAllCollectors, filteredHandovers]);

  const handleConfirmHandover = async (handoverId: string) => {
    onSyncPulse('sending');
    try {
      await confirmHandoverStatus({ handoverId, adminName: user.name });
      onSyncPulse('synced');
      onNotify('تم تأكيد استلام المبلغ بنجاح.', 'success');
    } catch {
      onNotify('تعذّر تحديث حالة التسليم، يرجى المحاولة مرة أخرى.', 'error');
    }
  };

  const handleMarkReportRead = async (reportId: string) => {
    try {
      await markReportRead(reportId);
    } catch {
      onNotify('تعذّر تحديث حالة البلاغ.', 'error');
    }
  };

  const resetExpenseForm = () => {
    setEditingExpenseId(null);
    setExpDesc('');
    setExpAmount('');
    setExpDate(todayISO());
    setExpNotes('');
    setExpError('');
  };

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpError('');
    const amt = Math.max(
      0,
      Math.round(Number(normalizeDigits(expAmount).replace(/\D/g, '')) || 0)
    );
    if (!expDesc.trim()) {
      setExpError('يرجى إدخال وصف المصروف أو الحساب الخارجي.');
      return;
    }
    if (amt <= 0) {
      setExpError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }

    setSavingExp(true);
    onSyncPulse('sending');
    try {
      await saveExternalExpense({
        id: editingExpenseId || undefined,
        description: expDesc.trim(),
        amount: amt,
        date: expDate || todayISO(),
        notes: expNotes.trim(),
        adminName: user.name,
      });
      onSyncPulse('synced');
      onNotify(
        editingExpenseId
          ? 'تم تحديث الحساب الخارجي بنجاح.'
          : 'تمت إضافة الحساب الخارجي بنجاح.',
        'success'
      );
      resetExpenseForm();
    } catch {
      onNotify('تعذّر حفظ الحساب الخارجي، يرجى المحاولة مرة أخرى.', 'error');
    } finally {
      setSavingExp(false);
    }
  };

  const handleEditExpense = (exp: ExternalExpense) => {
    setEditingExpenseId(exp.id);
    setExpDesc(exp.description);
    setExpAmount(String(exp.amount));
    setExpDate(exp.date);
    setExpNotes(exp.notes || '');
    setExpError('');
  };

  const openDeleteCollectionModal = (entry: CollectionEntry) => {
    if (!allowAccountManagement) return;
    setPendingDelete({
      record: entry,
      modalTarget: {
        kind: 'amount',
        entity: 'collection',
        id: entry.id,
        title: 'حركة جباية',
        personName: entry.collectorName,
        amount: entry.actualAmount,
        date: entry.date,
        extraInfo: `عدد المنازل: ${entry.housesCount} · ${
          entry.collectionMode === 'pair'
            ? `مع زميله (${entry.partnerName})`
            : 'لوحده'
        }`,
      },
    });
  };

  const openDeleteHandoverModal = (handover: Handover) => {
    if (!allowAccountManagement) return;
    setPendingDelete({
      record: handover,
      modalTarget: {
        kind: 'amount',
        entity: 'handover',
        id: handover.id,
        title: 'تسليم مبلغ للإدارة',
        personName: handover.collectorName,
        amount: handover.amount,
        date: handover.date,
        extraInfo: handover.note || undefined,
      },
    });
  };

  const openDeleteExpenseModal = (exp: ExternalExpense) => {
    if (!allowAccountManagement) return;
    setPendingDelete({
      record: exp,
      modalTarget: {
        kind: 'amount',
        entity: 'expense',
        id: exp.id,
        title: 'حساب خارجي',
        personName: exp.createdBy || exp.description,
        amount: exp.amount,
        date: exp.date,
        extraInfo: exp.description,
      },
    });
  };

  const handleConfirmDeleteAmount = async (reason: string) => {
    if (!pendingDelete || pendingDelete.modalTarget.kind !== 'amount') return;
    const { entity } = pendingDelete.modalTarget;
    onSyncPulse('sending');
    try {
      if (entity === 'collection') {
        await moveCollectionToTrashWithAudit({
          entry: pendingDelete.record as CollectionEntry,
          actor: user,
          reason,
        });
      } else if (entity === 'handover') {
        await moveHandoverToTrashWithAudit({
          handover: pendingDelete.record as Handover,
          actor: user,
          reason,
        });
      } else {
        const exp = pendingDelete.record as ExternalExpense;
        await moveExternalExpenseToTrashWithAudit({
          expense: exp,
          actor: user,
          reason,
        });
        if (editingExpenseId === exp.id) resetExpenseForm();
      }
      onSyncPulse('synced');
      setPendingDelete(null);
      onNotify(
        'تم نقل المبلغ إلى سلة الحذف وإعادة احتساب الإجماليات وتوثيق العملية في سجل المراجعة.',
        'success'
      );
    } catch (err) {
      onSyncPulse('synced');
      throw err;
    }
  };

  const handlePrintPDF = () => {
    setPrintTimestamp(new Date().toISOString());
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleGoHome = () => {
    console.log('[Munjiz Nav] Returning to home');
    setActiveTab('overview');
    setCollectorFilter('all');
    setPeriod('all');
    setDrawerOpen(false);
    setAuditModalEntry(null);
    setPendingDelete(null);
    resetExpenseForm();
    if (typeof window !== 'undefined') {
      window.history.replaceState({ view: 'home' }, '', '/');
    }
    onReturnHome?.();
  };

  const handleMarkNotifRead = async (id: string) => {
    try {
      await markNotificationRead(id);
    } catch {
      onNotify('تعذّر تحديث حالة الإشعار.', 'error');
    }
  };

  const handleMarkAllNotifsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    try {
      await markAllNotificationsRead(unreadIds);
      onNotify('تم تحديد جميع الإشعارات كمقروءة.', 'success');
    } catch {
      onNotify('تعذّر تحديث الإشعارات.', 'error');
    }
  };

  const handleNavigateByNotif = (type: NotificationType) => {
    if (type === 'handover') setActiveTab('handovers');
    else if (type === 'report') setActiveTab('reports');
    else setActiveTab('collections');
  };

  const navItems: {
    id: AdminTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'التحليل المالي الشامل', icon: LayoutDashboard },
    {
      id: 'handovers',
      label: 'تسليمات الجباة',
      icon: Banknote,
      badge: kpis.pendingHandovers > 0 ? kpis.pendingHandovers : undefined,
    },
    {
      id: 'collections',
      label: 'الجباية والتعديلات',
      icon: FileSpreadsheet,
      badge:
        periodCollectionsAllCollectors.filter((c) => c.isEdited).length > 0
          ? periodCollectionsAllCollectors.filter((c) => c.isEdited).length
          : undefined,
    },
    {
      id: 'reports',
      label: 'بلاغات الحالات',
      icon: MessageSquareWarning,
      badge: kpis.unreadReports > 0 ? kpis.unreadReports : undefined,
    },
    {
      id: 'alerts',
      label: 'تنبيهات للجباة',
      icon: BellRing,
    },
    {
      id: 'expenses',
      label: 'الحسابات الخارجية',
      icon: WalletCards,
    },
    ...(allowAccountManagement
      ? [
          {
            id: 'accounts' as AdminTab,
            label: 'إدارة الحسابات',
            icon: UsersRound,
          },
          {
            id: 'trash' as AdminTab,
            label: 'سلة الحذف',
            icon: Trash2,
            badge: trashItems.length > 0 ? trashItems.length : undefined,
          },
          {
            id: 'backups' as AdminTab,
            label: 'النسخ والمناطق والضبط',
            icon: DatabaseBackup,
          },
        ]
      : []),
  ];

  const selectTab = (tab: AdminTab) => {
    if (isStrictAdminTab(tab) && !allowAccountManagement) {
      setActiveTab('overview');
      setDrawerOpen(false);
      return;
    }
    setActiveTab(tab);
    setDrawerOpen(false);
  };

  const periodTabs: { id: PeriodFilter; label: string }[] = [
    { id: 'daily', label: 'يومي' },
    { id: 'weekly', label: 'أسبوعي' },
    { id: 'monthly', label: 'شهري' },
    { id: 'all', label: 'الكل' },
  ];

  return (
    <div dir="rtl" className="min-h-screen app-dvh bg-[#F8FAFC]">
      {/* Dedicated Print / PDF Layout */}
      <PrintReport
        adminName={user.name}
        period={period}
        generatedAt={printTimestamp}
        kpis={kpis}
        collectorSummaries={collectorSummaries}
        collections={periodCollectionsAllCollectors}
        handovers={filteredHandovers}
        reports={filteredReports}
        auditLogs={auditLogs}
        externalExpenses={filteredExpenses}
      />

      {/* Interactive Screen Layout (Hidden during PDF Print) */}
      <div className="no-print flex flex-col lg:flex-row min-h-screen app-dvh">
        {/* Desktop Sidebar (RTL Right Side) */}
        <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 bg-[#0F172A] text-white z-30">
          <div className="p-6 border-b border-white/10">
            <BrandMark size="md" inverted />
            <div className="mt-5 rounded-2xl bg-white/5 px-4 py-3">
              <p className="text-xs font-semibold text-slate-400">لوحة الإدارة</p>
              <p className="text-base font-extrabold text-white mt-0.5 truncate">
                {user.name}
              </p>
            </div>
          </div>

          <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
            <button
              type="button"
              onClick={handleGoHome}
              className="w-full min-h-[48px] flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-bold text-[#34D399] bg-white/5 hover:bg-white/10 transition-colors mb-2"
            >
              <Home className="w-5 h-5 shrink-0" />
              <span>الشاشة الرئيسية</span>
            </button>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
                    active
                      ? 'bg-[#10B981] text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`min-w-[24px] h-6 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-[#F59E0B] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10 space-y-2.5">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-sm font-bold transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-80 max-w-[85vw] bg-[#0F172A] text-white h-full flex flex-col shadow-2xl animate-slide-up">
              <div className="px-5 pb-5 safe-drawer-top border-b border-white/10 flex items-center justify-between">
                <BrandMark size="sm" inverted />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-300 hover:bg-white/10"
                  aria-label="إغلاق القائمة"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="px-5 pt-4">
                <div className="rounded-2xl bg-white/5 px-4 py-3">
                  <p className="text-xs font-semibold text-slate-400">
                    لوحة الإدارة
                  </p>
                  <p className="text-base font-extrabold text-white mt-0.5">
                    {user.name}
                  </p>
                </div>
              </div>
              <nav className="flex-1 p-4 space-y-2 overflow-y-auto overscroll-contain">
                <button
                  type="button"
                  onClick={handleGoHome}
                  className="w-full min-h-[52px] flex items-center gap-3 rounded-xl px-4 py-3 text-base font-bold text-[#34D399] bg-white/5 hover:bg-white/10 transition-colors mb-2"
                >
                  <Home className="w-5 h-5 shrink-0" />
                  <span>الشاشة الرئيسية</span>
                </button>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full min-h-[52px] flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-base font-bold transition-colors ${
                        active
                          ? 'bg-[#10B981] text-white'
                          : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-5 h-5 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className="min-w-[26px] h-6 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center bg-[#F59E0B] text-white tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-white/10 space-y-2.5 pb-safe">
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-bold"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </div>
            <div
              className="flex-1 bg-[#0F172A]/60 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
            />
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 lg:pr-72 flex flex-col min-h-screen app-dvh">
          {/* Top Header */}
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 safe-header sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden w-11 h-11 rounded-xl flex items-center justify-center text-[#0F172A] hover:bg-slate-100 shrink-0"
                aria-label="فتح القائمة الجانبية"
              >
                <Menu className="w-6 h-6" />
              </button>
              <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate">
                {activeTab === 'overview' && 'التحليل المالي الشامل'}
                {activeTab === 'handovers' && 'تسليمات الجباة'}
                {activeTab === 'collections' && 'سجل الجباية والتعديلات'}
                {activeTab === 'reports' && 'بلاغات الحالات'}
                {activeTab === 'alerts' && 'إرسال تنبيه للجباة'}
                {activeTab === 'expenses' && 'الحسابات الخارجية والملاحظات'}
                {activeTab === 'accounts' &&
                  allowAccountManagement &&
                  'إدارة الحسابات والصلاحيات'}
                {activeTab === 'trash' &&
                  allowAccountManagement &&
                  'سلة الحذف'}
                {activeTab === 'backups' &&
                  allowAccountManagement &&
                  'النسخ الاحتياطي والمناطق والضبط'}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden xl:block ml-1">
                <SyncStatusBar
                  syncState={syncState}
                  pendingCount={pendingCount}
                  dataMode={dataMode}
                  onRetryQueue={onRetryQueue}
                />
              </div>

              <button
                type="button"
                onClick={handleGoHome}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="العودة إلى الشاشة الرئيسية"
              >
                <Home className="w-4 h-4 text-[#10B981] shrink-0" />
                <span className="hidden md:inline">الشاشة الرئيسية</span>
              </button>

              <NotificationsBell
                notifications={notifications}
                onMarkRead={handleMarkNotifRead}
                onMarkAllRead={handleMarkAllNotifsRead}
                onNavigateByType={handleNavigateByNotif}
                onNotify={onNotify}
              />

              <button
                type="button"
                onClick={() => setShowExportImageModal(true)}
                className="min-h-[42px] px-2.5 sm:px-3.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="حفظ صورة كاملة للتقرير (يومي / أسبوعي / شهري)"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">حفظ صورة للتقرير</span>
                <span className="md:hidden">صورة</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPDF}
                className="min-h-[42px] px-2.5 sm:px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">طباعة / حفظ التقرير PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
            </div>
          </header>

          <main className="flex-1 w-full max-w-7xl mx-auto px-safe sm:px-6 lg:px-8 py-6 pb-safe space-y-6">
            {/* Mobile Sync Status + Period Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start"
                role="tablist"
                aria-label="فلتر الفترة الزمنية"
              >
                {periodTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={period === t.id}
                    onClick={() => setPeriod(t.id)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                      period === t.id
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="sm:hidden">
                <SyncStatusBar
                  syncState={syncState}
                  pendingCount={pendingCount}
                  dataMode={dataMode}
                  onRetryQueue={onRetryQueue}
                />
              </div>
            </div>

            {/* Duplicate Pair Warning Banner */}
            {duplicatePairIds.size > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-[#92400E]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#F59E0B]" />
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  تنبيه مراجعة: تم رصد إدخالَين ثنائيين متقابلين بين زميلين في نفس
                  اليوم. يرجى مراجعة تبويب "الجباية والتعديلات" للتأكد من عدم
                  تكرار نفس الجولة.
                </p>
              </div>
            )}

            {/* KPI Cards Grid (always visible on overview, compact context elsewhere) */}
            {activeTab === 'overview' && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي المحصّل المعتمد
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-[#10B981] tabular-nums mt-1.5">
                      {formatIQD(kpis.totalCollected)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      بعد آخر تعديل · بدون تكرار الجولات المشتركة
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي المسلّم للإدارة
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums mt-1.5">
                      {formatIQD(kpis.totalHandedOver)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      {filteredHandovers.length} عملية تسليم مسجلة
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      المتبقي بذمة الجباة
                    </p>
                    <p
                      className={`text-2xl sm:text-3xl font-extrabold tabular-nums mt-1.5 ${
                        kpis.remainingWithCollectors > 0
                          ? 'text-[#D97706]'
                          : 'text-[#059669]'
                      }`}
                    >
                      {formatIQD(kpis.remainingWithCollectors)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      الفرق بين المحصّل والمسلّم للإدارة
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي المنازل
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums mt-1.5">
                      {formatNumber(kpis.totalHouses)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      {periodCollectionsAllCollectors.length} جولة مسجّلة
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي الفروقات / الاستثناءات
                    </p>
                    <p
                      className={`text-2xl sm:text-3xl font-extrabold tabular-nums mt-1.5 ${
                        kpis.totalShortage > 0
                          ? 'text-[#EF4444]'
                          : 'text-[#0F172A]'
                      }`}
                    >
                      {formatIQD(kpis.totalShortage)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      {kpis.exceptionsCount} حالات موثقة
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      بلاغات الحالات الجديدة
                    </p>
                    <p
                      className={`text-2xl sm:text-3xl font-extrabold tabular-nums mt-1.5 ${
                        kpis.unreadReports > 0
                          ? 'text-[#F59E0B]'
                          : 'text-[#0F172A]'
                      }`}
                    >
                      {formatNumber(kpis.unreadReports)}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1">
                      من أصل {reports.length} بلاغ مرفوع
                    </p>
                  </div>
                </div>

                {/* Zone Summary Breakdown (المثنى الأولى / المثنى الثانية + custom) */}
                <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-5 h-5 text-[#10B981]" />
                      <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                        توزيع الجباية حسب المناطق
                      </h2>
                    </div>
                    {zoneFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setZoneFilter('all')}
                        className="text-xs font-extrabold text-[#059669] hover:underline"
                      >
                        عرض جميع المناطق
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {zoneSummaries.map((zs) => {
                      const active = zoneFilter === zs.key;
                      return (
                        <button
                          key={zs.key}
                          type="button"
                          onClick={() => {
                            setZoneFilter(active ? 'all' : zs.key);
                            selectTab('collections');
                          }}
                          className={`text-right rounded-2xl border p-4 transition-colors ${
                            active
                              ? 'bg-[#0F172A] text-white border-[#0F172A]'
                              : 'bg-slate-50/70 hover:bg-slate-100 text-[#0F172A] border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-extrabold truncate">
                              {zs.name}
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums ${
                                active ? 'text-[#34D399]' : 'text-slate-500'
                              }`}
                            >
                              {zs.entriesCount} إدخال · {zs.housesCount} منزل
                            </span>
                          </div>
                          <p
                            className={`text-lg font-extrabold tabular-nums mt-1.5 ${
                              active ? 'text-[#34D399]' : 'text-[#059669]'
                            }`}
                          >
                            {formatIQD(zs.collected)}
                          </p>
                          {zs.shortage > 0 && (
                            <p
                              className={`text-[11px] font-bold tabular-nums mt-0.5 ${
                                active ? 'text-amber-300' : 'text-[#DC2626]'
                              }`}
                            >
                              نقص: {formatIQD(zs.shortage)}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Collectors Breakdown Table */}
                <section className="bg-white rounded-3xl shadow-sm border border-slate-200/70 overflow-hidden">
                  <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                        أداء الجباة ({collectors.length})
                      </h2>
                      <p className="text-xs font-semibold text-slate-500 mt-0.5">
                        تفصيل مستقل لكل جابي مع فصل الجولات الفردية عن الثنائية
                      </p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-600 text-xs">
                        <tr>
                          <th className="text-right font-bold px-5 py-3 whitespace-nowrap">
                            اسم الشخص
                          </th>
                          <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                            لوحده
                          </th>
                          <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                            مع زميله (مُرسَلة)
                          </th>
                          <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                            مشارك كزميل
                          </th>
                          <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                            إجمالي محصّله
                          </th>
                          <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                            المسلّم للإدارة
                          </th>
                          <th className="text-right font-bold px-5 py-3 whitespace-nowrap">
                            المتبقي بذمته
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {collectorSummaries.map((s) => (
                          <tr
                            key={s.collector.id}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="px-5 py-3.5 font-extrabold text-[#0F172A] whitespace-nowrap">
                              {s.collector.name}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 font-semibold">
                              {s.soloRounds} جولة · {formatIQD(s.soloAmount)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 font-semibold">
                              {s.pairSubmittedRounds} جولة ·{' '}
                              {formatIQD(s.pairSubmittedAmount)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-slate-500 font-semibold">
                              {s.pairPartnerRounds > 0
                                ? `${s.pairPartnerRounds} جولة (غير مكررة)`
                                : '—'}
                            </td>
                            <td className="px-4 py-3.5 font-extrabold text-[#10B981] whitespace-nowrap">
                              {formatIQD(s.totalSubmittedAmount)}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-[#0F172A] whitespace-nowrap">
                              {formatIQD(s.totalHandedOver)}
                            </td>
                            <td
                              className={`px-5 py-3.5 font-extrabold whitespace-nowrap ${
                                s.remaining > 0
                                  ? 'text-[#D97706]'
                                  : 'text-[#059669]'
                              }`}
                            >
                              {formatIQD(s.remaining)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Quick Snapshot of Latest Handovers & Reports */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                      <h2 className="text-base font-extrabold text-[#0F172A]">
                        أحدث تسليمات الجباة
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab('handovers')}
                        className="text-xs font-bold text-[#059669] hover:underline"
                      >
                        عرض الكل
                      </button>
                    </div>
                    {filteredHandovers.length === 0 ? (
                      <p className="text-sm font-semibold text-slate-500 py-6 text-center">
                        لا توجد تسليمات ضمن هذه الفترة.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredHandovers.slice(0, 4).map((h) => (
                          <div key={h.id} className="py-3 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-extrabold text-[#0F172A]">
                                {h.collectorName}{' '}
                                <span className="text-slate-300 mx-1">·</span>
                                <span className="text-[#10B981] tabular-nums">
                                  {formatIQD(h.amount)}
                                </span>
                              </p>
                              <p className="text-xs font-semibold text-slate-600 mt-0.5 truncate">
                                {h.note}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-400 tabular-nums mt-0.5">
                                {formatDateTimeArabic(h.submittedAt)}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-extrabold shrink-0 ${
                                h.status === 'confirmed'
                                  ? 'text-[#059669]'
                                  : 'text-[#D97706]'
                              }`}
                            >
                              {h.status === 'confirmed' ? 'مؤكد' : 'قيد المراجعة'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                      <h2 className="text-base font-extrabold text-[#0F172A]">
                        أحدث بلاغات الحالات
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab('reports')}
                        className="text-xs font-bold text-[#059669] hover:underline"
                      >
                        عرض الكل
                      </button>
                    </div>
                    {filteredReports.length === 0 ? (
                      <p className="text-sm font-semibold text-slate-500 py-6 text-center">
                        لا توجد بلاغات ضمن هذه الفترة.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredReports.slice(0, 4).map((r) => (
                          <div key={r.id} className="py-3 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-extrabold text-[#0F172A]">
                                {r.collectorName}
                              </span>
                              <span className="font-semibold text-slate-400 tabular-nums">
                                {formatDateTimeArabic(r.createdAt)}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                              {r.message}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                {/* Latest Collection Entry ("آخر إدخال") */}
                <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
                  <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
                    <h2 className="text-base font-extrabold text-[#0F172A]">
                      آخر إدخال جباية
                    </h2>
                    <button
                      type="button"
                      onClick={() => selectTab('collections')}
                      className="text-xs font-bold text-[#059669] hover:underline"
                    >
                      عرض السجل الكامل ({filteredCollections.length})
                    </button>
                  </div>
                  {filteredCollections.length === 0 ? (
                    <p className="text-sm font-semibold text-slate-500 py-4 text-center">
                      لا توجد إدخالات جباية ضمن هذه الفترة.
                    </p>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-extrabold text-[#0F172A]">
                          {filteredCollections[0].collectorName}
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span className="text-[#10B981] tabular-nums">
                            {formatIQD(filteredCollections[0].actualAmount)}
                          </span>
                        </p>
                        <p className="text-xs font-semibold text-slate-600 tabular-nums">
                          {filteredCollections[0].housesCount} منزل ·{' '}
                          {filteredCollections[0].collectionMode === 'pair'
                            ? `مع ${filteredCollections[0].partnerName}`
                            : 'لوحده'}
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span className="text-[#059669] font-bold">
                            {getEntryZoneLabel(filteredCollections[0])}
                          </span>
                          {filteredCollections[0].shortageAmount > 0 && (
                            <span className="text-[#DC2626] font-extrabold mr-2">
                              (نقص {formatIQD(filteredCollections[0].shortageAmount)})
                            </span>
                          )}
                        </p>
                      </div>
                      <p className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                        {formatDateArabic(filteredCollections[0].date)} ·{' '}
                        {formatDateTimeArabic(filteredCollections[0].createdAt)}
                      </p>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ---------- TAB: HANDOVERS ("تسليمات الجباة") ---------- */}
            {activeTab === 'handovers' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي المبالغ المسلّمة
                    </p>
                    <p className="text-2xl font-extrabold text-[#10B981] tabular-nums mt-1">
                      {formatIQD(kpis.totalHandedOver)}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      المتبقي بذمة الجباة
                    </p>
                    <p className="text-2xl font-extrabold text-[#D97706] tabular-nums mt-1">
                      {formatIQD(kpis.remainingWithCollectors)}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      بانتظار تأكيد الإدارة
                    </p>
                    <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
                      {formatNumber(
                        filteredHandovers.filter((h) => h.status === 'pending')
                          .length
                      )}
                    </p>
                  </div>
                </div>

                {/* Per-collector handover totals */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {collectorSummaries.map((s) => (
                    <div
                      key={s.collector.id}
                      className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70"
                    >
                      <p className="text-sm font-extrabold text-[#0F172A] truncate">
                        {s.collector.name}
                      </p>
                      <p className="text-xs font-semibold text-slate-500 mt-1">
                        سلّم للإدارة:{' '}
                        <span className="font-extrabold text-[#10B981] tabular-nums">
                          {formatIQD(s.totalHandedOver)}
                        </span>
                      </p>
                      <p className="text-xs font-semibold text-slate-500 mt-0.5">
                        بذمته:{' '}
                        <span className="font-bold text-[#0F172A] tabular-nums">
                          {formatIQD(s.remaining)}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>

                <section className="bg-white rounded-3xl shadow-sm border border-slate-200/70 overflow-hidden">
                  <div className="px-5 sm:px-6 py-4 border-b border-slate-100">
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                      سجل تسليمات المبالغ التفصيلي ({filteredHandovers.length})
                    </h2>
                  </div>
                  {filteredHandovers.length === 0 ? (
                    <p className="text-center py-12 text-sm font-semibold text-slate-500">
                      لا توجد تسليمات ضمن هذه الفترة الزمنية.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredHandovers.map((h) => (
                        <div
                          key={h.id}
                          className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-base font-extrabold text-[#0F172A]">
                                {h.collectorName}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-lg font-extrabold text-[#10B981] tabular-nums">
                                {formatIQD(h.amount)}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span
                                className={`text-xs font-extrabold ${
                                  h.status === 'confirmed'
                                    ? 'text-[#059669]'
                                    : 'text-[#D97706]'
                                }`}
                              >
                                {h.status === 'confirmed'
                                  ? `مؤكد من ${h.confirmedBy || 'الإدارة'}`
                                  : 'بانتظار تأكيد الإدارة'}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                              {h.note}
                            </p>
                            <p className="text-xs font-semibold text-slate-500 tabular-nums">
                              {formatDateTimeArabic(h.submittedAt)}
                            </p>
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            {h.status === 'pending' ? (
                              <button
                                type="button"
                                onClick={() => handleConfirmHandover(h.id)}
                                className="min-h-[44px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>تأكيد الاستلام</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669]">
                                <CheckCircle2 className="w-4 h-4" />
                                <span>تم التأكيد</span>
                              </span>
                            )}
                            {allowAccountManagement && !h._pending && (
                              <button
                                type="button"
                                onClick={() => openDeleteHandoverModal(h)}
                                className="min-h-[44px] px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف مبلغ</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ---------- TAB: COLLECTIONS & AUDIT ---------- */}
            {activeTab === 'collections' && (
              <section className="bg-white rounded-3xl shadow-sm border border-slate-200/70 overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                      سجل الجباية والمراجعات ({filteredCollections.length})
                    </h2>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      تظهر المنطقة ونوع الجباية (لوحده / مع زميله) وحالة التعديل
                      مع مقارنة القديم بالجديد
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={zoneFilter}
                      onChange={(e) => setZoneFilter(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                      aria-label="تصفية حسب المنطقة"
                    >
                      <option value="all">كل المناطق</option>
                      {allZones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                      <option value="__unassigned__">غير محدد</option>
                    </select>
                    <select
                      value={collectorFilter}
                      onChange={(e) => setCollectorFilter(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                      aria-label="تصفية حسب الشخص"
                    >
                      <option value="all">الكل ({collectors.length})</option>
                      {collectors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setGroupByZone((v) => !v)}
                      className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        groupByZone
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-[#0F172A] border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                      <span>تجميع حسب المنطقة</span>
                    </button>
                  </div>
                </div>

                {filteredCollections.length === 0 ? (
                  <p className="text-center py-12 text-sm font-semibold text-slate-500">
                    لا توجد إدخالات جباية مطابقة للفلتر المحدد.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {(groupByZone
                      ? groupedCollections
                      : [
                          {
                            zoneLabel: '',
                            rows: filteredCollections,
                            totalHouses: 0,
                            totalCollected: 0,
                            totalShortage: 0,
                          },
                        ]
                    ).map((grp, grpIdx) => (
                      <div key={grp.zoneLabel || `all_${grpIdx}`}>
                        {groupByZone && (
                          <div className="px-5 py-2.5 bg-emerald-50/80 border-y border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-extrabold text-[#065F46] flex items-center gap-1.5">
                              <MapPin className="w-4 h-4" />
                              {grp.zoneLabel} ({grp.rows.length})
                            </span>
                            <span className="text-xs font-bold text-[#065F46] tabular-nums">
                              {grp.totalHouses} منزل · {formatIQD(grp.totalCollected)}
                              {grp.totalShortage > 0
                                ? ` · نقص ${formatIQD(grp.totalShortage)}`
                                : ''}
                            </span>
                          </div>
                        )}
                        <div className="table-scroll">
                          <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-slate-600 text-xs">
                              <tr>
                                <th className="text-right font-bold px-5 py-3 whitespace-nowrap">
                                  التاريخ
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  اسم الشخص
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  المنطقة
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  نوع الجباية
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  المنازل
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  المتوقع
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  المستلم
                                </th>
                                <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                                  النقص / الاستثناء
                                </th>
                                <th className="text-right font-bold px-5 py-3 whitespace-nowrap">
                                  الحالة والمراجعة
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 tabular-nums">
                              {grp.rows.map((c) => {
                                const isDup = duplicatePairIds.has(c.id);
                                const logsForRow = auditLogs.filter(
                                  (l) => l.collectionId === c.id
                                );
                                return (
                                  <tr
                                    key={c.id}
                                    className={`hover:bg-slate-50/70 ${
                                      isDup ? 'bg-amber-50/40' : ''
                                    }`}
                                  >
                                    <td className="px-5 py-3.5 whitespace-nowrap text-xs font-semibold text-slate-600">
                                      {formatDateArabic(c.date)}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap font-extrabold text-[#0F172A]">
                                      {c.collectorName}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-extrabold text-[#059669]">
                                      {getEntryZoneLabel(c)}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-bold text-[#0F172A]">
                                      {c.collectionMode === 'pair'
                                        ? `مع زميله: ${c.partnerName}`
                                        : 'لوحده'}
                                      {isDup && (
                                        <span className="block text-[11px] font-extrabold text-[#B45309]">
                                          تحقق من احتمال التكرار
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap font-bold">
                                      {c.housesCount}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 font-semibold">
                                      {formatIQD(c.expectedAmount)}
                                    </td>
                                    <td className="px-4 py-3.5 whitespace-nowrap font-extrabold text-[#10B981]">
                                      {formatIQD(c.actualAmount)}
                                    </td>
                                    <td className="px-4 py-3.5 text-xs max-w-[240px]">
                                      {c.shortageAmount > 0 ? (
                                        <span className="font-extrabold text-[#DC2626] block">
                                          نقص: {formatIQD(c.shortageAmount)}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 font-semibold">
                                          مطابق
                                        </span>
                                      )}
                                      {c.exceptionReason && (
                                        <span className="text-slate-600 font-semibold block mt-0.5 leading-snug">
                                          {c.exceptionReason}
                                        </span>
                                      )}
                                      {(c.citizenPhone || c.citizenAddress) && (
                                        <span className="text-slate-500 block mt-0.5">
                                          {[c.citizenPhone, c.citizenAddress]
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-5 py-3.5 whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        {c.isEdited ? (
                                          <button
                                            type="button"
                                            onClick={() => setAuditModalEntry(c)}
                                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-amber-50 border border-amber-300 text-[#92400E] hover:bg-amber-100 text-xs font-extrabold transition-colors"
                                          >
                                            <History className="w-3.5 h-3.5 text-[#F59E0B]" />
                                            <span>تم التعديل ({c.editCount})</span>
                                          </button>
                                        ) : (
                                          <span className="text-xs font-bold text-slate-500">
                                            أصلية
                                            {logsForRow.length > 0 && ' · مراجعة'}
                                          </span>
                                        )}
                                        {allowAccountManagement && !c._pending && (
                                          <button
                                            type="button"
                                            onClick={() => openDeleteCollectionModal(c)}
                                            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold transition-colors whitespace-nowrap"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>حذف مبلغ</span>
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ---------- TAB: FIELD REPORTS ---------- */}
            {activeTab === 'reports' && (
              <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
                <div className="pb-4 border-b border-slate-100 mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                      بلاغات الحالات الميدانية ({filteredReports.length})
                    </h2>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      البلاغات المرفوعة مباشرة من الجباة أثناء العمل الميداني
                    </p>
                  </div>
                </div>

                {filteredReports.length === 0 ? (
                  <p className="text-center py-12 text-sm font-semibold text-slate-500">
                    لا توجد بلاغات حالات ضمن هذه الفترة.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredReports.map((r) => (
                      <div
                        key={r.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="font-extrabold text-[#0F172A] text-sm">
                              {r.collectorName}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-slate-500 tabular-nums">
                              {formatDateTimeArabic(r.createdAt)}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span
                              className={`font-extrabold ${
                                r.isRead ? 'text-[#059669]' : 'text-[#D97706]'
                              }`}
                            >
                              {r.isRead ? 'تم الاطلاع' : 'بلاغ جديد'}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-800 leading-relaxed">
                            {r.message}
                          </p>
                        </div>

                        {!r.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkReportRead(r.id)}
                            className="shrink-0 min-h-[40px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>تم الاطلاع</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ---------- TAB: CONFIDENTIAL EXTERNAL EXPENSES (ADMIN ONLY) ---------- */}
            {activeTab === 'expenses' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي المسلّم للإدارة
                    </p>
                    <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
                      {formatIQD(kpis.totalHandedOver)}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                    <p className="text-xs font-bold text-slate-500">
                      إجمالي الحسابات الخارجية
                    </p>
                    <p className="text-2xl font-extrabold text-[#EF4444] tabular-nums mt-1">
                      {formatIQD(kpis.totalExpenses)}
                    </p>
                  </div>
                  <div className="bg-[#0F172A] text-white rounded-2xl p-5 shadow-sm">
                    <p className="text-xs font-bold text-slate-300">
                      الصافي بعد خصم الخارجية
                    </p>
                    <p className="text-2xl font-extrabold text-[#34D399] tabular-nums mt-1">
                      {formatIQD(kpis.netAfterExpenses)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <form
                    onSubmit={handleExpenseSubmit}
                    className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-4"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-[#0F172A]" />
                        <h2 className="text-base font-extrabold text-[#0F172A]">
                          {editingExpenseId
                            ? 'تعديل حساب خارجي'
                            : 'إضافة مصروف / حساب خارجي'}
                        </h2>
                      </div>
                      <span className="text-[11px] font-bold text-slate-500">
                        للإدارة فقط
                      </span>
                    </div>

                    {expError && (
                      <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
                        {expError}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="exp-desc"
                        className="block text-xs font-bold text-[#0F172A] mb-1.5"
                      >
                        الوصف
                      </label>
                      <input
                        id="exp-desc"
                        type="text"
                        value={expDesc}
                        onChange={(e) => setExpDesc(e.target.value)}
                        placeholder="مثال: وقود وصيانة دراجات أو طباعة وصولات"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-semibold focus:border-[#0F172A] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="exp-amount"
                          className="block text-xs font-bold text-[#0F172A] mb-1.5"
                        >
                          المبلغ (د.ع)
                        </label>
                        <input
                          id="exp-amount"
                          type="text"
                          inputMode="numeric"
                          value={expAmount}
                          onChange={(e) => setExpAmount(e.target.value)}
                          placeholder="25000"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-base font-extrabold tabular-nums focus:border-[#0F172A] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="exp-date"
                          className="block text-xs font-bold text-[#0F172A] mb-1.5"
                        >
                          التاريخ
                        </label>
                        <input
                          id="exp-date"
                          type="date"
                          value={expDate}
                          onChange={(e) => setExpDate(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold focus:border-[#0F172A] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="exp-notes"
                        className="block text-xs font-bold text-[#0F172A] mb-1.5"
                      >
                        ملاحظات إدارية (اختياري)
                      </label>
                      <textarea
                        id="exp-notes"
                        rows={3}
                        value={expNotes}
                        onChange={(e) => setExpNotes(e.target.value)}
                        placeholder="تفاصيل إضافية أو رقم وصل الشراء..."
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-[#0F172A] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingExp}
                        className="flex-1 min-h-[50px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
                      >
                        {savingExp ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>
                          {editingExpenseId ? 'حفظ التعديل' : 'إضافة الحساب'}
                        </span>
                      </button>
                      {editingExpenseId && (
                        <button
                          type="button"
                          onClick={resetExpenseForm}
                          className="min-h-[50px] px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-bold"
                        >
                          إلغاء
                        </button>
                      )}
                    </div>
                  </form>

                  <div className="lg:col-span-7 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
                    <h2 className="text-base font-extrabold text-[#0F172A] pb-3 border-b border-slate-100 mb-4">
                      قائمة الحسابات الخارجية ({filteredExpenses.length})
                    </h2>
                    {filteredExpenses.length === 0 ? (
                      <p className="text-center py-10 text-sm font-semibold text-slate-500">
                        لا توجد حسابات خارجية مسجّلة ضمن هذه الفترة.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredExpenses.map((exp) => (
                          <div
                            key={exp.id}
                            className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="text-sm font-extrabold text-[#0F172A]">
                                  {exp.description}
                                </span>
                                <span className="text-slate-300">·</span>
                                <span className="text-base font-extrabold text-[#EF4444] tabular-nums">
                                  {formatIQD(exp.amount)}
                                </span>
                              </div>
                              {exp.notes && (
                                <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                                  {exp.notes}
                                </p>
                              )}
                              <p className="text-[11px] font-semibold text-slate-400 tabular-nums">
                                {formatDateArabic(exp.date)} · أضافه: {exp.createdBy}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditExpense(exp)}
                                className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold flex items-center gap-1"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>تعديل</span>
                              </button>

                              {allowAccountManagement && (
                                <button
                                  type="button"
                                  onClick={() => openDeleteExpenseModal(exp)}
                                  className="min-h-[38px] px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف مبلغ</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ---------- TAB: SEND ALERTS TO COLLECTORS ---------- */}
            {activeTab === 'alerts' && (
              <AdminAlertsManager
                admin={user}
                collectors={collectors}
                alerts={alerts}
                onSyncPulse={onSyncPulse}
                onNotify={onNotify}
              />
            )}

            {/* ---------- TAB: ACCOUNTS MANAGEMENT (07711370408 ADMIN ONLY) ---------- */}
            {activeTab === 'accounts' && allowAccountManagement && (
              <AccountsManager
                currentUser={user}
                accounts={accounts}
                collections={collections}
                handovers={handovers}
                onSyncPulse={onSyncPulse}
                onNotify={onNotify}
              />
            )}

            {/* ---------- TAB: TRASH BIN ("سلة الحذف" — 07711370408 ADMIN ONLY) ---------- */}
            {activeTab === 'trash' && allowAccountManagement && (
              <TrashBinManager
                currentUser={user}
                trashItems={trashItems}
                onSyncPulse={onSyncPulse}
                onNotify={onNotify}
              />
            )}

            {/* ---------- TAB: BACKUP, RESTORE, ZONES & FACTORY RESET (07711370408 ADMIN ONLY) ---------- */}
            {activeTab === 'backups' && allowAccountManagement && (
              <BackupResetManager
                currentUser={user}
                zones={allZones}
                backups={backups}
                onSyncPulse={onSyncPulse}
                onNotify={onNotify}
              />
            )}
          </main>
        </div>
      </div>

      {/* Audit Comparison Modal */}
      {auditModalEntry && (
        <AuditModal
          entry={auditModalEntry}
          logs={auditLogs.filter((l) => l.collectionId === auditModalEntry.id)}
          onClose={() => setAuditModalEntry(null)}
        />
      )}

      {/* Full Report Image Export Modal (Daily / Weekly / Monthly) */}
      {showExportImageModal && (
        <ReportImageExportModal
          adminName={user.name}
          initialPeriod={
            (period === 'daily' || period === 'weekly' || period === 'monthly'
              ? period
              : 'daily') as ExportPeriod
          }
          collectors={collectors}
          collections={collections}
          handovers={handovers}
          externalExpenses={externalExpenses}
          onClose={() => setShowExportImageModal(false)}
          onNotify={onNotify}
        />
      )}

      {/* Admin-Only Delete Amount Confirmation Modal */}
      {pendingDelete && (
        <DeleteConfirmModal
          target={pendingDelete.modalTarget}
          onClose={() => setPendingDelete(null)}
          onConfirm={handleConfirmDeleteAmount}
        />
      )}
    </div>
  );
};
