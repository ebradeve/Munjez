import React, { useMemo, useRef, useState } from 'react';
import {
  Trash2,
  RotateCcw,
  UsersRound,
  Banknote,
  Loader2,
  Download,
  Upload,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  X,
  DatabaseBackup,
} from 'lucide-react';
import type { Account, BackupExportPayload, TrashItem } from '../../types';
import { canManageAccounts } from '../../types';
import {
  buildFullBackupPayload,
  clearAllFinancialOperationsAndNotifications,
  parseAndValidateBackupPayload,
  permanentlyDeleteTrashItemWithAudit,
  restoreFromBackupPayload,
  restoreTrashItemWithAudit,
  type ClearAllFinancialResult,
} from '../../services/dataService';
import {
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
  todayISO,
} from '../../utils/format';
import {
  DeleteConfirmModal,
  type DeleteModalTarget,
} from './DeleteConfirmModal';

interface TrashBinManagerProps {
  currentUser: Account;
  trashItems: TrashItem[];
  onSyncPulse: (state: 'sending' | 'synced') => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

function getEntityLabel(item: TrashItem): string {
  switch (item.entityType) {
    case 'account':
      return 'حساب شخص';
    case 'collection':
      return 'حركة جباية';
    case 'handover':
      return 'تسليم مبلغ';
    case 'expense':
      return 'حساب خارجي';
    default:
      return 'سجل';
  }
}

export const TrashBinManager: React.FC<TrashBinManagerProps> = ({
  currentUser,
  trashItems,
  onSyncPulse,
  onNotify,
}) => {
  const [section, setSection] = useState<'person' | 'transaction'>('transaction');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<{
    item: TrashItem;
    modalTarget: DeleteModalTarget;
  } | null>(null);

  // Quick Backup & Restore right inside Trash Bin
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restorePreview, setRestorePreview] =
    useState<BackupExportPayload | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);

  // Bulk Financial Clear Modal ("حذف جميع العمليات السابقة (تصفير نهائي)")
  const [showClearAllModal, setShowClearAllModal] = useState(false);
  const [backupDownloadedForClear, setBackupDownloadedForClear] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearingAll, setClearingAll] = useState(false);
  const [clearError, setClearError] = useState('');
  const [clearProgress, setClearProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);
  const [clearDone, setClearDone] = useState<ClearAllFinancialResult | null>(
    null
  );

  const personItems = useMemo(
    () => trashItems.filter((item) => item.kind === 'person'),
    [trashItems]
  );
  const transactionItems = useMemo(
    () => trashItems.filter((item) => item.kind === 'transaction'),
    [trashItems]
  );

  // Strict authorization gate: strictly admin 07711370408 ONLY
  if (!canManageAccounts(currentUser)) {
    return null;
  }

  const visibleItems = section === 'person' ? personItems : transactionItems;

  const downloadBackupJson = async (forClearModal = false) => {
    setExportingBackup(true);
    onSyncPulse('sending');
    try {
      const payload = await buildFullBackupPayload({
        actor: currentUser,
        reason: forClearModal
          ? 'نسخة احتياطية إلزامية قبل حذف جميع العمليات السابقة'
          : 'نسخة احتياطية يدوية من سلة الحذف',
      });
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `munjiz-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (forClearModal) {
        setBackupDownloadedForClear(true);
      }
      onSyncPulse('synced');
      onNotify('تم تحميل ملف النسخة الاحتياطية JSON بنجاح.', 'success');
    } catch (err) {
      onSyncPulse('synced');
      onNotify(
        err instanceof Error ? err.message : 'تعذّر تصدير النسخة الاحتياطية.',
        'error'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleRestoreFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setRestoreError('');
    setRestorePreview(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRestorePreview(parseAndValidateBackupPayload(text));
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'ملف النسخة الاحتياطية غير صالح.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!restorePreview) return;
    setRestoringBackup(true);
    setRestoreError('');
    onSyncPulse('sending');
    try {
      await restoreFromBackupPayload({
        payload: restorePreview,
        actor: currentUser,
        onProgress: setRestoreProgress,
      });
      onSyncPulse('synced');
      setRestorePreview(null);
      onNotify('تمت استعادة النسخة الاحتياطية بنجاح دون تكرار.', 'success');
    } catch (err) {
      onSyncPulse('synced');
      setRestoreError(
        err instanceof Error ? err.message : 'تعذّر استعادة النسخة الاحتياطية.'
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  const openClearAllModal = () => {
    setBackupDownloadedForClear(false);
    setClearConfirmText('');
    setClearError('');
    setClearProgress(null);
    setClearDone(null);
    setShowClearAllModal(true);
  };

  const isConfirmWordValid =
    clearConfirmText.trim() === 'حذف نهائي' ||
    clearConfirmText.trim() === 'RESET';

  const handleExecuteClearAll = async () => {
    if (!backupDownloadedForClear) {
      setClearError(
        'يجب تحميل النسخة الاحتياطية JSON أولاً قبل تنفيذ التصفير النهائي.'
      );
      return;
    }
    if (!isConfirmWordValid) {
      setClearError('يرجى كتابة "حذف نهائي" أو "RESET" للتأكيد.');
      return;
    }
    setClearingAll(true);
    setClearError('');
    onSyncPulse('sending');
    try {
      const result = await clearAllFinancialOperationsAndNotifications({
        actor: currentUser,
        onProgress: setClearProgress,
      });
      setClearDone(result);
      setClearConfirmText('');
      onSyncPulse('synced');
      const totalNotifs =
        result.breakdown.notifications + result.breakdown.alerts;
      onNotify(
        `تم الحذف الجماعي بنجاح (${result.deletedCount} سجل في ${result.batchesCommitted || 1} دفعة، منها ${totalNotifs} إشعار/تنبيه).`,
        'success'
      );
    } catch (err) {
      onSyncPulse('synced');
      const raw = err instanceof Error ? err.message : String(err || '');
      let detail = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.error === 'string') detail = parsed.error;
      } catch {
        // raw
      }
      setClearError(`تعذّر إتمام الحذف الجماعي: ${detail}`);
      onNotify('فشلت عملية حذف جميع العمليات السابقة.', 'error');
    } finally {
      setClearingAll(false);
    }
  };

  const handleRestore = async (item: TrashItem) => {
    setRestoringId(item.id);
    onSyncPulse('sending');
    try {
      await restoreTrashItemWithAudit({
        trashItem: item,
        actor: currentUser,
      });
      onSyncPulse('synced');
      onNotify(
        `تم استرجاع "${item.displayName}" إلى حالته النشطة وإعادة احتساب الإجماليات.`,
        'success'
      );
    } catch (err) {
      onSyncPulse('synced');
      const raw = err instanceof Error ? err.message : String(err || '');
      let detail = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.error === 'string') detail = parsed.error;
      } catch {
        // raw
      }
      onNotify(`تعذّر الاسترجاع: ${detail}`, 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const openPermanentDelete = (item: TrashItem) => {
    setPermanentTarget({
      item,
      modalTarget: {
        kind: 'permanent',
        id: item.id,
        itemKind: item.kind,
        displayName: item.displayName,
        subtitle: `${getEntityLabel(item)}${item.subtitle ? ` · ${item.subtitle}` : ''}`,
        amount: item.amount,
        date: item.date,
      },
    });
  };

  const handleConfirmPermanentDelete = async (reason: string) => {
    if (!permanentTarget) return;
    const item = permanentTarget.item;
    onSyncPulse('sending');
    try {
      await permanentlyDeleteTrashItemWithAudit({
        trashItem: item,
        actor: currentUser,
        reason,
      });
      onSyncPulse('synced');
      setPermanentTarget(null);
      onNotify(
        `تم الحذف النهائي لـ "${item.displayName}" وتوثيق العملية في سجل المراجعة.`,
        'success'
      );
    } catch (err) {
      onSyncPulse('synced');
      throw err;
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">إجمالي سلة الحذف</p>
          <p className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
            {trashItems.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">الأشخاص المحذوفون</p>
          <p className="text-2xl font-extrabold text-[#D97706] tabular-nums mt-1">
            {personItems.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
          <p className="text-xs font-bold text-slate-500">المبالغ المحذوفة</p>
          <p className="text-2xl font-extrabold text-[#DC2626] tabular-nums mt-1">
            {transactionItems.length}
          </p>
        </div>
      </div>

      {/* Quick Backup, Restore & Bulk Financial Clear Bar (07711370408 ONLY) */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A]">
                النسخ الاحتياطي وتصفير العمليات السابقة (07711370408 فقط)
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5 leading-relaxed">
                يمكنك تصدير أو استعادة نسخة JSON مباشرة من هنا، أو تصفير جميع
                العمليات والحسابات المالية والإشعارات السابقة لبداية نظيفة مع
                الإبقاء على حسابات الدخول والمناطق وثابت 7,000 د.ع.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadBackupJson(false)}
              disabled={exportingBackup}
              className="min-h-[44px] px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              {exportingBackup ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>تصدير Backup JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={restoringBackup}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>استعادة JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={openClearAllModal}
              className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shadow-sm"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>حذف جميع العمليات السابقة (تصفير نهائي)</span>
            </button>
          </div>
        </div>

        {restoreError && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{restoreError}</span>
          </div>
        )}

        {restoreProgress && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-[#065F46]">
              <span>{restoreProgress.message}</span>
              <span className="tabular-nums">{restoreProgress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${restoreProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {restorePreview && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-[#92400E]">
                معاينة سريعة للنسخة الاحتياطية قبل الاستعادة
              </p>
              <button
                type="button"
                onClick={() => setRestorePreview(null)}
                className="text-xs font-bold text-[#92400E] hover:underline"
              >
                إلغاء
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-[#0F172A] tabular-nums">
              <span>
                التاريخ:{' '}
                {restorePreview.exportedAt
                  ? formatDateTimeArabic(restorePreview.exportedAt)
                  : 'غير محدد'}
              </span>
              <span>الحسابات: {restorePreview.summary.accountsCount}</span>
              <span>الجبايات: {restorePreview.summary.collectionsCount}</span>
              <span>المناطق: {restorePreview.summary.zonesCount}</span>
              <span className="text-[#059669]">
                الإجمالي: {formatIQD(restorePreview.summary.totalCollected)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleConfirmRestoreBackup}
              disabled={restoringBackup}
              className="min-h-[42px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            >
              {restoringBackup ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              <span>تأكيد الاستعادة الآن (بدون تكرار)</span>
            </button>
          </div>
        )}
      </section>

      <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Trash2 className="w-5 h-5 text-[#DC2626]" />
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                سلة الحذف (لحساب admin فقط)
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                العناصر هنا مستبعدة من جميع الإجماليات والكشوفات النشطة
              </p>
            </div>
          </div>

          {/* Section Switcher: الأشخاص | المبالغ */}
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start"
            role="tablist"
            aria-label="أقسام سلة الحذف"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'transaction'}
              onClick={() => setSection('transaction')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                section === 'transaction'
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Banknote className="w-4 h-4" />
              <span>المبالغ ({transactionItems.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'person'}
              onClick={() => setSection('person')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                section === 'person'
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <UsersRound className="w-4 h-4" />
              <span>الأشخاص ({personItems.length})</span>
            </button>
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <p className="text-center py-12 text-sm font-bold text-slate-500">
            {section === 'person'
              ? 'لا يوجد أشخاص في سلة الحذف حالياً.'
              : 'لا توجد مبالغ في سلة الحذف حالياً.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-base font-extrabold text-[#0F172A]">
                      {item.displayName}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-bold text-slate-600">
                      {getEntityLabel(item)}
                    </span>
                    {item.kind === 'transaction' && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-base font-extrabold text-[#DC2626] tabular-nums">
                          {formatIQD(item.amount)}
                        </span>
                      </>
                    )}
                  </div>

                  {item.subtitle && (
                    <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                      {item.subtitle}
                      {item.date ? ` · التاريخ: ${formatDateArabic(item.date)}` : ''}
                    </p>
                  )}

                  <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    حُذف في: {formatDateTimeArabic(item.deletedAt)} · بواسطة:{' '}
                    {item.deletedBy}
                  </p>

                  {item.deleteReason && (
                    <p className="text-xs font-bold text-[#92400E]">
                      السبب: {item.deleteReason}
                    </p>
                  )}
                </div>

                {/* Strictly TWO buttons per item: استرجاع | حذف نهائي */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={restoringId === item.id}
                    onClick={() => handleRestore(item)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {restoringId === item.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>استرجاع</span>
                  </button>

                  <button
                    type="button"
                    disabled={restoringId === item.id}
                    onClick={() => openPermanentDelete(item)}
                    className="min-h-[42px] px-3.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-extrabold flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف نهائي</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {permanentTarget && (
        <DeleteConfirmModal
          target={permanentTarget.modalTarget}
          onClose={() => setPermanentTarget(null)}
          onConfirm={handleConfirmPermanentDelete}
        />
      )}

      {/* Strict Modal: حذف جميع العمليات السابقة (تصفير نهائي) */}
      {showClearAllModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/65 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="حذف جميع العمليات السابقة وتصفير الحسابات المالية"
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl animate-slide-up">
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0" />
                <h3 className="text-base sm:text-lg font-extrabold text-[#991B1B]">
                  حذف جميع العمليات السابقة (تصفير نهائي)
                </h3>
              </div>
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setShowClearAllModal(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 space-y-2 text-xs font-bold text-[#7F1D1D] leading-relaxed">
                <p className="text-sm font-extrabold text-[#991B1B]">
                  تنبيه مهم قبل التصفير:
                </p>
                <p>
                  سيتم تنفيذ <strong>حذف جماعي لمرة واحدة (WriteBatch)</strong>{' '}
                  مقسّم تلقائياً بحد أقصى <strong>450 عملية لكل دفعة</strong>{' '}
                  لحذف: جميع سجلات الجباية والمبالغ والتسليمات والحسابات
                  الخارجية والبلاغات وسجل المراجعة، كل عناصر سلة الحذف، وجميع{' '}
                  <strong>الإشعارات والتنبيهات السابقة</strong>، مع مسح
                  الإشعارات المحلية/المقروءة والشارات (Badges) وIndexedDB والـ
                  cache.
                </p>
                <p className="text-[#065F46]">
                  ✓ ستبقى محفوظة دون تغيير: حسابات الدخول النشطة، المناطق
                  (المثنى الأولى / المثنى الثانية)، وسعر الـ 7,000 د.ع، ولقطات
                  الطوارئ الاحتياطية (backups).
                </p>
              </div>

              {/* Step 1: Mandatory Backup Download */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F172A]">
                    الخطوة 1 (إلزامية): تحميل نسخة احتياطية JSON
                  </span>
                  {backupDownloadedForClear && (
                    <span className="text-[11px] font-extrabold text-[#059669] flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      تم التحميل
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={exportingBackup || clearingAll}
                  onClick={() => downloadBackupJson(true)}
                  className={`w-full min-h-[46px] rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
                    backupDownloadedForClear
                      ? 'bg-[#10B981] hover:bg-[#059669] text-white'
                      : 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
                  }`}
                >
                  {exportingBackup ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {backupDownloadedForClear
                      ? 'إعادة تحميل النسخة الاحتياطية JSON'
                      : 'تحميل النسخة الاحتياطية JSON الآن'}
                  </span>
                </button>
              </div>

              {/* Step 2: Strict Written Confirmation */}
              <div className="space-y-2">
                <label
                  htmlFor="clear-all-confirm-input"
                  className="block text-xs font-extrabold text-[#0F172A]"
                >
                  الخطوة 2: اكتب عبارة{' '}
                  <span className="bg-red-100 text-[#991B1B] px-1.5 py-0.5 rounded">
                    حذف نهائي
                  </span>{' '}
                  أو{' '}
                  <span className="bg-red-100 text-[#991B1B] px-1.5 py-0.5 rounded font-mono">
                    RESET
                  </span>{' '}
                  للتأكيد:
                </label>
                <input
                  id="clear-all-confirm-input"
                  type="text"
                  disabled={clearingAll || Boolean(clearDone)}
                  value={clearConfirmText}
                  onChange={(e) => {
                    setClearConfirmText(e.target.value);
                    if (clearError) setClearError('');
                  }}
                  placeholder='اكتب "حذف نهائي" أو "RESET"'
                  className="w-full min-h-[48px] rounded-xl border border-red-300 bg-white px-4 text-sm font-extrabold text-[#0F172A] focus:border-[#DC2626] focus:outline-none disabled:opacity-60"
                />
              </div>

              {clearError && (
                <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-xs font-bold text-[#B91C1C]">
                  {clearError}
                </div>
              )}

              {clearProgress && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#0F172A]">
                    <span>{clearProgress.message}</span>
                    <span className="tabular-nums">{clearProgress.percent}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        clearDone ? 'bg-[#10B981]' : 'bg-[#DC2626]'
                      }`}
                      style={{ width: `${clearProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {clearDone && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-sm font-extrabold text-[#065F46]">
                    <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                    <span>
                      تم الحذف الجماعي الشامل بنجاح (
                      <span className="tabular-nums">
                        {clearDone.deletedCount}
                      </span>{' '}
                      سجل في{' '}
                      <span className="tabular-nums">
                        {clearDone.batchesCommitted || 1}
                      </span>{' '}
                      دفعة WriteBatch). الإجماليات وكشف النقص وعداد الإشعارات
                      الآن 0.
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-bold text-[#0F172A] tabular-nums">
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      الإشعارات: {clearDone.breakdown.notifications}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      التنبيهات: {clearDone.breakdown.alerts}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      الجبايات: {clearDone.breakdown.collections}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      التسليمات: {clearDone.breakdown.handovers}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      الخارجية: {clearDone.breakdown.externalExpenses}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      سجل المراجعة: {clearDone.breakdown.auditLogs}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      البلاغات: {clearDone.breakdown.reports}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      أشخاص السلة: {clearDone.breakdown.deletedAccounts}
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200/70 px-2.5 py-1.5">
                      إشعارات/شارات محلية:{' '}
                      {clearDone.breakdown.localNotificationsCleared}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                {!clearDone ? (
                  <button
                    type="button"
                    onClick={handleExecuteClearAll}
                    disabled={
                      clearingAll ||
                      !backupDownloadedForClear ||
                      !isConfirmWordValid
                    }
                    className="flex-1 min-h-[50px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-40"
                  >
                    {clearingAll ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري التصفير النهائي...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-4 h-4" />
                        <span>تأكيد حذف جميع العمليات السابقة</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowClearAllModal(false)}
                    className="flex-1 min-h-[50px] rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold"
                  >
                    تم — العودة إلى سلة الحذف
                  </button>
                )}

                {!clearDone && (
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={() => setShowClearAllModal(false)}
                    className="min-h-[50px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    إلغاء
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
