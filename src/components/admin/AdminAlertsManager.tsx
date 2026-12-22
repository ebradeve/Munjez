import React, { useState } from 'react';
import {
  Send,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Loader2,
  BellRing,
  Clock,
} from 'lucide-react';
import type { Account, AdminAlert, AlertPriority } from '../../types';
import { deleteAdminAlert, sendAdminAlert } from '../../services/dataService';
import { formatDateTimeArabic } from '../../utils/format';

interface AdminAlertsManagerProps {
  admin: Account;
  collectors: Account[];
  alerts: AdminAlert[];
  onSyncPulse: (state: 'sending' | 'synced') => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export const AdminAlertsManager: React.FC<AdminAlertsManagerProps> = ({
  admin,
  collectors,
  alerts,
  onSyncPulse,
  onNotify,
}) => {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<AlertPriority>('normal');
  const [targetType, setTargetType] = useState<'all' | 'specific'>('all');
  const [targetCollectorId, setTargetCollectorId] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!title.trim()) {
      setFormError('يرجى كتابة عنوان التنبيه.');
      return;
    }
    if (!message.trim()) {
      setFormError('يرجى كتابة نص الرسالة.');
      return;
    }

    let targetCollector: Account | null = null;
    if (targetType === 'specific') {
      targetCollector = collectors.find((c) => c.id === targetCollectorId) || null;
      if (!targetCollector) {
        setFormError('يرجى اختيار الشخص المستهدف.');
        return;
      }
    }

    setSending(true);
    onSyncPulse('sending');
    try {
      await sendAdminAlert({
        title: title.trim(),
        message: message.trim(),
        priority,
        targetType,
        targetCollector,
        adminName: admin.name,
      });
      onSyncPulse('synced');
      onNotify(
        targetType === 'all'
          ? 'تم إرسال التنبيه إلى جميع الجباة بنجاح.'
          : `تم إرسال التنبيه إلى ${targetCollector?.name} بنجاح.`,
        'success'
      );
      setTitle('');
      setMessage('');
      setPriority('normal');
      setTargetType('all');
      setTargetCollectorId('');
    } catch {
      onNotify('تعذّر إرسال التنبيه، يرجى المحاولة مرة أخرى.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAdminAlert(id);
      setConfirmDeleteId(null);
      onNotify('تم حذف التنبيه.', 'success');
    } catch {
      onNotify('تعذّر حذف التنبيه.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Send Alert Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-4"
      >
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <BellRing className="w-5 h-5 text-[#F59E0B]" />
          <h2 className="text-base font-extrabold text-[#0F172A]">
            إرسال تنبيه للجباة
          </h2>
        </div>

        {formError && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
            {formError}
          </div>
        )}

        <div>
          <label
            htmlFor="alert-title"
            className="block text-xs font-bold text-[#0F172A] mb-1.5"
          >
            عنوان التنبيه
          </label>
          <input
            id="alert-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: موعد تسليم المبالغ اليوم"
            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold focus:border-[#0F172A] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="alert-message"
            className="block text-xs font-bold text-[#0F172A] mb-1.5"
          >
            نص الرسالة
          </label>
          <textarea
            id="alert-message"
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="اكتب التعليمات أو التنبيه الميداني بوضوح..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-[#0F172A] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <p className="text-xs font-bold text-[#0F172A] mb-1.5">مستوى الأهمية</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPriority('normal')}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition ${
                priority === 'normal'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              عادي
            </button>
            <button
              type="button"
              onClick={() => setPriority('urgent')}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                priority === 'urgent'
                  ? 'bg-[#EF4444] text-white border-[#EF4444]'
                  : 'bg-white text-[#DC2626] border-red-200 hover:bg-red-50'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>عاجل</span>
            </button>
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-[#0F172A] mb-1.5">المستلم</p>
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <button
              type="button"
              onClick={() => {
                setTargetType('all');
                setTargetCollectorId('');
              }}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition ${
                targetType === 'all'
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              جميع الجباة
            </button>
            <button
              type="button"
              onClick={() => setTargetType('specific')}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition ${
                targetType === 'specific'
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              شخص محدد
            </button>
          </div>

          {targetType === 'specific' && (
            <select
              value={targetCollectorId}
              onChange={(e) => setTargetCollectorId(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
            >
              <option value="">-- اختر الشخص --</option>
              {collectors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="submit"
          disabled={sending}
          className="w-full min-h-[52px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
        >
          {sending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span>إرسال التنبيه</span>
        </button>
      </form>

      {/* Sent Alerts + Read Acknowledgements */}
      <div className="lg:col-span-7 bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70">
        <div className="pb-3 border-b border-slate-100 mb-4 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#0F172A]">
            التنبيهات المرسلة وتأكيدات الاطلاع ({alerts.length})
          </h2>
        </div>

        {alerts.length === 0 ? (
          <p className="text-center py-12 text-sm font-semibold text-slate-500">
            لم يتم إرسال أي تنبيهات للجباة حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((al) => {
              const targetRecipients =
                al.targetType === 'all'
                  ? collectors
                  : collectors.filter((c) => c.id === al.targetCollectorId);
              const readIds = al.readByIds || [];
              const readCount = targetRecipients.filter((c) =>
                readIds.includes(c.id)
              ).length;

              return (
                <div key={al.id} className="py-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`text-xs font-extrabold ${
                            al.priority === 'urgent'
                              ? 'text-[#DC2626]'
                              : 'text-[#0F172A]'
                          }`}
                        >
                          {al.priority === 'urgent' ? 'عاجل' : 'عادي'}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-sm font-extrabold text-[#0F172A]">
                          {al.title}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-bold text-slate-500">
                          إلى: {al.targetCollectorName}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-700 leading-relaxed">
                        {al.message}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-400 tabular-nums">
                        أرسله {al.sentBy} · {formatDateTimeArabic(al.createdAt)}
                      </p>
                    </div>

                    {confirmDeleteId === al.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(al.id)}
                        className="shrink-0 min-h-[36px] px-3 rounded-lg bg-[#EF4444] text-white text-xs font-bold"
                      >
                        تأكيد الحذف
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(al.id)}
                        className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#DC2626] hover:bg-red-50"
                        aria-label="حذف التنبيه"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Who acknowledged reading */}
                  <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 space-y-1.5">
                    <p className="text-[11px] font-extrabold text-slate-600 tabular-nums">
                      حالة الاطلاع: {readCount} من {targetRecipients.length}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {targetRecipients.map((c) => {
                        const ackTime = al.readReceipts?.[c.id];
                        const hasRead = readIds.includes(c.id);
                        return (
                          <span
                            key={c.id}
                            className={`inline-flex items-center gap-1 font-bold ${
                              hasRead ? 'text-[#059669]' : 'text-slate-400'
                            }`}
                          >
                            {hasRead ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{c.name}</span>
                            {hasRead && ackTime && (
                              <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                                ({formatDateTimeArabic(ackTime)})
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
