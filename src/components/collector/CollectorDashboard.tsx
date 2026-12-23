import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  X,
  PlusCircle,
  Banknote,
  History,
  MessageSquareWarning,
  LogOut,
  User,
  Users,
  AlertTriangle,
  CheckCircle2,
  Send,
  Pencil,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  Home,
  Bell,
  MapPin,
} from 'lucide-react';
import type {
  Account,
  AdminAlert,
  AuditLog,
  CollectionEntry,
  CollectionMode,
  FieldReport,
  Handover,
  SyncState,
  Zone,
} from '../../types';
import { DEFAULT_ZONES, HOUSE_FEE_IQD } from '../../types';
import {
  acknowledgeAlert,
  addCollectionEntry,
  addFieldReport,
  addHandoverEntry,
  updateCollectionWithAudit,
} from '../../services/dataService';
import {
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
  formatNumber,
  normalizeDigits,
  todayISO,
} from '../../utils/format';
import { BrandMark } from '../BrandMark';
import { SyncStatusBar } from '../SyncStatusBar';
import { PWAInstallButton } from '../PWAInstallButton';
import { EditCollectionModal } from './EditCollectionModal';

type CollectorTab = 'entry' | 'handover' | 'history' | 'alerts' | 'report';

interface CollectorDashboardProps {
  user: Account;
  accounts: Account[];
  collections: CollectionEntry[];
  auditLogs: AuditLog[];
  handovers: Handover[];
  reports: FieldReport[];
  alerts: AdminAlert[];
  zones?: Zone[];
  syncState: SyncState;
  pendingCount: number;
  dataMode: 'firebase' | 'demo';
  onRetryQueue: () => void;
  onSyncPulse: (state: 'sending' | 'synced') => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
  onLogout: () => void;
}

