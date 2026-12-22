import React, { useState } from 'react';
import { Trash2, AlertTriangle, Loader2, X, ShieldAlert } from 'lucide-react';
import { formatDateArabic, formatIQD, formatNumber } from '../../utils/format';

export type DeleteModalTarget =
  | {
      kind: 'person';
      id: string;
      name: string;
      phone: string;
      roleLabel: string;
      linkedCollectionsCount: number;
      linkedCollectionsAmount: number;
      linkedHandoversCount: number;
      linkedHandoversAmount: number;
    }
  | {
      kind: 'amount';
      entity: 'collection' | 'handover' | 'expense';
      id: string;
      title: string;
      personName: string;
      amount: number;
      date: string;
      extraInfo?: string;
    }
  | {
      kind: 'permanent';
      id: string;
      itemKind: 'person' | 'transaction';
      displayName: string;
      subtitle: string;
      amount: number;
      date: string;
    };

interface DeleteConfirmModalProps {
  target: DeleteModalTarget;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  target,
  onClose,
  onConfirm,
}) => {
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isPerson = target.kind === 'person';
  const isPermanent = target.kind === 'permanent';
  const hasLinkedRecords =
    isPerson &&
    (target.linkedCollectionsCount > 0 || target.linkedHandoversCount > 0);

  const normalizedConfirm = confirmText.trim();
  const canConfirm = isPermanent
    ? normalizedConfirm === 'حذف نهائي'
    : isPerson
      ? normalizedConfirm === 'حذف' ||
        normalizedConfirm === target.name.trim()
      : true;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm || busy) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err || '');
      let detail = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.error === 'string') {
          detail = parsed.error;
        }
      } catch {
        // use raw text
      }
      const lower = detail.toLowerCase();
      if (
        lower.includes('permission-denied') ||
        lower.includes('insufficient permissions')
      ) {
        setErrorMsg(
          `تم رفض العملية من Firestore (permission-denied): يرجى نشر قواعد الحماية المحدّثة في Firebase Console (trash_items وصلاحية delete). (${detail})`
        );
      } else {
        setErrorMsg(detail || 'تعذّر إتمام العملية، يرجى المحاولة مرة أخرى.');
      }
      setBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4 pt-safe pb-safe bg-[#0F172A]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-slide-up"
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isPermanent
              ? 'border-red-200 bg-red-100/80'
              : 'border-red-100 bg-red-50/70'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-[#DC2626] flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="delete-modal-title"
                className="text-base font-extrabold text-[#991B1B]"
              >
                {isPermanent
                  ? 'تأكيد الحذف النهائي'
                  : isPerson
                    ? 'نقل شخص إلى سلة الحذف'
                    : 'نقل مبلغ إلى سلة الحذف'}
              </h2>
              <p className="text-[11px] font-bold text-[#B91C1C]">
                {isPermanent
                  ? 'لا يمكن التراجع عن هذا الإجراء بعد التنفيذ'
                  : 'يُستبعد فوراً من الحسابات ويمكن استرجاعه لاحقاً من سلة الحذف'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-white/80 shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto overscroll-contain">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs font-bold text-[#991B1B] leading-relaxed"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {target.kind === 'person' && (
            <>
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    اسم الشخص
                  </span>
                  <span className="font-extrabold text-[#0F172A]">
                    {target.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    الصلاحية
                  </span>
                  <span className="font-bold text-slate-700">
                    {target.roleLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    الهاتف
                  </span>
                  <span
                    dir="ltr"
                    className="font-bold text-slate-700 tabular-nums"
                  >
                    {target.phone}
                  </span>
                </div>
              </div>

              {hasLinkedRecords && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 flex items-start gap-2.5 text-[#92400E]">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#F59E0B]" />
                  <div className="text-xs font-bold leading-relaxed space-y-1">
                    <p>تحذير: لهذا الشخص سجلات مالية مرتبطة:</p>
                    <p className="tabular-nums">
                      • جبايات: {formatNumber(target.linkedCollectionsCount)} (
                      {formatIQD(target.linkedCollectionsAmount)})
                    </p>
                    <p className="tabular-nums">
                      • تسليمات: {formatNumber(target.linkedHandoversCount)} (
                      {formatIQD(target.linkedHandoversAmount)})
                    </p>
                    <p>
                      سيتم نقل الحساب إلى سلة الحذف مع بقاء سجلاته المالية حتى
                      تحذفها أو تسترجع الحساب.
                    </p>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="delete-confirm-input"
                  className="block text-xs font-extrabold text-[#0F172A] mb-1.5"
                >
                  للتأكيد، اكتب كلمة <span className="text-[#DC2626]">حذف</span>{' '}
                  أو اسم الشخص ({target.name})
                </label>
                <input
                  id="delete-confirm-input"
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="اكتب: حذف"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-[#0F172A] focus:border-[#DC2626] focus:bg-white focus:outline-none"
                  autoComplete="off"
                />
              </div>
            </>
          )}

          {target.kind === 'amount' && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">النوع</span>
                <span className="font-extrabold text-[#0F172A]">
                  {target.title}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">
                  اسم الشخص
                </span>
                <span className="font-extrabold text-[#0F172A]">
                  {target.personName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">المبلغ</span>
                <span className="text-base font-extrabold text-[#DC2626] tabular-nums">
                  {formatIQD(target.amount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">
                  التاريخ
                </span>
                <span className="font-bold text-slate-700 tabular-nums">
                  {formatDateArabic(target.date)}
                </span>
              </div>
              {target.extraInfo && (
                <p className="text-xs font-semibold text-slate-600 pt-1 border-t border-slate-200">
                  {target.extraInfo}
                </p>
              )}
            </div>
          )}

          {target.kind === 'permanent' && (
            <>
              <div className="rounded-2xl bg-red-50/70 border border-red-200 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    {target.itemKind === 'person' ? 'اسم الشخص' : 'البند'}
                  </span>
                  <span className="font-extrabold text-[#0F172A]">
                    {target.displayName}
                  </span>
                </div>
                {target.itemKind === 'transaction' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500">
                      المبلغ
                    </span>
                    <span className="font-extrabold text-[#DC2626] tabular-nums">
                      {formatIQD(target.amount)}
                    </span>
                  </div>
                )}
                {target.subtitle && (
                  <p className="text-xs font-semibold text-slate-600">
                    {target.subtitle}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="permanent-confirm-input"
                  className="block text-xs font-extrabold text-[#991B1B] mb-1.5"
                >
                  لتأكيد المسح النهائي من قاعدة البيانات، اكتب:{' '}
                  <span className="underline">حذف نهائي</span>
                </label>
                <input
                  id="permanent-confirm-input"
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="اكتب: حذف نهائي"
                  className="w-full min-h-[46px] rounded-xl border border-red-300 bg-red-50/30 px-3.5 text-sm font-bold text-[#0F172A] focus:border-[#DC2626] focus:bg-white focus:outline-none"
                  autoComplete="off"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="delete-reason-input"
              className="block text-xs font-bold text-[#0F172A] mb-1.5"
            >
              السبب (اختياري — يُحفظ في سجل المراجعة)
            </label>
            <input
              id="delete-reason-input"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: إدخال مكرر أو تصحيح إداري"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!canConfirm || busy}
              className="flex-1 min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-45"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التنفيذ...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {isPermanent
                      ? 'حذف نهائي'
                      : isPerson
                        ? 'نقل لسلة الحذف'
                        : 'نقل لسلة الحذف'}
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
