import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  RotateCcw,
  ShieldAlert,
  DatabaseBackup,
  MapPin,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Clock,
  Power,
  Eye,
  EyeOff,
} from 'lucide-react';
import type {
  Account,
  BackupExportPayload,
  BackupSnapshot,
  Zone,
} from '../../types';
import { canManageAccounts, DEFAULT_ZONES } from '../../types';
import {
  buildFullBackupPayload,
  createAutoSnapshot,
  deleteBackupSnapshot,
  deleteZone,
  factoryResetApp,
  parseAndValidateBackupPayload,
  restoreFromBackupPayload,
  restoreLatestSnapshot,
  saveZone,
  toggleZoneActive,
} from '../../services/dataService';
import { formatDateTimeArabic, formatIQD, todayISO } from '../../utils/format';

interface BackupResetManagerProps {
  currentUser: Account;
  zones: Zone[];
  backups: BackupSnapshot[];
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
  onSyncPulse: (state: 'sending' | 'synced') => void;
}

const KIND_LABELS: Record<BackupSnapshot['kind'], string> = {
  auto: 'لقطة تلقائية',
  manual: 'لقطة يدوية',
  pre_delete: 'قبل حذف نهائي',
  pre_restore: 'قبل استعادة',
  pre_reset: 'قبل إعادة الضبط',
};

