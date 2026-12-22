import React from 'react';
import {
  LayoutDashboard,
  Banknote,
  FileSpreadsheet,
  MessageSquareWarning,
  BellRing,
  UsersRound,
  WalletCards,
  LogOut,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import type { Account, SyncState } from '../types';
import { canManageAccounts, getRoleLabel } from '../types';
import { formatIQD, formatNumber } from '../utils/format';
import { BrandMark } from './BrandMark';
import { SyncStatusBar } from './SyncStatusBar';
import { PWAInstallButton } from './PWAInstallButton';

export type AdminEntryTab =
  | 'overview'
  | 'handovers'
  | 'collections'
  | 'reports'
  | 'expenses'
  | 'alerts'
  | 'accounts';

interface HomeScreenProps {
  user: Account;
  totalCollected: number;
  totalHandedOver: number;
  pendingHandoversCount: number;
  unreadReportsCount: number;
  unreadNotificationsCount: number;
  collectionsCount: number;
  syncState: SyncState;
  pendingCount: number;
  dataMode: 'firebase' | 'demo';
  onRetryQueue: () => void;
  onEnterAdmin: (tab?: AdminEntryTab) => void;
  onLogout: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  totalCollected,
  totalHandedOver,
  pendingHandoversCount,
  unreadReportsCount,
  unreadNotificationsCount,
  collectionsCount,
  syncState,
  pendingCount,
  dataMode,
  onRetryQueue,
  onEnterAdmin,
  onLogout,
}) => {
  const shortcuts: {
    tab: AdminEntryTab;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    {
      tab: 'handovers',
      label: 'تسليمات الجباة',
      desc: 'مراجعة وتأكيد المبالغ المسلّمة',
      icon: Banknote,
      badge: pendingHandoversCount > 0 ? pendingHandoversCount : undefined,
    },
    {
      tab: 'collections',
      label: 'الجباية والتعديلات',
      desc: `${formatNumber(collectionsCount)} جولة مسجّلة وسجل مراجعة`,
      icon: FileSpreadsheet,
    },
    {
      tab: 'reports',
      label: 'بلاغات الحالات',
      desc: 'متابعة البلاغات الميدانية الواردة',
      icon: MessageSquareWarning,
      badge: unreadReportsCount > 0 ? unreadReportsCount : undefined,
    },
    {
      tab: 'alerts',
      label: 'تنبيهات للجباة',
      desc: 'إرسال تنبيهات ومتابعة الاطلاع',
      icon: BellRing,
    },
    {
      tab: 'expenses',
      label: 'الحسابات الخارجية',
      desc: 'المصاريف والملاحظات السرية للإدارة',
      icon: WalletCards,
    },
    ...(canManageAccounts(user)
      ? [
          {
            tab: 'accounts' as AdminEntryTab,
            label: 'إدارة الحسابات',
            desc: 'إضافة وتعديل الحسابات والصلاحيات',
            icon: UsersRound,
          },
        ]
      : []),
  ];

  return (
    <div dir="rtl" className="min-h-screen app-dvh bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 safe-header sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        <BrandMark size="sm" />
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:block">
            <SyncStatusBar
              syncState={syncState}
              pendingCount={pendingCount}
              dataMode={dataMode}
              onRetryQueue={onRetryQueue}
            />
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-safe sm:px-6 py-8 sm:py-12 pb-safe space-y-6">
        {/* Welcome Hero Card */}
        <section className="rounded-3xl bg-[#0F172A] text-white p-6 sm:p-9 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#34D399]">
              <ShieldCheck className="w-4 h-4" />
              <span>جلسة فعّالة · {getRoleLabel(user.role)}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              مرحباً بك يا {user.name}
            </h1>
            <p className="text-sm sm:text-base font-semibold text-slate-300 max-w-xl leading-relaxed">
              الشاشة الرئيسية لتطبيق مُنجز — يمكنك الدخول إلى لوحة الإدارة الكاملة
              أو الانتقال مباشرةً لأي قسم مع بقاء جلستك فعّالة.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onEnterAdmin('overview')}
              className="min-h-[54px] px-6 rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.99] text-white text-base font-extrabold flex items-center justify-center gap-2 shadow-sm transition whitespace-nowrap"
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>الدخول إلى لوحة الإدارة</span>
              <ArrowLeft className="w-5 h-5" />
            </button>
            {unreadNotificationsCount > 0 && (
              <p className="text-center text-xs font-bold text-[#FBBF24]">
                لديك {formatNumber(unreadNotificationsCount)} إشعار جديد غير مقروء
              </p>
            )}
          </div>
        </section>

        {/* Compact Summary */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
            <p className="text-xs font-bold text-slate-500">
              إجمالي المحصّل المعتمد
            </p>
            <p className="text-2xl font-extrabold text-[#10B981] tabular-nums mt-1.5">
              {formatIQD(totalCollected)}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
            <p className="text-xs font-bold text-slate-500">
              إجمالي المسلّم للإدارة
            </p>
            <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1.5">
              {formatIQD(totalHandedOver)}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
            <p className="text-xs font-bold text-slate-500">
              حركات بانتظار المراجعة
            </p>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-1.5 ${
                pendingHandoversCount + unreadReportsCount > 0
                  ? 'text-[#D97706]'
                  : 'text-[#0F172A]'
              }`}
            >
              {formatNumber(pendingHandoversCount + unreadReportsCount)}
            </p>
          </div>
        </section>

        {/* Quick Shortcuts to Admin Sections */}
        <section className="space-y-3">
          <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
            وصول سريع للأقسام الإدارية
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {shortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onEnterAdmin(item.tab)}
                  className="text-right bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70 hover:border-[#10B981]/50 hover:shadow transition flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-extrabold text-[#0F172A]">
                        {item.label}
                      </p>
                      <p className="text-xs font-semibold text-slate-500 mt-0.5 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                  {item.badge !== undefined && (
                    <span className="min-w-[24px] h-6 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center bg-[#F59E0B] text-white tabular-nums shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="sm:hidden">
            <SyncStatusBar
              syncState={syncState}
              pendingCount={pendingCount}
              dataMode={dataMode}
              onRetryQueue={onRetryQueue}
            />
          </div>
          <PWAInstallButton variant="subtle" />
        </div>
      </main>
    </div>
  );
};