export const CollectorDashboard: React.FC<CollectorDashboardProps> = ({
  user,
  accounts,
  collections,
  auditLogs,
  handovers,
  reports,
  alerts,
  zones = DEFAULT_ZONES,
  syncState,
  pendingCount,
  dataMode,
  onRetryQueue,
  onSyncPulse,
  onNotify,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<CollectorTab>('entry');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeZones = useMemo(() => {
    const filtered = (zones || []).filter((z) => z.active !== false);
    return filtered.length > 0 ? filtered : DEFAULT_ZONES;
  }, [zones]);

  // Daily Collection Entry Form State
  const [housesInput, setHousesInput] = useState('');
  const [actualInput, setActualInput] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    () => (zones?.find((z) => z.active !== false) || DEFAULT_ZONES[0]).id
  );
  const [collectionMode, setCollectionMode] = useState<CollectionMode | ''>('');
  const [partnerId, setPartnerId] = useState('');
  const [showException, setShowException] = useState(false);
  const [exceptionReason, setExceptionReason] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [citizenAddress, setCitizenAddress] = useState('');
  const [entryError, setEntryError] = useState('');
  const [submittingEntry, setSubmittingEntry] = useState(false);
  const exceptionRef = useRef<HTMLTextAreaElement>(null);

  // Quick Report (reachable from both Entry page and Report tab)
  const [reportText, setReportText] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Handover ("تسليم مبلغ") Form State
  const [handoverAmountInput, setHandoverAmountInput] = useState('');
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverError, setHandoverError] = useState('');
  const [submittingHandover, setSubmittingHandover] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date().toISOString());

  // Editing & Audit Drawer
  const [editingEntry, setEditingEntry] = useState<CollectionEntry | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date().toISOString()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Other 3 collectors strictly excluding current user
  const otherCollectors = useMemo(
    () => accounts.filter((a) => a.role === 'collector' && a.id !== user.id),
    [accounts, user.id]
  );

  // Collector strictly sees ONLY their own data
  const myCollections = useMemo(
    () => collections.filter((c) => c.collectorId === user.id),
    [collections, user.id]
  );

  const myHandovers = useMemo(
    () => handovers.filter((h) => h.collectorId === user.id),
    [handovers, user.id]
  );

  const myReports = useMemo(
    () => reports.filter((r) => r.collectorId === user.id),
    [reports, user.id]
  );

  const myStats = useMemo(() => {
    const totalCollected = myCollections.reduce((s, c) => s + (c.actualAmount || 0), 0);
    const totalHouses = myCollections.reduce((s, c) => s + (c.housesCount || 0), 0);
    const totalHandedOver = myHandovers.reduce((s, h) => s + (h.amount || 0), 0);
    const todayEntries = myCollections.filter((c) => c.date === todayISO());
    const todayCollected = todayEntries.reduce((s, c) => s + (c.actualAmount || 0), 0);
    return {
      totalCollected,
      totalHouses,
      totalHandedOver,
      remainingBalance: totalCollected - totalHandedOver,
      todayCollected,
      pendingHandoversCount: myHandovers.filter((h) => h.status === 'pending').length,
    };
  }, [myCollections, myHandovers]);

  // Derived numeric math for Daily Entry Form
  const housesCount = Math.max(
    0,
    Math.floor(Number(normalizeDigits(housesInput).replace(/\D/g, '')) || 0)
  );
  const expectedAmount = housesCount * HOUSE_FEE_IQD;
  const hasActualInput = normalizeDigits(actualInput).replace(/\D/g, '').length > 0;
  const actualAmount = hasActualInput
    ? Math.max(0, Math.round(Number(normalizeDigits(actualInput).replace(/\D/g, '')) || 0))
    : 0;
  const shortageAmount =
    housesCount > 0 && hasActualInput ? expectedAmount - actualAmount : 0;

  const handleCollectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError('');

    if (housesCount <= 0) {
      setEntryError('يرجى إدخال عدد المنازل التي دفعت اليوم.');
      return;
    }
    if (!hasActualInput) {
      setEntryError('يرجى إدخال المبلغ الفعلي المستلم.');
      return;
    }
    if (!collectionMode) {
      setEntryError('يرجى تحديد هل هذا المبلغ لوحدك أم مع زميلك.');
      return;
    }

    let partner: Account | null = null;
    if (collectionMode === 'pair') {
      partner = otherCollectors.find((c) => c.id === partnerId) || null;
      if (!partner) {
        setEntryError('يرجى اختيار اسم الزميل المشارك من القائمة.');
        return;
      }
    }

    const chosenZone =
      activeZones.find((z) => z.id === selectedZoneId) || activeZones[0];

    setSubmittingEntry(true);
    onSyncPulse('sending');
    try {
      const result = await addCollectionEntry({
        collector: user,
        housesCount,
        actualAmount,
        collectionMode,
        partner,
        date: todayISO(),
        hasException: showException || shortageAmount > 0,
        exceptionReason,
        citizenPhone,
        citizenAddress,
        zoneId: chosenZone?.id || '',
        zoneName: chosenZone?.name || '',
      });

      onSyncPulse('synced');
      if (result.status === 'queued') {
        onNotify('لا يوجد اتصال حالياً — تم حفظ الإدخال محلياً وسيُرسل تلقائياً فور عودة الإنترنت.', 'warning');
      } else {
        onNotify('تم إرسال الجباية بنجاح وظهرت فوراً لدى الإدارة.', 'success');
      }

      // Reset form cleanly
      setHousesInput('');
      setActualInput('');
      setCollectionMode('');
      setPartnerId('');
      setShowException(false);
      setExceptionReason('');
      setCitizenPhone('');
      setCitizenAddress('');
    } catch {
      onNotify('تعذّر إرسال البيانات، يرجى المحاولة مرة أخرى.', 'error');
    } finally {
      setSubmittingEntry(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportText.trim()) return;

    setSubmittingReport(true);
    onSyncPulse('sending');
    try {
      const res = await addFieldReport({
        collector: user,
        message: reportText.trim(),
      });
      onSyncPulse('synced');
      setReportText('');
      if (res.status === 'queued') {
        onNotify('تم حفظ البلاغ محلياً وسيُرسل فور عودة الإنترنت.', 'warning');
      } else {
        onNotify('تم إرسال البلاغ إلى لوحة الإدارة بنجاح.', 'success');
      }
    } catch {
      onNotify('تعذّر إرسال البلاغ، حاول مرة أخرى.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHandoverError('');
    const amt = Math.max(
      0,
      Math.round(Number(normalizeDigits(handoverAmountInput).replace(/\D/g, '')) || 0)
    );
    if (amt <= 0) {
      setHandoverError('يرجى إدخال مبلغ تسليم صحيح أكبر من صفر.');
      return;
    }
    if (!handoverNote.trim()) {
      setHandoverError('يرجى كتابة ملاحظة التسليم (مثلاً اسم الشخص المستلم والمكان).');
      return;
    }

    setSubmittingHandover(true);
    onSyncPulse('sending');
    try {
      const res = await addHandoverEntry({
        collector: user,
        amount: amt,
        note: handoverNote.trim(),
      });
      onSyncPulse('synced');
      setHandoverAmountInput('');
      setHandoverNote('');
      if (res.status === 'queued') {
        onNotify('تم حفظ تسليم المبلغ محلياً وسيُرسل تلقائياً فور عودة الإنترنت.', 'warning');
      } else {
        onNotify('تم إرسال إشعار تسليم المبلغ إلى الإدارة بنجاح.', 'success');
      }
    } catch {
      onNotify('تعذّر إرسال التسليم، يرجى المحاولة مرة أخرى.', 'error');
    } finally {
      setSubmittingHandover(false);
    }
  };

  const handleSaveEdit = async (
    entry: CollectionEntry,
    payload: {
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
    }
  ) => {
    onSyncPulse('sending');
    const res = await updateCollectionWithAudit({
      existingEntry: entry,
      editor: user,
      ...payload,
    });
    onSyncPulse('synced');
    setEditingEntry(null);
    if (res.status === 'queued') {
      onNotify('تم حفظ التعديل محلياً وسيرسل مع سجل المراجعة فور عودة الإنترنت.', 'warning');
    } else {
      onNotify('تم حفظ التعديل وتحديث المجاميع مع حفظ الرقم القديم في سجل المراجعة.', 'success');
    }
  };

  const myAlerts = useMemo(
    () =>
      alerts.filter(
        (a) =>
          a.targetType === 'all' ||
          (a.targetType === 'specific' && a.targetCollectorId === user.id)
      ),
    [alerts, user.id]
  );

  const unreadAlertsCount = useMemo(
    () =>
      myAlerts.filter((a) => !(a.readByIds || []).includes(user.id)).length,
    [myAlerts, user.id]
  );

  const handleAcknowledgeAlert = async (alert: AdminAlert) => {
    onSyncPulse('sending');
    try {
      await acknowledgeAlert({ alert, collectorId: user.id });
      onSyncPulse('synced');
      onNotify('تم تأكيد الاطلاع على التنبيه.', 'success');
    } catch {
      onNotify('تعذّر تسجيل الاطلاع، يرجى المحاولة مرة أخرى.', 'error');
    }
  };

  const navItems: {
    id: CollectorTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'entry', label: 'الإدخال', icon: PlusCircle },
    {
      id: 'handover',
      label: 'تسليم مبلغ',
      icon: Banknote,
      badge: myHandovers.length > 0 ? myHandovers.length : undefined,
    },
    {
      id: 'history',
      label: 'السجل',
      icon: History,
      badge: myCollections.length > 0 ? myCollections.length : undefined,
    },
    {
      id: 'alerts',
      label: 'التنبيهات',
      icon: Bell,
      badge: unreadAlertsCount > 0 ? unreadAlertsCount : undefined,
    },
    {
      id: 'report',
      label: 'بلّغ',
      icon: MessageSquareWarning,
    },
  ];

  const selectTab = (tab: CollectorTab) => {
    setActiveTab(tab);
    setDrawerOpen(false);
  };

  const getAuditForEntry = (collectionId: string) =>
    auditLogs.filter((l) => l.collectionId === collectionId);

  return (
    <div dir="rtl" className="min-h-screen app-dvh bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Desktop Sidebar (RTL Right Side) */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 bg-[#0F172A] text-white z-30">
        <div className="p-6 border-b border-white/10">
          <BrandMark size="md" inverted />
          <div className="mt-5 rounded-2xl bg-white/5 px-4 py-3">
            <p className="text-xs font-semibold text-slate-400">مرحباً بك</p>
            <p className="text-base font-extrabold text-white mt-0.5 truncate">
              {user.name}
            </p>
            <p className="text-xs font-semibold text-[#34D399] mt-0.5 tabular-nums" dir="ltr">
              {user.phone}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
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
                        : 'bg-white/10 text-slate-200'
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
          <div className="rounded-xl bg-white/5 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-semibold">سعر المنزل الثابت</span>
            <span className="font-extrabold text-white tabular-nums">
              {formatIQD(HOUSE_FEE_IQD)}
            </span>
          </div>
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

      {/* Mobile Slide-Over Drawer (RTL Right Side) */}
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
                <p className="text-xs font-semibold text-slate-400">مرحباً بك</p>
                <p className="text-base font-extrabold text-white mt-0.5">
                  {user.name}
                </p>
                <p className="text-xs font-semibold text-[#34D399] mt-0.5 tabular-nums">
                  {user.phone}
                </p>
              </div>
            </div>

            <nav className="flex-1 p-4 space-y-2 overflow-y-auto overscroll-contain">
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
                      <span className="min-w-[26px] h-6 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center bg-white/15 tabular-nums">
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
                className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl text-slate-200 bg-white/5 hover:bg-white/10 text-sm font-bold"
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

      {/* Main Content Area */}
      <div className="flex-1 lg:pr-72 flex flex-col min-h-screen app-dvh">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 safe-header sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden w-11 h-11 rounded-xl flex items-center justify-center text-[#0F172A] hover:bg-slate-100 shrink-0"
              aria-label="فتح القائمة الجانبية"
            >
              <Menu className="w-6 h-6" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate">
                {activeTab === 'entry' && 'الإدخال اليومي للجباية'}
                {activeTab === 'handover' && 'تسليم مبلغ للإدارة'}
                {activeTab === 'history' && 'سجل إدخالاتي والتعديلات'}
                {activeTab === 'alerts' && 'التنبيهات الواردة من الإدارة'}
                {activeTab === 'report' && 'بلّغ عن حالة ميدانية'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <SyncStatusBar
              syncState={syncState}
              pendingCount={pendingCount}
              dataMode={dataMode}
              onRetryQueue={onRetryQueue}
            />
            <button
              type="button"
              onClick={() => selectTab('alerts')}
              className="relative w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-[#0F172A] shrink-0"
              aria-label="التنبيهات"
            >
              <Bell className="w-5 h-5" />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#EF4444] text-white text-[11px] font-extrabold flex items-center justify-center tabular-nums">
                  {unreadAlertsCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-safe sm:px-6 lg:px-8 py-6 safe-main-bottom space-y-6">
          {/* Quick Collector Summary Row (only own metrics) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70">
              <p className="text-xs font-bold text-slate-500">محصّل اليوم</p>
              <p className="text-lg sm:text-xl font-extrabold text-[#0F172A] tabular-nums mt-1">
                {formatIQD(myStats.todayCollected)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70">
              <p className="text-xs font-bold text-slate-500">إجمالي محصّلي</p>
              <p className="text-lg sm:text-xl font-extrabold text-[#10B981] tabular-nums mt-1">
                {formatIQD(myStats.totalCollected)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70">
              <p className="text-xs font-bold text-slate-500">المسلّم للإدارة</p>
              <p className="text-lg sm:text-xl font-extrabold text-[#0F172A] tabular-nums mt-1">
                {formatIQD(myStats.totalHandedOver)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70">
              <p className="text-xs font-bold text-slate-500">المتبقي بذمتي</p>
              <p
                className={`text-lg sm:text-xl font-extrabold tabular-nums mt-1 ${
                  myStats.remainingBalance > 0
                    ? 'text-[#D97706]'
                    : 'text-[#059669]'
                }`}
              >
                {formatIQD(myStats.remainingBalance)}
              </p>
            </div>
          </div>

          {/* ---------- TAB 1: DAILY ENTRY ---------- */}
          {activeTab === 'entry' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCollectionSubmit}
                className="lg:col-span-8 bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70 space-y-6"
                noValidate
              >
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#0F172A]">
                      تسجيل جولة اليوم
                    </h2>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      {formatDateArabic(todayISO())} · سعر الاشتراك الثابت{' '}
                      <span className="tabular-nums font-bold text-[#0F172A]">
                        {formatIQD(HOUSE_FEE_IQD)}
                      </span>{' '}
                      لكل منزل
                    </p>
                  </div>
                </div>

                {entryError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[#B91C1C]"
                  >
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#EF4444]" />
                    <p className="text-sm font-bold">{entryError}</p>
                  </div>
                )}

                {/* Zone Selector (المثنى الأولى / المثنى الثانية + custom zones) */}
                <div>
                  <label className="flex items-center gap-1.5 text-sm font-extrabold text-[#0F172A] mb-2">
                    <MapPin className="w-4 h-4 text-[#10B981]" />
                    <span>المنطقة</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {activeZones.map((zone) => {
                      const isSelected =
                        (selectedZoneId || activeZones[0]?.id) === zone.id;
                      return (
                        <button
                          key={zone.id}
                          type="button"
                          onClick={() => setSelectedZoneId(zone.id)}
                          className={`min-h-[48px] rounded-2xl px-3 py-2 text-sm font-extrabold border transition-colors ${
                            isSelected
                              ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
                              : 'bg-slate-50 text-[#0F172A] border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {zone.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Houses Count */}
                <div>
                  <label
                    htmlFor="houses-count"
                    className="block text-sm font-extrabold text-[#0F172A] mb-2"
                  >
                    عدد المنازل التي دفعت اليوم
                  </label>
                  <div className="relative">
                    <Home className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="houses-count"
                      type="text"
                      inputMode="numeric"
                      value={housesInput}
                      onChange={(e) => {
                        setHousesInput(e.target.value);
                        if (entryError) setEntryError('');
                      }}
                      placeholder="مثال: 10"
                      className="w-full min-h-[56px] rounded-2xl border border-slate-300 bg-slate-50/70 pr-12 pl-4 text-xl font-extrabold text-[#0F172A] tabular-nums placeholder:text-slate-400 focus:border-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10"
                    />
                  </div>
                </div>

                {/* Auto-calculated Expected Amount */}
                <div className="rounded-2xl bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-300">
                      المبلغ المتوقع تلقائياً ({formatNumber(housesCount)} ×{' '}
                      {formatNumber(HOUSE_FEE_IQD)})
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-[#34D399] tabular-nums mt-1">
                      {formatIQD(expectedAmount)}
                    </p>
                  </div>
                  {housesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActualInput(String(expectedAmount))}
                      className="shrink-0 min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      مطابق للمتوقع
                    </button>
                  )}
                </div>

                {/* Actual Amount Received */}
                <div>
                  <label
                    htmlFor="actual-amount"
                    className="block text-sm font-extrabold text-[#0F172A] mb-2"
                  >
                    المبلغ الفعلي المستلم (د.ع)
                  </label>
                  <input
                    id="actual-amount"
                    type="text"
                    inputMode="numeric"
                    value={actualInput}
                    onChange={(e) => {
                      setActualInput(e.target.value);
                      if (entryError) setEntryError('');
                    }}
                    placeholder="مثال: 70000"
                    className="w-full min-h-[56px] rounded-2xl border border-slate-300 bg-slate-50/70 px-4 text-xl font-extrabold text-[#0F172A] tabular-nums placeholder:text-slate-400 focus:border-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10"
                  />
                </div>

                {/* Automatic Shortage Detector */}
                {shortageAmount > 0 && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-red-50 border border-red-200 p-4 space-y-3 animate-slide-up"
                  >
                    <div className="flex items-start gap-3 text-[#B91C1C]">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#EF4444]" />
                      <p className="text-sm font-extrabold leading-relaxed">
                        تنبيه: هناك نقص بقيمة{' '}
                        <span className="tabular-nums underline">
                          {formatIQD(shortageAmount)}
                        </span>{' '}
                        عن المبلغ الأساسي. هل تريد توضيح السبب؟
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowException(true);
                        window.setTimeout(() => exceptionRef.current?.focus(), 60);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold transition-colors"
                    >
                      نعم، توضيح السبب الآن
                    </button>
                  </div>
                )}

                {shortageAmount < 0 && (
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm font-bold text-[#92400E]">
                    ملاحظة: المبلغ المستلم أعلى من المتوقع بفارق{' '}
                    <span className="tabular-nums">
                      {formatIQD(Math.abs(shortageAmount))}
                    </span>
                    .
                  </div>
                )}

                {/* Mandatory Solo / Pair Selector */}
                <div className="pt-2">
                  <p className="text-base font-extrabold text-[#0F172A] mb-3">
                    هل هذا المبلغ مع زميلك أم لوحدك؟{' '}
                    <span className="text-[#EF4444]">*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCollectionMode('solo');
                        setPartnerId('');
                        if (entryError) setEntryError('');
                      }}
                      className={`min-h-[60px] rounded-2xl border-2 font-extrabold text-base flex items-center justify-center gap-2 transition ${
                        collectionMode === 'solo'
                          ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
                          : 'bg-white text-[#0F172A] border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <User className="w-5 h-5" />
                      <span>لوحدي</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCollectionMode('pair');
                        if (entryError) setEntryError('');
                      }}
                      className={`min-h-[60px] rounded-2xl border-2 font-extrabold text-base flex items-center justify-center gap-2 transition ${
                        collectionMode === 'pair'
                          ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
                          : 'bg-white text-[#0F172A] border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <Users className="w-5 h-5" />
                      <span>مع زميلي</span>
                    </button>
                  </div>

                  {collectionMode === 'pair' && (
                    <div className="mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 animate-slide-up">
                      <label
                        htmlFor="partner-select"
                        className="block text-sm font-bold text-[#0F172A]"
                      >
                        اختر الزميل من الجباة الآخرين
                      </label>
                      <select
                        id="partner-select"
                        value={partnerId}
                        onChange={(e) => {
                          setPartnerId(e.target.value);
                          if (entryError) setEntryError('');
                        }}
                        className="w-full min-h-[50px] rounded-xl border border-slate-300 bg-white px-4 text-base font-bold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                      >
                        <option value="">-- اختر اسم الزميل --</option>
                        {otherCollectors.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs font-bold text-[#B45309] flex items-start gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F59E0B]" />
                        <span>
                          تذكير: يرجى إدخال الجولة المشتركة من طرف واحد فقط لتجنب
                          تكرار نفس المبلغ لدى الإدارة.
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Optional Exception Section */}
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowException((v) => !v)}
                    className="min-h-[44px] inline-flex items-center gap-2 text-sm font-extrabold text-[#0F172A] hover:text-[#10B981] transition-colors"
                  >
                    <span>إضافة استثناء (اختياري)</span>
                    {showException ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showException && (
                    <div className="mt-3 space-y-3 rounded-2xl bg-slate-50 border border-slate-200 p-4 animate-slide-up">
                      <div>
                        <label
                          htmlFor="exc-reason"
                          className="block text-xs font-bold text-slate-600 mb-1"
                        >
                          سبب الاستثناء (غير إجباري)
                        </label>
                        <textarea
                          ref={exceptionRef}
                          id="exc-reason"
                          rows={2}
                          value={exceptionReason}
                          onChange={(e) => setExceptionReason(e.target.value)}
                          placeholder="مثال: المواطن طلب تأجيل جزء من الاشتراك"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="exc-phone"
                            className="block text-xs font-bold text-slate-600 mb-1"
                          >
                            رقم هاتف المواطن (اختياري)
                          </label>
                          <input
                            id="exc-phone"
                            type="tel"
                            inputMode="tel"
                            dir="ltr"
                            value={citizenPhone}
                            onChange={(e) => setCitizenPhone(e.target.value)}
                            placeholder="0770..."
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-right text-sm font-semibold tabular-nums focus:border-[#0F172A] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="exc-addr"
                            className="block text-xs font-bold text-slate-600 mb-1"
                          >
                            العنوان (اختياري)
                          </label>
                          <input
                            id="exc-addr"
                            type="text"
                            value={citizenAddress}
                            onChange={(e) => setCitizenAddress(e.target.value)}
                            placeholder="الحي / الزقاق / رقم الدار"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold focus:border-[#0F172A] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Big Thumb-Friendly Submit CTA */}
                <button
                  type="submit"
                  disabled={submittingEntry}
                  className="w-full min-h-[58px] rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.99] text-white text-lg font-extrabold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60"
                >
                  {submittingEntry ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>جاري الإرسال...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5" />
                      <span>إرسال</span>
                    </>
                  )}
                </button>
              </form>

              {/* Right Column: Quick "بلّغ عن حالة" + Handover shortcut */}
              <div className="lg:col-span-4 space-y-5">
                <form
                  onSubmit={handleReportSubmit}
                  className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <MessageSquareWarning className="w-5 h-5 text-[#F59E0B]" />
                    <h3 className="text-base font-extrabold text-[#0F172A]">
                      بلّغ عن حالة
                    </h3>
                  </div>
                  <p className="text-xs font-semibold text-slate-500">
                    اكتب أي ملاحظة أو مشكلة ميدانية واجهتك اليوم لتصل مباشرة إلى
                    الإدارة.
                  </p>
                  <textarea
                    rows={3}
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    placeholder="اكتب تفاصيل الحالة أو المشكلة هنا..."
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingReport || !reportText.trim()}
                    className="w-full min-h-[48px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
                  >
                    {submittingReport ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>إرسال البلاغ للإدارة</span>
                  </button>
                </form>

                <div className="bg-[#0F172A] text-white rounded-3xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-extrabold">تسليم النقد للإدارة</h3>
                    <Banknote className="w-5 h-5 text-[#34D399]" />
                  </div>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    بعد تسليم المبلغ النقدي للإدارة، سجّل المبلغ والملاحظة فوراً
                    لتصفير ذمتك المالية.
                  </p>
                  <button
                    type="button"
                    onClick={() => selectTab('handover')}
                    className="w-full min-h-[48px] rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold transition-colors"
                  >
                    فتح صفحة تسليم مبلغ
                  </button>
                </div>

                {myCollections.length > 0 && (
                  <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#0F172A]">
                        آخر إدخال لك
                      </h3>
                      <button
                        type="button"
                        onClick={() => selectTab('history')}
                        className="text-xs font-bold text-[#059669] hover:underline"
                      >
                        عرض الكل
                      </button>
                    </div>
                    <p className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                      {formatIQD(myCollections[0].actualAmount)}
                    </p>
                    <p className="text-xs font-semibold text-slate-600 tabular-nums">
                      {myCollections[0].housesCount} منزل ·{' '}
                      {myCollections[0].collectionMode === 'pair'
                        ? `مع ${myCollections[0].partnerName}`
                        : 'لوحده'}
                      {myCollections[0].zoneName
                        ? ` · ${myCollections[0].zoneName}`
                        : ''}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {formatDateArabic(myCollections[0].date)} ·{' '}
                      {formatDateTimeArabic(myCollections[0].createdAt)}
                      {myCollections[0]._pending ? ' · بانتظار المزامنة' : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---------- TAB 2: HANDOVER ("تسليم مبلغ") ---------- */}
          {activeTab === 'handover' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleHandoverSubmit}
                className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70 space-y-5"
              >
                <div className="pb-4 border-b border-slate-100">
                  <h2 className="text-lg font-extrabold text-[#0F172A]">
                    تسجيل تسليم مبلغ جديد
                  </h2>
                  <p className="text-xs font-semibold text-slate-500 mt-1">
                    المتبقي بذمتك حالياً:{' '}
                    <span className="tabular-nums font-extrabold text-[#0F172A]">
                      {formatIQD(myStats.remainingBalance)}
                    </span>
                  </p>
                </div>

                {handoverError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-bold text-[#B91C1C]">
                    {handoverError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="handover-amount"
                    className="block text-sm font-extrabold text-[#0F172A] mb-2"
                  >
                    المبلغ المسلّم (د.ع)
                  </label>
                  <input
                    id="handover-amount"
                    type="text"
                    inputMode="numeric"
                    value={handoverAmountInput}
                    onChange={(e) => {
                      setHandoverAmountInput(e.target.value);
                      if (handoverError) setHandoverError('');
                    }}
                    placeholder="مثال: 100000"
                    className="w-full min-h-[56px] rounded-2xl border border-slate-300 bg-slate-50 px-4 text-xl font-extrabold text-[#0F172A] tabular-nums focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                  {myStats.remainingBalance > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHandoverAmountInput(String(myStats.remainingBalance))
                      }
                      className="mt-2 text-xs font-bold text-[#059669] hover:underline"
                    >
                      تعبئة كامل المبلغ المتبقي بذمتي (
                      {formatIQD(myStats.remainingBalance)})
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="handover-note"
                    className="block text-sm font-extrabold text-[#0F172A] mb-2"
                  >
                    ملاحظة التسليم
                  </label>
                  <textarea
                    id="handover-note"
                    rows={3}
                    value={handoverNote}
                    onChange={(e) => {
                      setHandoverNote(e.target.value);
                      if (handoverError) setHandoverError('');
                    }}
                    placeholder="مثال: تم تسليم المبلغ إلى الإدارة / اسم الشخص المستلم والمكان أو الفرع"
                    className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-100 px-4 py-3 text-xs">
                  <span className="font-bold text-slate-600 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-500" />
                    <span>التاريخ والوقت التلقائي</span>
                  </span>
                  <span className="font-extrabold text-[#0F172A] tabular-nums">
                    {formatDateTimeArabic(nowClock)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submittingHandover}
                  className="w-full min-h-[56px] rounded-2xl bg-[#10B981] hover:bg-[#059669] text-white text-base font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  {submittingHandover ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>جاري الإرسال...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-5 h-5" />
                      <span>إرسال التسليم</span>
                    </>
                  )}
                </button>
              </form>

              <div className="lg:col-span-7 bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70">
                <div className="flex items-center justify-between mb-5 pb-3 border-b border-slate-100">
                  <h2 className="text-lg font-extrabold text-[#0F172A]">
                    سجل تسليماتي السابقة
                  </h2>
                  <span className="text-xs font-bold text-slate-500 tabular-nums">
                    {myHandovers.length} عملية
                  </span>
                </div>

                {myHandovers.length === 0 ? (
                  <p className="text-center py-10 text-sm font-semibold text-slate-500">
                    لا توجد عمليات تسليم مسجّلة حتى الآن.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {myHandovers.map((h) => (
                      <div
                        key={h.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                              {formatIQD(h.amount)}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span
                              className={`text-xs font-extrabold ${
                                h._pending
                                  ? 'text-[#D97706]'
                                  : h.status === 'confirmed'
                                    ? 'text-[#059669]'
                                    : 'text-[#B45309]'
                              }`}
                            >
                              {h._pending
                                ? 'بانتظار الإرسال'
                                : h.status === 'confirmed'
                                  ? `مؤكد (${h.confirmedBy || 'الإدارة'})`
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
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---------- TAB 3: HISTORY & AUDIT ---------- */}
          {activeTab === 'history' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70">
              <div className="flex items-center justify-between mb-5 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-extrabold text-[#0F172A]">
                    سجل إدخالاتي
                  </h2>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    يمكنك تعديل أي إدخال مع حفظ الرقم السابق في سجل المراجعة
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  {myCollections.length} سجل
                </span>
              </div>

              {myCollections.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <p className="text-sm font-bold text-slate-600">
                    لم تقم بتسجيل أي إدخال جباية بعد.
                  </p>
                  <button
                    type="button"
                    onClick={() => selectTab('entry')}
                    className="min-h-[46px] px-5 rounded-xl bg-[#10B981] text-white text-sm font-extrabold"
                  >
                    تسجيل أول جولة
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myCollections.map((entry) => {
                    const entryAudits = getAuditForEntry(entry.id);
                    const isExpanded = expandedAuditId === entry.id;
                    return (
                      <div key={entry.id} className="py-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                                {formatIQD(entry.actualAmount)}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-sm font-bold text-slate-700 tabular-nums">
                                {entry.housesCount} منزل
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-xs font-bold text-[#0F172A]">
                                {entry.collectionMode === 'pair'
                                  ? `مع زميلي (${entry.partnerName})`
                                  : 'لوحدي'}
                              </span>
                              {entry.zoneName && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-xs font-bold text-[#059669]">
                                    {entry.zoneName}
                                  </span>
                                </>
                              )}
                              {entry.isEdited && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-xs font-extrabold text-[#D97706]">
                                    تم التعديل ({entry.editCount})
                                  </span>
                                </>
                              )}
                              {entry._pending && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-xs font-extrabold text-[#B45309]">
                                    بانتظار المزامنة
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="text-xs font-semibold text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                              <span>{formatDateArabic(entry.date)}</span>
                              <span>·</span>
                              <span>المتوقع: {formatIQD(entry.expectedAmount)}</span>
                              {entry.shortageAmount > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#DC2626] font-bold">
                                    نقص: {formatIQD(entry.shortageAmount)}
                                  </span>
                                </>
                              )}
                            </div>

                            {entry.exceptionReason && (
                              <p className="text-xs font-semibold text-slate-600">
                                الاستثناء: {entry.exceptionReason}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {entryAudits.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAuditId(isExpanded ? null : entry.id)
                                }
                                className="min-h-[42px] px-3 rounded-xl border border-amber-200 bg-amber-50 text-[#92400E] text-xs font-bold flex items-center gap-1.5"
                              >
                                <History className="w-3.5 h-3.5" />
                                <span>سجل التعديل</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingEntry(entry)}
                              className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold flex items-center gap-1.5"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>تعديل</span>
                            </button>
                          </div>
                        </div>

                        {isExpanded && entryAudits.length > 0 && (
                          <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 space-y-2.5">
                            <p className="text-xs font-extrabold text-[#92400E]">
                              سجل المراجعة المحمي (الأرقام السابقة لا تُحذف)
                            </p>
                            {entryAudits.map((log) => (
                              <div
                                key={log.id}
                                className="text-xs font-semibold text-slate-700 border-t border-amber-200/70 pt-2 first:border-t-0 first:pt-0 space-y-1"
                              >
                                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                                  <span className="line-through text-[#DC2626]">
                                    {formatIQD(log.oldActualAmount)} ({log.oldHousesCount}{' '}
                                    منزل)
                                  </span>
                                  <span>←</span>
                                  <span className="font-extrabold text-[#059669]">
                                    {formatIQD(log.newActualAmount)} ({log.newHousesCount}{' '}
                                    منزل)
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  النوع:{' '}
                                  {log.oldCollectionMode === 'pair'
                                    ? `مع ${log.oldPartnerName}`
                                    : 'لوحده'}{' '}
                                  ←{' '}
                                  {log.newCollectionMode === 'pair'
                                    ? `مع ${log.newPartnerName}`
                                    : 'لوحده'}{' '}
                                  · {formatDateTimeArabic(log.editedAt)}
                                  {log.editReason ? ` · ${log.editReason}` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------- TAB 4: REPORT ISSUE ("بلّغ عن حالة") ---------- */}
          {activeTab === 'report' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleReportSubmit}
                className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70 space-y-4"
              >
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                  <MessageSquareWarning className="w-5 h-5 text-[#F59E0B]" />
                  <h2 className="text-lg font-extrabold text-[#0F172A]">
                    إرسال بلاغ حالة للإدارة
                  </h2>
                </div>
                <p className="text-sm font-semibold text-slate-600 leading-relaxed">
                  أبلغ الإدارة فوراً عن أي مشكلة ميدانية، منزل مغلق بشكل متكرر، أو
                  ملاحظة مهمة تخص جولتك اليومية.
                </p>
                <textarea
                  rows={5}
                  value={reportText}
                  onChange={(e) => setReportText(e.target.value)}
                  placeholder="اكتب تفاصيل الحالة أو المشكلة هنا بوضوح..."
                  className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submittingReport || !reportText.trim()}
                  className="w-full min-h-[54px] rounded-2xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-base font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-50"
                >
                  {submittingReport ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Send className="w-5 h-5" />
                  )}
                  <span>إرسال البلاغ</span>
                </button>
              </form>

              <div className="lg:col-span-7 bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70">
                <h2 className="text-lg font-extrabold text-[#0F172A] pb-3 border-b border-slate-100 mb-4">
                  بلاغاتي السابقة ({myReports.length})
                </h2>
                {myReports.length === 0 ? (
                  <p className="text-center py-10 text-sm font-semibold text-slate-500">
                    لا توجد بلاغات مرسلة بعد.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {myReports.map((r) => (
                      <div key={r.id} className="py-4 space-y-1.5">
                        <p className="text-sm font-bold text-[#0F172A] leading-relaxed">
                          {r.message}
                        </p>
                        <div className="text-xs font-semibold text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                          <span>{formatDateTimeArabic(r.createdAt)}</span>
                          <span>·</span>
                          <span
                            className={
                              r._pending
                                ? 'text-[#D97706] font-bold'
                                : r.isRead
                                  ? 'text-[#059669] font-bold'
                                  : 'text-[#B45309] font-bold'
                            }
                          >
                            {r._pending
                              ? 'بانتظار الإرسال'
                              : r.isRead
                                ? 'تم الاطلاع من الإدارة'
                                : 'مرسل للإدارة'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {/* ---------- TAB: ALERTS FROM MANAGEMENT ---------- */}
          {activeTab === 'alerts' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-sm border border-slate-200/70">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div>
                  <h2 className="text-lg font-extrabold text-[#0F172A]">
                    التنبيهات والتوجيهات ({myAlerts.length})
                  </h2>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    يرجى الضغط على "تم الاطلاع" لتأكيد قراءة التنبيه للإدارة
                  </p>
                </div>
                {unreadAlertsCount > 0 && (
                  <span className="text-xs font-extrabold text-[#DC2626] tabular-nums">
                    {unreadAlertsCount} جديد
                  </span>
                )}
              </div>

              {myAlerts.length === 0 ? (
                <p className="text-center py-12 text-sm font-semibold text-slate-500">
                  لا توجد تنبيهات واردة حالياً.
                </p>
              ) : (
                <div className="space-y-3">
                  {myAlerts.map((al) => {
                    const isRead = (al.readByIds || []).includes(user.id);
                    const isUrgent = al.priority === 'urgent';
                    return (
                      <div
                        key={al.id}
                        className={`rounded-2xl border p-4 space-y-2.5 ${
                          isUrgent && !isRead
                            ? 'bg-red-50/70 border-red-300'
                            : !isRead
                              ? 'bg-amber-50/55 border-amber-200'
                              : 'bg-slate-50/60 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-extrabold ${
                                isUrgent ? 'text-[#DC2626]' : 'text-[#0F172A]'
                              }`}
                            >
                              {isUrgent ? 'عاجل' : 'عادي'}
                            </span>
                            <span className="text-slate-300">·</span>
                            <h3 className="text-base font-extrabold text-[#0F172A]">
                              {al.title}
                            </h3>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                            {formatDateTimeArabic(al.createdAt)}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                          {al.message}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <span className="text-xs font-semibold text-slate-500">
                            من: {al.sentBy}
                            {al.targetType === 'specific'
                              ? ' (تنبيه خاص لك)'
                              : ' (للجميع)'}
                          </span>

                          {isRead ? (
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#059669]">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>تم الاطلاع</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAcknowledgeAlert(al)}
                              className={`min-h-[42px] px-4 rounded-xl text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors ${
                                isUrgent
                                  ? 'bg-[#EF4444] hover:bg-[#DC2626]'
                                  : 'bg-[#10B981] hover:bg-[#059669]'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>تم الاطلاع</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Mobile Bottom Thumb Navigation Bar (compact height <= 68px) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 safe-bottom-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`relative min-h-[58px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#10B981]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-bold whitespace-nowrap">
                  {item.label}
                </span>
                {item.id === 'handover' && myStats.pendingHandoversCount > 0 && (
                  <span className="absolute top-1.5 left-1/4 min-w-[17px] h-[17px] px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                    {myStats.pendingHandoversCount}
                  </span>
                )}
                {item.id === 'alerts' && unreadAlertsCount > 0 && (
                  <span className="absolute top-1.5 left-1/4 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Edit Collection Modal */}
      {editingEntry && (
        <EditCollectionModal
          entry={editingEntry}
          otherCollectors={otherCollectors}
          zones={zones}
          onClose={() => setEditingEntry(null)}
          onSave={(payload) => handleSaveEdit(editingEntry, payload)}
        />
      )}
    </div>
  );
};
