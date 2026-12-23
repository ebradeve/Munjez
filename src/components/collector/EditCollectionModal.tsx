import React, { useState } from 'react';
import {
  X,
  User,
  Users,
  AlertTriangle,
  Save,
  Loader2,
  History,
} from 'lucide-react';
import type { Account, CollectionEntry, CollectionMode, Zone } from '../../types';
import { DEFAULT_ZONES, HOUSE_FEE_IQD } from '../../types';
import { formatIQD, normalizeDigits } from '../../utils/format';

interface EditCollectionModalProps {
  entry: CollectionEntry;
  otherCollectors: Account[];
  zones?: Zone[];
  onClose: () => void;
  onSave: (data: {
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
  }) => Promise<void>;
}

export const EditCollectionModal: React.FC<EditCollectionModalProps> = ({
  entry,
  otherCollectors,
  zones = DEFAULT_ZONES,
  onClose,
  onSave,
}) => {
  const activeZones = zones.filter((z) => z.active !== false);
  const availableZones = activeZones.length > 0 ? activeZones : DEFAULT_ZONES;
  const initialZone =
    availableZones.find(
      (z) => z.id === entry.zoneId || z.name === entry.zoneName
    ) || availableZones[0];

  const [housesInput, setHousesInput] = useState(String(entry.housesCount));
  const [actualInput, setActualInput] = useState(String(entry.actualAmount));
  const [mode, setMode] = useState<CollectionMode>(entry.collectionMode);
  const [partnerId, setPartnerId] = useState(entry.partnerId || '');
  const [selectedZoneId, setSelectedZoneId] = useState(
    entry.zoneId || initialZone?.id || ''
  );
  const [hasException, setHasException] = useState(entry.hasException);
  const [exceptionReason, setExceptionReason] = useState(entry.exceptionReason || '');
  const [citizenPhone, setCitizenPhone] = useState(entry.citizenPhone || '');
  const [citizenAddress, setCitizenAddress] = useState(entry.citizenAddress || '');
  const [editReason, setEditReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const housesCount = Math.max(
    0,
    Math.floor(Number(normalizeDigits(housesInput).replace(/\D/g, '')) || 0)
  );
  const expectedAmount = housesCount * HOUSE_FEE_IQD;
  const actualAmount = Math.max(
    0,
    Math.round(Number(normalizeDigits(actualInput).replace(/\D/g, '')) || 0)
  );
  const shortage = expectedAmount - actualAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (housesCount <= 0) {
      setError('يجب أن يكون عدد المنازل 1 على الأقل.');
      return;
    }

    let partner: Account | null = null;
    if (mode === 'pair') {
      partner = otherCollectors.find((c) => c.id === partnerId) || null;
      if (!partner) {
        setError('يرجى اختيار الزميل للجباية الثنائية.');
        return;
      }
    }

    const chosenZone =
      availableZones.find((z) => z.id === selectedZoneId) ||
      zones.find((z) => z.id === selectedZoneId);

    setSaving(true);
    try {
      await onSave({
        housesCount,
        actualAmount,
        collectionMode: mode,
        partner,
        hasException: hasException || shortage > 0,
        exceptionReason,
        citizenPhone,
        citizenAddress,
        zoneId: chosenZone?.id || selectedZoneId || '',
        zoneName: chosenZone?.name || entry.zoneName || '',
        editReason,
      });
    } catch {
      setError('تعذّر حفظ التعديل، يرجى المحاولة مرة أخرى.');
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تعديل إدخال الجباية"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-xl animate-slide-up">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-[#0F172A]">
              تعديل الإدخال
            </h3>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              تاريخ الجولة: {entry.date}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Immutable Audit Notice */}
          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-[#92400E]">
            <History className="w-5 h-5 shrink-0 mt-0.5 text-[#F59E0B]" />
            <p className="text-xs font-bold leading-relaxed">
              سيُعتمد الرقم الجديد فقط في جميع المجاميع، مع حفظ الرقم السابق (
              <span className="tabular-nums">
                {formatIQD(entry.actualAmount)}
              </span>{' '}
              / <span className="tabular-nums">{entry.housesCount}</span> منزل)
              تلقائياً في سجل المراجعة للإدارة.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-bold text-[#B91C1C]">
              {error}
            </div>
          )}

          {/* Houses & Actual */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-houses"
                className="block text-sm font-bold text-[#0F172A] mb-1.5"
              >
                عدد المنازل
              </label>
              <input
                id="edit-houses"
                type="text"
                inputMode="numeric"
                value={housesInput}
                onChange={(e) => setHousesInput(e.target.value)}
                className="w-full min-h-[50px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-lg font-extrabold text-[#0F172A] tabular-nums focus:border-[#0F172A] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-actual"
                className="block text-sm font-bold text-[#0F172A] mb-1.5"
              >
                المبلغ الفعلي (د.ع)
              </label>
              <input
                id="edit-actual"
                type="text"
                inputMode="numeric"
                value={actualInput}
                onChange={(e) => setActualInput(e.target.value)}
                className="w-full min-h-[50px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-lg font-extrabold text-[#0F172A] tabular-nums focus:border-[#0F172A] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-100 px-4 py-3">
            <span className="text-sm font-bold text-slate-600">
              المبلغ المتوقع الجديد ({housesCount} × 7,000)
            </span>
            <span className="text-base font-extrabold text-[#0F172A] tabular-nums">
              {formatIQD(expectedAmount)}
            </span>
          </div>

          {/* Zone Selector */}
          <div>
            <label
              htmlFor="edit-zone"
              className="block text-sm font-bold text-[#0F172A] mb-1.5"
            >
              المنطقة
            </label>
            <select
              id="edit-zone"
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(e.target.value)}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            >
              {availableZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>

          {shortage > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[#B91C1C]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#EF4444]" />
              <p className="text-xs font-bold leading-relaxed">
                تنبيه: هناك نقص بقيمة{' '}
                <span className="tabular-nums font-extrabold">
                  {formatIQD(shortage)}
                </span>{' '}
                عن المبلغ الأساسي.
              </p>
            </div>
          )}

          {/* Solo / Pair toggle */}
          <div>
            <p className="text-sm font-bold text-[#0F172A] mb-2">
              هل هذا المبلغ مع زميلك أم لوحدك؟
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode('solo');
                  setPartnerId('');
                }}
                className={`min-h-[48px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 border transition ${
                  mode === 'solo'
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <User className="w-4 h-4" />
                <span>لوحدي</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('pair')}
                className={`min-h-[48px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 border transition ${
                  mode === 'pair'
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>مع زميلي</span>
              </button>
            </div>

            {mode === 'pair' && (
              <div className="mt-3">
                <label
                  htmlFor="edit-partner"
                  className="block text-xs font-bold text-slate-600 mb-1.5"
                >
                  اختر الزميل المشارك
                </label>
                <select
                  id="edit-partner"
                  value={partnerId}
                  onChange={(e) => setPartnerId(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                >
                  <option value="">-- اختر الزميل --</option>
                  {otherCollectors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Edit Reason */}
          <div>
            <label
              htmlFor="edit-reason"
              className="block text-sm font-bold text-[#0F172A] mb-1.5"
            >
              سبب التعديل (يظهر في سجل المراجعة)
            </label>
            <input
              id="edit-reason"
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="مثال: تصحيح عدد المنازل أو تحديث نوع الجولة"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Exception Details */}
          <div className="border-t border-slate-200 pt-4">
            <label className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A] cursor-pointer">
              <input
                type="checkbox"
                checked={hasException || shortage > 0}
                onChange={(e) => setHasException(e.target.checked)}
                className="w-4 h-4 accent-[#0F172A]"
              />
              <span>إرفاق ملاحظة استثناء (اختياري)</span>
            </label>

            {(hasException || shortage > 0) && (
              <div className="mt-3 space-y-3">
                <input
                  type="text"
                  value={exceptionReason}
                  onChange={(e) => setExceptionReason(e.target.value)}
                  placeholder="سبب الاستثناء أو النقص"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-[#0F172A] focus:outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    value={citizenPhone}
                    onChange={(e) => setCitizenPhone(e.target.value)}
                    placeholder="هاتف المواطن (اختياري)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-right text-sm font-semibold tabular-nums focus:border-[#0F172A] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={citizenAddress}
                    onChange={(e) => setCitizenAddress(e.target.value)}
                    placeholder="العنوان (اختياري)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[52px] rounded-2xl bg-[#F59E0B] hover:bg-[#D97706] text-white font-extrabold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>جاري الحفظ...</span>
                </>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  <span>حفظ التعديل</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[52px] px-5 rounded-2xl border border-slate-300 bg-white text-slate-700 font-bold text-sm hover:bg-slate-50 transition"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
