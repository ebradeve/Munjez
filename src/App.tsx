import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, AlertCircle, X } from 'lucide-react';
import type {
  Account,
  AdminAlert,
  AppNotification,
  AuditLog,
  CollectionEntry,
  ExternalExpense,
  FieldReport,
  Handover,
  SyncState,
  TrashItem,
} from './types';
import { canManageAccounts, isAdminRole } from './types';
import {
  flushPendingQueue,
  getDataMode,
  getPendingQueue,
  getSavedSession,
  saveSession,
  subscribeToAppData,
  subscribeToTrashItems,
  testConnection,
} from './services/dataService';
import { LoginScreen } from './components/LoginScreen';
import { CollectorDashboard } from './components/collector/CollectorDashboard';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { HomeScreen, type AdminEntryTab } from './components/HomeScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initDeviceDetection } from './utils/deviceDetection';

type AppView = 'home' | 'admin';

function isAdminUrlRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const viewParam = (params.get('view') || '').toLowerCase();
  return (
    path.startsWith('/admin') ||
    hash.includes('admin') ||
    viewParam === 'admin'
  );
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'warning' | 'error';
}

function MunjizApp() {
  const [currentUser, setCurrentUser] = useState<Account | null>(() =>
    getSavedSession()
  );
  const [activeView, setActiveView] = useState<AppView>(() =>
    isAdminUrlRequested() ? 'admin' : 'home'
  );
  const [adminInitialTab, setAdminInitialTab] =
    useState<AdminEntryTab>('overview');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [collections, setCollections] = useState<CollectionEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [reports, setReports] = useState<FieldReport[]>([]);
  const [externalExpenses, setExternalExpenses] = useState<ExternalExpense[]>(
    []
  );
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashRulesPending, setTrashRulesPending] = useState(false);
  const [dataMode, setDataMode] = useState<'firebase' | 'demo'>(() =>
    getDataMode()
  );
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncPulse, setSyncPulse] = useState<'idle' | 'sending' | 'synced'>(
    'idle'
  );
  const [pendingCount, setPendingCount] = useState(
    () => getPendingQueue().length
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback(
    (text: string, tone: 'success' | 'warning' | 'error' = 'success') => {
      const id = Date.now();
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4500);
    },
    []
  );

  const triggerSyncPulse = useCallback((state: 'sending' | 'synced') => {
    setSyncPulse(state);
    if (state === 'synced') {
      window.setTimeout(() => {
        setSyncPulse((prev) => (prev === 'synced' ? 'idle' : prev));
      }, 2600);
    }
  }, []);

  const handleFlushQueue = useCallback(async () => {
    const before = getPendingQueue().length;
    if (before === 0) return;
    triggerSyncPulse('sending');
    const flushed = await flushPendingQueue();
    setPendingCount(getPendingQueue().length);
    if (flushed > 0) {
      triggerSyncPulse('synced');
      notify(
        `تم إرسال ${flushed} عملية معلّقة بنجاح بعد عودة الاتصال بالإنترنت.`,
        'success'
      );
    } else {
      setSyncPulse('idle');
    }
  }, [notify, triggerSyncPulse]);

  // Initial Firestore connectivity probe
  useEffect(() => {
    testConnection();
  }, []);

  // Responsive device & orientation detection (data-device / data-orientation on <html>)
  useEffect(() => {
    return initDeviceDetection();
  }, []);

  // Real-time online/offline listeners + auto-flush pending queue
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      handleFlushQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      notify(
        'انقطع الاتصال بالإنترنت — ستُحفظ إدخالاتك محلياً وتُرسل تلقائياً عند عودة الشبكة.',
        'warning'
      );
    };
    const handleQueueChange = () => {
      setPendingCount(getPendingQueue().length);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('munjiz-queue-updated', handleQueueChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('munjiz-queue-updated', handleQueueChange);
    };
  }, [handleFlushQueue, notify]);

  // Live Firestore / Demo data subscription
  useEffect(() => {
    const unsub = subscribeToAppData({
      onUpdate: (snap) => {
        setAccounts(snap.accounts);
        setCollections(snap.collections);
        setAuditLogs(snap.auditLogs);
        setHandovers(snap.handovers);
        setReports(snap.reports);
        setExternalExpenses(snap.externalExpenses);
        setNotifications(snap.notifications || []);
        setAlerts(snap.alerts || []);
        if (snap.mode === 'demo') {
          setTrashItems(snap.trashItems || []);
        }
        setDataMode(snap.mode);
        setLoading(snap.loading);
        setPendingCount(getPendingQueue().length);
      },
      onModeChange: (mode) => setDataMode(mode),
      onError: () => {
        setLoading(false);
      },
    });
    return () => unsub();
  }, []);

  // Strict admin-only Trash Bin live listener (never queried for login screen, collectors, managers, or owners)
  const isStrictAdmin = Boolean(currentUser && canManageAccounts(currentUser));
  useEffect(() => {
    if (!isStrictAdmin) {
      setTrashItems([]);
      setTrashRulesPending(false);
      return;
    }
    const unsub = subscribeToTrashItems({
      onUpdate: (items) => setTrashItems(items),
      onPermissionDenied: (denied) => setTrashRulesPending(denied),
    });
    return () => unsub();
  }, [isStrictAdmin]);

  const visibleData = useMemo(() => {
    if (trashItems.length === 0) {
      return { accounts, collections, handovers, externalExpenses };
    }
    const trashedKeys = new Set(
      trashItems.map((t) => `${t.entityType}:${t.originalId}`)
    );
    return {
      accounts: accounts.filter((a) => !trashedKeys.has(`account:${a.id}`)),
      collections: collections.filter(
        (c) => !trashedKeys.has(`collection:${c.id}`)
      ),
      handovers: handovers.filter((h) => !trashedKeys.has(`handover:${h.id}`)),
      externalExpenses: externalExpenses.filter(
        (e) => !trashedKeys.has(`expense:${e.id}`)
      ),
    };
  }, [accounts, collections, handovers, externalExpenses, trashItems]);

  // Keep currentUser role/name synced if updated from Admin Accounts Manager, and kick if disabled
  useEffect(() => {
    if (!currentUser || accounts.length === 0) return;
    const latest = accounts.find((a) => a.id === currentUser.id);
    if (!latest) return;
    if (latest.active === false) {
      saveSession(null);
      setCurrentUser(null);
      notify('تم تعطيل هذا الحساب من قِبل الإدارة.', 'error');
      return;
    }
    if (latest.role !== currentUser.role || latest.name !== currentUser.name) {
      setCurrentUser(latest);
      saveSession(latest);
    }
  }, [accounts, currentUser, notify]);

  // Route guard & browser back/forward sync (never forces admin back from '/' to '/admin')
  useEffect(() => {
    const syncRoute = () => {
      if (!currentUser) return;
      const requestedAdmin = isAdminUrlRequested();
      if (!isAdminRole(currentUser.role)) {
        // Strictly block collectors from accessing any admin route/query/hash
        if (requestedAdmin) {
          window.history.replaceState({ view: 'home' }, '', '/');
        }
        setActiveView('home');
        return;
      }
      setActiveView(requestedAdmin ? 'admin' : 'home');
    };

    syncRoute();
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, [currentUser]);

  const handleReturnHome = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.history.replaceState({ view: 'home' }, '', '/');
    }
    setAdminInitialTab('overview');
    setActiveView('home');
  }, []);

  const handleEnterAdmin = useCallback((tab: AdminEntryTab = 'overview') => {
    if (!currentUser || !isAdminRole(currentUser.role)) return;
    const safeTab: AdminEntryTab =
      tab === 'accounts' && !canManageAccounts(currentUser)
        ? 'overview'
        : tab;
    setAdminInitialTab(safeTab);
    setActiveView('admin');
    if (typeof window !== 'undefined') {
      window.history.pushState({ view: 'admin' }, '', '/admin');
    }
  }, [currentUser]);

  const handleLoginSuccess = (account: Account) => {
    setCurrentUser(account);
    saveSession(account);
    if (isAdminRole(account.role)) {
      setAdminInitialTab('overview');
      setActiveView('admin');
      if (typeof window !== 'undefined') {
        window.history.replaceState({ view: 'admin' }, '', '/admin');
      }
    } else {
      setActiveView('home');
      if (typeof window !== 'undefined') {
        window.history.replaceState({ view: 'home' }, '', '/');
      }
    }
    notify(`مرحباً بك يا ${account.name} في مُنجز`, 'success');
    if (navigator.onLine) {
      handleFlushQueue();
    }
  };

  const handleLogout = () => {
    saveSession(null);
    setCurrentUser(null);
    setActiveView('home');
    setAdminInitialTab('overview');
    if (typeof window !== 'undefined') {
      window.history.replaceState({ view: 'home' }, '', '/');
    }
  };

  const syncState: SyncState = !isOnline
    ? 'offline'
    : syncPulse === 'sending'
      ? 'sending'
      : syncPulse === 'synced'
        ? 'synced'
        : 'online';

  return (
    <div dir="rtl" className="min-h-screen app-dvh bg-[#F8FAFC] text-[#0F172A]">
      {!currentUser ? (
        <LoginScreen onLoginSuccess={handleLoginSuccess} />
      ) : loading && collections.length === 0 && accounts.length === 0 ? (
        <div className="min-h-screen app-dvh flex items-center justify-center p-6">
          <div className="text-center space-y-3">
            <div className="w-10 h-10 rounded-full border-4 border-slate-200 border-t-[#10B981] animate-spin mx-auto" />
            <p className="text-sm font-bold text-slate-600">
              جاري مزامنة بيانات مُنجز...
            </p>
          </div>
        </div>
      ) : isAdminRole(currentUser.role) && activeView === 'home' ? (
        <HomeScreen
          user={currentUser}
          totalCollected={visibleData.collections.reduce(
            (s, c) => s + (c.actualAmount || 0),
            0
          )}
          totalHandedOver={visibleData.handovers.reduce((s, h) => s + (h.amount || 0), 0)}
          pendingHandoversCount={
            visibleData.handovers.filter((h) => h.status === 'pending').length
          }
          unreadReportsCount={reports.filter((r) => !r.isRead).length}
          unreadNotificationsCount={
            notifications.filter((n) => !n.isRead).length
          }
          collectionsCount={visibleData.collections.length}
          syncState={syncState}
          pendingCount={pendingCount}
          dataMode={dataMode}
          onRetryQueue={handleFlushQueue}
          onEnterAdmin={handleEnterAdmin}
          onLogout={handleLogout}
        />
      ) : isAdminRole(currentUser.role) ? (
        <AdminDashboard
          user={currentUser}
          accounts={visibleData.accounts}
          collections={visibleData.collections}
          auditLogs={auditLogs}
          handovers={visibleData.handovers}
          reports={reports}
          externalExpenses={visibleData.externalExpenses}
          notifications={notifications}
          alerts={alerts}
          trashItems={trashItems}
          trashRulesPending={trashRulesPending}
          syncState={syncState}
          pendingCount={pendingCount}
          dataMode={dataMode}
          initialTab={adminInitialTab}
          onReturnHome={handleReturnHome}
          onRetryQueue={handleFlushQueue}
          onSyncPulse={triggerSyncPulse}
          onNotify={notify}
          onLogout={handleLogout}
        />
      ) : (
        <CollectorDashboard
          user={currentUser}
          accounts={visibleData.accounts}
          collections={visibleData.collections}
          auditLogs={auditLogs}
          handovers={visibleData.handovers}
          reports={reports}
          alerts={alerts}
          syncState={syncState}
          pendingCount={pendingCount}
          dataMode={dataMode}
          onRetryQueue={handleFlushQueue}
          onSyncPulse={triggerSyncPulse}
          onNotify={notify}
          onLogout={handleLogout}
        />
      )}

      {/* Toast Notification (cleanly hidden during print) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed safe-toast-top left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md animate-slide-up"
        >
          <div
            className={`flex items-start gap-2.5 rounded-2xl px-4 py-3.5 shadow-lg border text-sm font-bold ${
              toast.tone === 'success'
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : toast.tone === 'warning'
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40'
                  : 'bg-[#FEE2E2] text-[#991B1B] border-[#EF4444]/40'
            }`}
          >
            {toast.tone === 'success' && (
              <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
            )}
            {toast.tone === 'warning' && (
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
            )}
            {toast.tone === 'error' && (
              <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-75 hover:opacity-100 p-0.5"
              aria-label="إغلاق الإشعار"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MunjizApp />
    </ErrorBoundary>
  );
}

export default App;
