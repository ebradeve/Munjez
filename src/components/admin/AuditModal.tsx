import React from 'react';
import { X, History, ArrowLeft } from 'lucide-react';
import type { AuditLog, CollectionEntry } from '../../types';
import { formatDateArabic, formatDateTimeArabic, formatIQD } from '../../utils/format';

interface AuditModalProps {
  entry: CollectionEntry;
  logs: AuditLog[];
  onClose: () => void;
}

export const AuditModal: React.FC<AuditModalProps> = ({
  entry,
  logs,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/60 backdrop-blur-sm p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="سجل التعديلات والمقارنة"
    >
      <div className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-xl animate-slide-up">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[#F59E0B]" />
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                مقارنة التعديل وسجل المراجعة
              </h3>
              <p className="text-xs font-semibold text-slate-500">
                {entry.collectorName} · {formatDateArabic(entry.date)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Current Authoritative Value */}
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
            <p className="text-xs font-extrabold text-[#065F46] mb-1">
              القيمة المعتمدة حالياً في الحسابات
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-extrabold text-[#0F172A] tabular-nums">
              <span>{formatIQD(entry.actualAmount)}</span>
              <span className="text-emerald-300">·</span>
              <span>{entry.housesCount} منزل</span>
              <span className="text-emerald-300">·</span>
              <span>
                {entry.collectionMode === 'pair'
                  ? `مع زميله (${entry.partnerName})`
                  : 'لوحده'}
              </span>
            </div>
          </div>

          {logs.length === 0 ? (
            <p className="text-center py-6 text-sm font-semibold text-slate-500">
              لا توجد تعديلات سابقة مسجلة على هذه العملية.
            </p>
          ) : (
            <div className="space-y-4">
              {logs.map((log, index) => (
                <div
                  key={log.id}
                  className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#92400E]">
                      تعديل #{logs.length - index} · بواسطة {log.editorName}
                    </span>
                    <span className="font-semibold text-slate-500 tabular-nums">
                      {formatDateTimeArabic(log.editedAt)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-white border border-red-200 p-3">
                      <p className="font-bold text-[#DC2626] mb-1">
                        الرقم القديم (محفوظ للمراجعة)
                      </p>
                      <p className="text-base font-extrabold text-[#0F172A] tabular-nums line-through decoration-red-400">
                        {formatIQD(log.oldActualAmount)}
                      </p>
                      <p className="text-slate-600 font-semibold mt-0.5 tabular-nums">
                        {log.oldHousesCount} منزل ·{' '}
                        {log.oldCollectionMode === 'pair'
                          ? `مع ${log.oldPartnerName}`
                          : 'لوحده'}
                      </p>
                    </div>

                    <div className="rounded-xl bg-white border border-emerald-200 p-3">
                      <p className="font-bold text-[#059669] mb-1 flex items-center gap-1">
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>الرقم الجديد (المعتمد)</span>
                      </p>
                      <p className="text-base font-extrabold text-[#0F172A] tabular-nums">
                        {formatIQD(log.newActualAmount)}
                      </p>
                      <p className="text-slate-600 font-semibold mt-0.5 tabular-nums">
                        {log.newHousesCount} منزل ·{' '}
                        {log.newCollectionMode === 'pair'
                          ? `مع ${log.newPartnerName}`
                          : 'لوحده'}
                      </p>
                    </div>
                  </div>

                  {log.editReason && (
                    <p className="text-xs font-bold text-slate-700 pt-1">
                      سبب التعديل: {log.editReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-[#0F172A] text-white font-bold text-sm hover:bg-[#1E293B] transition-colors"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