export const BackupResetManager: React.FC<BackupResetManagerProps> = ({
  currentUser,
  zones,
  backups,
  onNotify,
  onSyncPulse,
}) => {
  // Strictly hidden and blocked for anyone except admin 07711370408
  if (!canManageAccounts(currentUser)) {
    return null;
  }

  // Zones management state
  const [newZoneName, setNewZoneName] = useState('');
  const [savingZone, setSavingZone] = useState(false);

  // Backup Export / Snapshot state
  const [exporting, setExporting] = useState(false);
  const [snapshotting, setSnapshotting] = useState(false);

  // Restore from JSON state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewPayload, setPreviewPayload] =
    useState<BackupExportPayload | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);

  // Emergency rollback confirm
  const [confirmRollbackLatest, setConfirmRollbackLatest] = useState(false);

  // Factory Reset state
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetProgress, setResetProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const [resetError, setResetError] = useState('');

  const displayZones = zones && zones.length > 0 ? zones : DEFAULT_ZONES;

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newZoneName.trim();
    if (!trimmed) {
      onNotify('يرجى إدخال اسم المنطقة أولاً.', 'warning');
      return;
    }
    if (displayZones.some((z) => z.name.trim() === trimmed)) {
      onNotify('هذه المنطقة مضافة بالفعل.', 'warning');
      return;
    }
    setSavingZone(true);
    onSyncPulse('sending');
    try {
      await saveZone({
        name: trimmed,
        active: true,
        sortOrder: displayZones.length + 1,
        actor: currentUser,
      });
      setNewZoneName('');
      onSyncPulse('synced');
      onNotify(`تمت إضافة المنطقة "${trimmed}" بنجاح.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذّر حفظ المنطقة.',
        'error'
      );
    } finally {
      setSavingZone(false);
    }
  };

  const handleToggleZone = async (zone: Zone) => {
    onSyncPulse('sending');
    try {
      await toggleZoneActive({
        zone,
        nextActive: zone.active === false,
        actor: currentUser,
      });
      onSyncPulse('synced');
      onNotify(
        zone.active === false
          ? `تم تفعيل منطقة "${zone.name}".`
          : `تم إخفاء منطقة "${zone.name}" مؤقتاً من الإدخال الجديد.`,
        'success'
      );
    } catch {
      onNotify('تعذّر تحديث حالة المنطقة.', 'error');
    }
  };

  const handleDeleteZone = async (zone: Zone) => {
    if (zone.id === 'zone_muthanna_1' || zone.id === 'zone_muthanna_2') {
      onNotify('يمكن إخفاء المناطق الافتراضية بدلاً من حذفها.', 'warning');
      return;
    }
    onSyncPulse('sending');
    try {
      await deleteZone({ zoneId: zone.id, actor: currentUser });
      onSyncPulse('synced');
      onNotify(`تم حذف منطقة "${zone.name}".`, 'success');
    } catch {
      onNotify('تعذّر حذف المنطقة.', 'error');
    }
  };

  const triggerJsonDownload = (payload: BackupExportPayload) => {
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `munjiz-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportJson = async () => {
    setExporting(true);
    onSyncPulse('sending');
    try {
      const payload = await buildFullBackupPayload({
        actor: currentUser,
        reason: 'تصدير نسخة احتياطية يدوية JSON',
      });
      triggerJsonDownload(payload);
      onSyncPulse('synced');
      onNotify('تم تحميل ملف النسخة الاحتياطية بنجاح.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذّر تصدير النسخة الاحتياطية.',
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCreateSnapshot = async () => {
    setSnapshotting(true);
    onSyncPulse('sending');
    try {
      await createAutoSnapshot({
        actor: currentUser,
        reason: `لقطة يدوية بتاريخ ${todayISO()}`,
        kind: 'manual',
      });
      onSyncPulse('synced');
      onNotify('تم حفظ لقطة احتياطية سريعة في قاعدة البيانات.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذّر حفظ اللقطة الاحتياطية.',
        'error'
      );
    } finally {
      setSnapshotting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError('');
    setPreviewPayload(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = parseAndValidateBackupPayload(text);
      setPreviewPayload(validated);
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'الملف غير صالح للاستعادة.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!previewPayload) return;
    setRestoring(true);
    setRestoreError('');
    onSyncPulse('sending');
    try {
      await restoreFromBackupPayload({
        payload: previewPayload,
        actor: currentUser,
        onProgress: setRestoreProgress,
      });
      onSyncPulse('synced');
      onNotify('تمت استعادة النسخة الاحتياطية بنجاح دون تكرار.', 'success');
      setPreviewPayload(null);
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'تعذّر استعادة النسخة الاحتياطية.'
      );
      onNotify('فشلت استعادة النسخة الاحتياطية.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleRestoreLatestSnapshot = async () => {
    setRestoring(true);
    setRestoreError('');
    onSyncPulse('sending');
    try {
      await restoreLatestSnapshot({
        backups,
        actor: currentUser,
        onProgress: setRestoreProgress,
      });
      setConfirmRollbackLatest(false);
      onSyncPulse('synced');
      onNotify('تم استرجاع آخر لقطة احتياطية بنجاح.', 'success');
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'تعذّر استرجاع آخر لقطة.'
      );
      onNotify('تعذّر استرجاع آخر لقطة احتياطية.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleDeleteSnapshot = async (bkpId: string) => {
    try {
      await deleteBackupSnapshot({ backupId: bkpId, actor: currentUser });
      onNotify('تم حذف اللقطة الاحتياطية.', 'success');
    } catch {
      onNotify('تعذّر حذف اللقطة.', 'error');
    }
  };

  const handleFactoryReset = async () => {
    if (resetConfirmText.trim() !== 'RESET') {
      setResetError('يرجى كتابة كلمة RESET بأحرف كبيرة للتأكيد.');
      return;
    }
    setResetting(true);
    setResetError('');
    setResetDone(false);
    onSyncPulse('sending');
    try {
      await factoryResetApp({
        actor: currentUser,
        onProgress: setResetProgress,
      });
      setResetDone(true);
      setResetConfirmText('');
      onSyncPulse('synced');
      onNotify('تمت إعادة ضبط المصنع بنجاح وعاد التطبيق فارغاً.', 'success');
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'تعذّر تنفيذ إعادة ضبط المصنع.'
      );
      onNotify('فشلت عملية إعادة ضبط المصنع.', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Zones Management ("المثنى الأولى" / "المثنى الثانية" + Custom) */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                إدارة المناطق السكنية
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                المناطق الجاهزة (المثنى الأولى، المثنى الثانية) مع إمكانية إضافة
                مناطق جديدة لتظهر مباشرة لدى الجباة والإدارة
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleAddZone} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newZoneName}
            onChange={(e) => setNewZoneName(e.target.value)}
            placeholder="أضف منطقة جديدة (مثال: حي النصر)"
            className="flex-1 min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingZone || !newZoneName.trim()}
            className="min-h-[48px] px-5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {savingZone ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>إضافة منطقة</span>
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayZones.map((z) => {
            const isDefault =
              z.id === 'zone_muthanna_1' || z.id === 'zone_muthanna_2';
            const isActive = z.active !== false;
            return (
              <div
                key={z.id}
                className={`rounded-2xl border p-4 flex items-center justify-between gap-2 ${
                  isActive
                    ? 'bg-slate-50 border-slate-200'
                    : 'bg-slate-100/60 border-dashed border-slate-300 opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#0F172A] truncate">
                    {z.name}
                  </p>
                  <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                    {isDefault ? 'منطقة افتراضية' : 'منطقة مضافة'} ·{' '}
                    {isActive ? 'مفعّلة' : 'مخفية'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleZone(z)}
                    className="w-9 h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-[#0F172A]"
                    title={isActive ? 'إخفاء مؤقت' : 'تفعيل'}
                    aria-label={isActive ? 'إخفاء مؤقت' : 'تفعيل'}
                  >
                    {isActive ? (
                      <EyeOff className="w-4 h-4 text-slate-600" />
                    ) : (
                      <Eye className="w-4 h-4 text-[#059669]" />
                    )}
                  </button>
                  {!isDefault && (
                    <button
                      type="button"
                      onClick={() => handleDeleteZone(z)}
                      className="w-9 h-9 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 flex items-center justify-center text-[#DC2626]"
                      title="حذف المنطقة"
                      aria-label="حذف المنطقة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Manual Export & Restore JSON */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                النسخ الاحتياطي والاستعادة (حصراً للمدير 07711370408)
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                تصدير كامل البيانات في ملف JSON مؤرّخ أو استعادتها بأمان دون
                تكرار السجلات
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              disabled={exporting}
              className="min-h-[46px] px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>تصدير نسخة احتياطية JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={restoring}
              className="min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs sm:text-sm font-extrabold flex items-center gap-2 disabled:opacity-60"
            >
              <Upload className="w-4 h-4" />
              <span>رفع ملف للاستعادة</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {restoreError && (
          <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-bold text-[#B91C1C]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{restoreError}</span>
          </div>
        )}

        {restoreProgress && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-[#065F46]">
              <span>{restoreProgress.message}</span>
              <span className="tabular-nums">{restoreProgress.percent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${restoreProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {previewPayload && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#92400E]">
                معاينة النسخة الاحتياطية قبل الاستعادة
              </h3>
              <button
                type="button"
                onClick={() => setPreviewPayload(null)}
                className="text-xs font-bold text-[#92400E] hover:underline"
              >
                إلغاء
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 tabular-nums">
              <div className="rounded-xl bg-white p-3 border border-amber-200">
                <p className="text-[11px] font-bold text-slate-500">
                  تاريخ النسخة
                </p>
                <p className="text-xs font-extrabold text-[#0F172A] mt-1">
                  {previewPayload.exportedAt
                    ? formatDateTimeArabic(previewPayload.exportedAt)
                    : 'غير محدد'}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 border border-amber-200">
                <p className="text-[11px] font-bold text-slate-500">
                  الحسابات
                </p>
                <p className="text-lg font-extrabold text-[#0F172A] mt-0.5">
                  {previewPayload.summary.accountsCount}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 border border-amber-200">
                <p className="text-[11px] font-bold text-slate-500">
                  سجلات الجباية
                </p>
                <p className="text-lg font-extrabold text-[#0F172A] mt-0.5">
                  {previewPayload.summary.collectionsCount}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 border border-amber-200">
                <p className="text-[11px] font-bold text-slate-500">
                  المناطق / سلة الحذف
                </p>
                <p className="text-base font-extrabold text-[#0F172A] mt-0.5">
                  {previewPayload.summary.zonesCount} /{' '}
                  {previewPayload.summary.trashCount}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 border border-amber-200 col-span-2 sm:col-span-1">
                <p className="text-[11px] font-bold text-slate-500">
                  إجمالي المبالغ
                </p>
                <p className="text-sm font-extrabold text-[#059669] mt-1">
                  {formatIQD(previewPayload.summary.totalCollected)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={restoring}
                className="min-h-[46px] px-5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold flex items-center gap-2 disabled:opacity-60"
              >
                {restoring ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                <span>تأكيد الاستعادة الآن (بدون تكرار)</span>
              </button>
              <p className="text-xs font-semibold text-[#92400E]">
                سيُحفظ تلقائياً لقطة أمان قبل البدء بالاستعادة.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 3. Auto-Snapshots (`backups` collection) */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/70 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                اللقطات الاحتياطية السريعة ({backups.length})
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                مجموعة مستقلة (backups) مستبعدة من الحذف العادي لحفظ لقطات قبل
                الحذف النهائي أو إعادة الضبط أو يومياً
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCreateSnapshot}
              disabled={snapshotting}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs sm:text-sm font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            >
              {snapshotting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <DatabaseBackup className="w-4 h-4" />
              )}
              <span>حفظ لقطة الآن</span>
            </button>
            {backups.length > 0 && !confirmRollbackLatest && (
              <button
                type="button"
                onClick={() => setConfirmRollbackLatest(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-extrabold flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>استرجاع آخر لقطة</span>
              </button>
            )}
          </div>
        </div>

        {confirmRollbackLatest && backups.length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[#92400E]">
                تأكيد استرجاع آخر لقطة طوارئ: {backups[0].reason}
              </p>
              <p className="text-xs font-semibold text-[#92400E] tabular-nums">
                {formatDateTimeArabic(backups[0].createdAt)} ·{' '}
                {backups[0].summary?.collectionsCount || 0} سجل جباية ·{' '}
                {formatIQD(backups[0].summary?.totalCollected || 0)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRestoreLatestSnapshot}
                disabled={restoring}
                className="min-h-[42px] px-4 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-extrabold"
              >
                نعم، استرجع الآن
              </button>
              <button
                type="button"
                onClick={() => setConfirmRollbackLatest(false)}
                className="min-h-[42px] px-3 rounded-xl border border-amber-300 bg-white text-xs font-bold text-[#92400E]"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {backups.length === 0 ? (
          <p className="text-center py-8 text-sm font-semibold text-slate-500">
            لا توجد لقطات محفوظة بعد. سيتم إنشاء لقطة يومية تلقائياً وعند
            العمليات الحساسة.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {backups.slice(0, 12).map((b) => (
              <div
                key={b.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#0F172A]">
                      {b.reason}
                    </span>
                    <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg">
                      {KIND_LABELS[b.kind] || b.kind}
                    </span>
                    {b.truncated && (
                      <span className="text-[11px] font-bold text-amber-700">
                        (مضغوطة)
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-500 tabular-nums">
                    {formatDateTimeArabic(b.createdAt)} ·{' '}
                    {b.summary?.accountsCount || 0} حساب ·{' '}
                    {b.summary?.collectionsCount || 0} جباية ·{' '}
                    {formatIQD(b.summary?.totalCollected || 0)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const parsed = parseAndValidateBackupPayload(
                          b.payloadJson
                        );
                        setPreviewPayload(parsed);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      } catch {
                        onNotify('تعذّر قراءة بيانات اللقطة.', 'error');
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A]"
                  >
                    معاينة واسترجاع
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSnapshot(b.id)}
                    className="min-h-[38px] w-9 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] flex items-center justify-center"
                    aria-label="حذف اللقطة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Factory Reset ("إعادة ضبط المصنع / Reset للتطبيق") */}
      <section className="bg-red-50/60 rounded-3xl p-5 sm:p-6 border-2 border-red-200 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#DC2626] text-white flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-[#991B1B]">
              إعادة ضبط المصنع (Reset للتطبيق بالكامل)
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-[#7F1D1D] leading-relaxed">
              تحذير شديد: سيقوم هذا الإجراء بحذف جميع السجلات والبيوت والحسابات
              (باستثناء حساب المدير الرئيسي 07711370408 لتتمكن من الدخول
              مجدداً) وسجلات الجباية والتسليم والمصاريف والبلاغات وسلة الحذف
              والإشعارات من قاعدة البيانات، مع مسح التخزين المحلي والذاكرة
              المؤقتة، ويعيد التطبيق فارغاً تماماً.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={exporting || resetting}
            className="min-h-[46px] px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>تحميل نسخة احتياطية قبل التصفير</span>
          </button>
          <span className="text-xs font-bold text-[#991B1B]">
            ننصح بشدة بتحميل نسخة JSON أولاً قبل المتابعة.
          </span>
        </div>

        {resetError && (
          <div className="rounded-xl bg-white border border-red-300 px-4 py-3 text-sm font-bold text-[#B91C1C]">
            {resetError}
          </div>
        )}

        {resetProgress && (
          <div className="rounded-2xl bg-white border border-red-200 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-[#991B1B]">
              <span>{resetProgress.message}</span>
              <span className="tabular-nums">{resetProgress.percent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-red-100 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  resetDone ? 'bg-[#10B981]' : 'bg-[#DC2626]'
                }`}
                style={{ width: `${resetProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {resetDone && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-extrabold text-[#065F46]">
            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
            <span>
              تمت إعادة ضبط المصنع بنجاح وعاد تطبيق مُنجز فارغاً وجاهزاً
              للبدء من جديد.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
          <div className="sm:col-span-7">
            <label
              htmlFor="factory-reset-confirm"
              className="block text-xs font-extrabold text-[#991B1B] mb-1.5"
            >
              للتأكيد، اكتب كلمة{' '}
              <span className="font-mono bg-red-100 px-1.5 py-0.5 rounded">
                RESET
              </span>{' '}
              بأحرف إنجليزية كبيرة:
            </label>
            <input
              id="factory-reset-confirm"
              type="text"
              value={resetConfirmText}
              onChange={(e) => {
                setResetConfirmText(e.target.value);
                if (resetError) setResetError('');
              }}
              placeholder="اكتب RESET هنا"
              dir="ltr"
              className="w-full min-h-[48px] rounded-xl border border-red-300 bg-white px-4 text-sm font-extrabold text-[#0F172A] tracking-widest focus:border-[#DC2626] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <button
              type="button"
              onClick={handleFactoryReset}
              disabled={resetting || resetConfirmText.trim() !== 'RESET'}
              className="w-full min-h-[48px] px-5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-45"
            >
              {resetting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التصفير...</span>
                </>
              ) : (
                <>
                  <Power className="w-4 h-4" />
                  <span>إعادة ضبط المصنع الآن</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
