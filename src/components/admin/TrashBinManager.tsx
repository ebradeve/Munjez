import React, { useMemo, useState } from 'react';
import { Trash2, RotateCcw, UsersRound, Banknote, Loader2, AlertTriangle } from 'lucide-react';
import type { Account, TrashItem } from '../../types';
import { canManageAccounts } from '../../types';
import {
  permanentlyDeleteTrashItemWithAudit,
  restoreTrashItemWithAudit,
} from '../../services/dataService';
import {
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
} from '../../utils/format';
import {
  DeleteConfirmModal,
  type DeleteModalTarget,
} from './DeleteConfirmModal';

interface TrashBinManagerProps {
  currentUser: Account;
  trashItems: TrashItem[];
  rulesPending?: boolean;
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
  rulesPending = false,
  onSyncPulse,
  onNotify,
}) => {
  const [section, setSection] = useState<'person' | 'transaction'>('transaction');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<{
    item: TrashItem;
    modalTarget: DeleteModalTarget;
  } | null>(null);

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

        {rulesPending && (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-bold text-[#92400E] leading-relaxed"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F59E0B]" />
            <span>
              سلة الحذف غير مفعّلة في قواعد Firestore الحية بعد؛ أضف صلاحية{' '}
              <code dir="ltr" className="px-1 rounded bg-amber-100/80">
                trash_items
              </code>{' '}
              وصلاحيات الحذف في Firebase Console لتفعيل الحفظ والاسترجاع المباشر.
            </span>
          </div>
        )}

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
    </div>
  );
};
