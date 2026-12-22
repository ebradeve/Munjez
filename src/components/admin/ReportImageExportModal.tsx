import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import {
  X,
  Download,
  Share2,
  Loader2,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type {
  Account,
  CollectionEntry,
  ExternalExpense,
  Handover,
} from '../../types';
import {
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
  formatNumber,
  isDateInPeriod,
  todayISO,
} from '../../utils/format';

export type ExportPeriod = 'daily' | 'weekly' | 'monthly';

interface ReportImageExportModalProps {
  adminName: string;
  initialPeriod: ExportPeriod;
  collectors: Account[];
  collections: CollectionEntry[];
  handovers: Handover[];
  externalExpenses: ExternalExpense[];
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

const PERIOD_LABELS: Record<ExportPeriod, string> = {
  daily: 'تقرير يومي (اليوم)',
  weekly: 'تقرير أسبوعي (آخر 7 أيام)',
  monthly: 'تقرير شهري (آخر 30 يوماً)',
};

const PERIOD_SHORT: Record<ExportPeriod, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  monthly: 'شهري',
};

function canBrowserShareFiles(sampleFile: File): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare({ files: [sampleFile] });
    } catch {
      return false;
    }
  }
  return true;
}

async function captureElementAsPngBlob(el: HTMLElement): Promise<Blob> {
  // Wait for custom web fonts so Arabic shaping is crisp
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // proceed anyway
    }
  }

  // Wait two frames for layout flush
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

  const fullWidth = Math.max(920, Math.ceil(el.scrollWidth));
  const fullHeight = Math.max(300, Math.ceil(el.scrollHeight));

  const commonOptions = {
    pixelRatio: 2,
    backgroundColor: '#FFFFFF',
    width: fullWidth,
    height: fullHeight,
    style: {
      overflow: 'visible',
      maxHeight: 'none',
      width: `${fullWidth}px`,
      height: `${fullHeight}px`,
      transform: 'none',
      position: 'static',
      left: '0',
      top: '0',
    },
    cacheBust: false,
  };

  try {
    const blob = await toBlob(el, commonOptions);
    if (blob) return blob;
  } catch (err) {
    console.warn('[Munjiz Export] Retrying capture with skipFonts:', err);
  }

  // Fallback without embedding external stylesheet fonts (prevents CORS font failure on Safari/Chrome)
  const fallbackBlob = await toBlob(el, {
    ...commonOptions,
    skipFonts: true,
  });

  if (!fallbackBlob) {
    throw new Error('تعذّر إنشاء صورة التقرير.');
  }

  return fallbackBlob;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const ReportImageExportModal: React.FC<ReportImageExportModalProps> = ({
  adminName,
  initialPeriod,
  collectors,
  collections,
  handovers,
  externalExpenses,
  onClose,
  onNotify,
}) => {
  const [selectedPeriod, setSelectedPeriod] =
    useState<ExportPeriod>(initialPeriod);
  const [generatedAt, setGeneratedAt] = useState(() =>
    new Date().toISOString()
  );
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [previewDone, setPreviewDone] = useState(false);

  const exportRef = useRef<HTMLDivElement | null>(null);

  const shareSupported = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return typeof navigator.share === 'function';
  }, []);

  useEffect(() => {
    setPreviewDone(false);
    setErrorMsg('');
    setGeneratedAt(new Date().toISOString());
  }, [selectedPeriod]);

  // Period-filtered real data (strictly zero fake/demo entries)
  const periodCollections = useMemo(
    () =>
      collections
        .filter((c) => isDateInPeriod(c.date, selectedPeriod))
        .sort((a, b) =>
          String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        ),
    [collections, selectedPeriod]
  );

  const periodHandovers = useMemo(
    () =>
      handovers
        .filter((h) => isDateInPeriod(h.date, selectedPeriod))
        .sort((a, b) =>
          String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
        ),
    [handovers, selectedPeriod]
  );

  const periodExpenses = useMemo(
    () =>
      externalExpenses
        .filter((e) => isDateInPeriod(e.date, selectedPeriod))
        .sort((a, b) =>
          String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        ),
    [externalExpenses, selectedPeriod]
  );

  const totals = useMemo(() => {
    const totalCollected = periodCollections.reduce(
      (s, c) => s + (c.actualAmount || 0),
      0
    );
    const totalExpected = periodCollections.reduce(
      (s, c) => s + (c.expectedAmount || 0),
      0
    );
    const totalHouses = periodCollections.reduce(
      (s, c) => s + (c.housesCount || 0),
      0
    );
    const totalShortage = periodCollections.reduce(
      (s, c) => s + (c.shortageAmount > 0 ? c.shortageAmount : 0),
      0
    );
    const totalHandedOver = periodHandovers.reduce(
      (s, h) => s + (h.amount || 0),
      0
    );
    const totalExpenses = periodExpenses.reduce(
      (s, e) => s + (e.amount || 0),
      0
    );

    return {
      totalCollected,
      totalExpected,
      totalHouses,
      totalShortage,
      totalHandedOver,
      remainingWithCollectors: totalCollected - totalHandedOver,
      totalExpenses,
      netAfterExpenses: totalHandedOver - totalExpenses,
    };
  }, [periodCollections, periodHandovers, periodExpenses]);

  const collectorRows = useMemo(() => {
    return collectors.map((collector) => {
      const submitted = periodCollections.filter(
        (c) => c.collectorId === collector.id
      );
      const solo = submitted.filter((c) => c.collectionMode === 'solo');
      const pairSubmitted = submitted.filter(
        (c) => c.collectionMode === 'pair'
      );
      const pairPartner = periodCollections.filter(
        (c) => c.collectionMode === 'pair' && c.partnerId === collector.id
      );
      const totalSubmittedAmount = submitted.reduce(
        (s, c) => s + (c.actualAmount || 0),
        0
      );
      const totalHandedOver = periodHandovers
        .filter((h) => h.collectorId === collector.id)
        .reduce((s, h) => s + (h.amount || 0), 0);

      return {
        id: collector.id,
        name: collector.name,
        soloRounds: solo.length,
        soloAmount: solo.reduce((s, c) => s + (c.actualAmount || 0), 0),
        pairSubmittedRounds: pairSubmitted.length,
        pairSubmittedAmount: pairSubmitted.reduce(
          (s, c) => s + (c.actualAmount || 0),
          0
        ),
        pairPartnerRounds: pairPartner.length,
        totalSubmittedAmount,
        totalHandedOver,
        remaining: totalSubmittedAmount - totalHandedOver,
      };
    });
  }, [collectors, periodCollections, periodHandovers]);

  const fileName = `munjiz-report-${selectedPeriod}-${todayISO()}.png`;

  const handleExport = async (action: 'download' | 'share') => {
    if (!exportRef.current) return;
    setErrorMsg('');
    setBusyAction(action);

    const ts = new Date().toISOString();
    setGeneratedAt(ts);

    try {
      const blob = await captureElementAsPngBlob(exportRef.current);

      if (action === 'share') {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (canBrowserShareFiles(file)) {
          try {
            await navigator.share({
              files: [file],
              title: `مُنجز - ${PERIOD_LABELS[selectedPeriod]}`,
              text: `تقرير الحسابات (${PERIOD_SHORT[selectedPeriod]}) من نظام مُنجز`,
            });
            setPreviewDone(true);
            onNotify('تم فتح مشاركة صورة التقرير بنجاح.', 'success');
            return;
          } catch (shareErr) {
            if (
              shareErr instanceof Error &&
              shareErr.name === 'AbortError'
            ) {
              return;
            }
            // Fall through to direct download if browser rejects file share
          }
        }
        downloadBlob(blob, fileName);
        setPreviewDone(true);
        onNotify(
          'تم تنزيل صورة التقرير (المشاركة المباشرة غير مدعومة على هذا المتصفح).',
          'warning'
        );
        return;
      }

      downloadBlob(blob, fileName);
      setPreviewDone(true);
      onNotify('تم حفظ صورة التقرير كاملة بنجاح.', 'success');
    } catch (err) {
      console.error('[Munjiz Export] Failed to export report image:', err);
      const msg = 'تعذّر حفظ صورة التقرير، يرجى المحاولة مرة أخرى.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe pt-safe bg-[#0F172A]/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-image-title"
    >
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-slide-up">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="export-image-title"
                className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate"
              >
                حفظ صورة للتقرير
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                صورة كاملة عالية الدقة بدون قص لجميع الصفوف والإجماليات
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
            aria-label="إغلاق النافذة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[75dvh] overflow-y-auto overscroll-contain">
          {/* Quick Period Selector */}
          <div>
            <p className="text-xs font-extrabold text-[#0F172A] mb-2">
              اختر نطاق التقرير
            </p>
            <div
              className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100 rounded-2xl"
              role="tablist"
              aria-label="نطاق صورة التقرير"
            >
              {(['daily', 'weekly', 'monthly'] as ExportPeriod[]).map((p) => {
                const active = selectedPeriod === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedPeriod(p)}
                    className={`min-h-[44px] rounded-xl text-sm font-extrabold transition ${
                      active
                        ? 'bg-[#0F172A] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {PERIOD_SHORT[p]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Real Numbers Snapshot */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>{PERIOD_LABELS[selectedPeriod]}</span>
              <span className="tabular-nums">
                {periodCollections.length} جولة · {periodHandovers.length}{' '}
                تسليم
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                <p className="text-[11px] font-bold text-slate-500">
                  إجمالي المحصّل
                </p>
                <p className="text-base font-extrabold text-[#10B981] mt-0.5">
                  {formatIQD(totals.totalCollected)}
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                <p className="text-[11px] font-bold text-slate-500">
                  المسلّم للإدارة
                </p>
                <p className="text-base font-extrabold text-[#0F172A] mt-0.5">
                  {formatIQD(totals.totalHandedOver)}
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                <p className="text-[11px] font-bold text-slate-500">
                  المتبقي بذمة الجباة
                </p>
                <p className="text-base font-extrabold text-[#D97706] mt-0.5">
                  {formatIQD(totals.remainingWithCollectors)}
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                <p className="text-[11px] font-bold text-slate-500">
                  الصافي بعد الخارجية
                </p>
                <p className="text-base font-extrabold text-[#059669] mt-0.5">
                  {formatIQD(totals.netAfterExpenses)}
                </p>
              </div>
            </div>

            {periodCollections.length === 0 &&
              periodHandovers.length === 0 &&
              periodExpenses.length === 0 && (
                <p className="text-xs font-bold text-slate-500 text-center pt-1">
                  لا توجد حركات مسجلة ضمن هذه الفترة — سيتم تصدير التقرير بقيم
                  صفرية واضحة.
                </p>
              )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {previewDone && !errorMsg && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-[#065F46]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم تجهيز صورة التقرير بنجاح ({fileName}).</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleExport('download')}
              className="min-h-[50px] px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {busyAction === 'download' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>تنزيل PNG</span>
            </button>

            {shareSupported && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleExport('share')}
                className="min-h-[50px] px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {busyAction === 'share' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
                <span>مشاركة الصورة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Off-Screen Full Export Template (no scroll, no overflow:hidden, no max-height, pure white) */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-12000px',
          top: 0,
          zIndex: -1,
          pointerEvents: 'none',
          backgroundColor: '#FFFFFF',
          overflow: 'visible',
          maxHeight: 'none',
        }}
      >
        <div
          ref={exportRef}
          dir="rtl"
          style={{
            width: '920px',
            backgroundColor: '#FFFFFF',
            color: '#0F172A',
            fontFamily: '"Cairo", "Tajawal", system-ui, sans-serif',
            padding: '32px',
            boxSizing: 'border-box',
            overflow: 'visible',
            maxHeight: 'none',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '3px solid #0F172A',
              paddingBottom: '18px',
              marginBottom: '22px',
            }}
          >
            <div>
              <div
                style={{
                  fontSize: '26px',
                  fontWeight: 800,
                  color: '#0F172A',
                  lineHeight: 1.25,
                }}
              >
                مُنجز — تقرير الحسابات والجباية
              </div>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#475569',
                  marginTop: '6px',
                }}
              >
                {PERIOD_LABELS[selectedPeriod]} · أُعدّ بواسطة: {adminName}
              </div>
            </div>
            <div style={{ textAlign: 'left', fontSize: '12px', color: '#475569' }}>
              <div style={{ fontWeight: 700 }}>تاريخ الإصدار</div>
              <div
                style={{
                  fontWeight: 800,
                  color: '#0F172A',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatDateTimeArabic(generatedAt)}
              </div>
            </div>
          </div>

          {/* KPI Summary Grid */}
          <div style={{ marginBottom: '22px' }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '10px',
              }}
            >
              1. الملخص المالي العام
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#F1F5F9' }}>
                  <th style={thStyle}>المحصّل المعتمد</th>
                  <th style={thStyle}>المسلّم للإدارة</th>
                  <th style={thStyle}>المتبقي بذمة الجباة</th>
                  <th style={thStyle}>المنازل</th>
                  <th style={thStyle}>الفروقات / النقص</th>
                  <th style={thStyle}>الحسابات الخارجية</th>
                  <th style={thStyle}>الصافي بعد الخصم</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  <td style={{ ...tdStyle, color: '#059669' }}>
                    {formatIQD(totals.totalCollected)}
                  </td>
                  <td style={tdStyle}>{formatIQD(totals.totalHandedOver)}</td>
                  <td
                    style={{
                      ...tdStyle,
                      color:
                        totals.remainingWithCollectors > 0
                          ? '#D97706'
                          : '#059669',
                    }}
                  >
                    {formatIQD(totals.remainingWithCollectors)}
                  </td>
                  <td style={tdStyle}>{formatNumber(totals.totalHouses)}</td>
                  <td
                    style={{
                      ...tdStyle,
                      color: totals.totalShortage > 0 ? '#DC2626' : '#0F172A',
                    }}
                  >
                    {formatIQD(totals.totalShortage)}
                  </td>
                  <td style={{ ...tdStyle, color: '#DC2626' }}>
                    {formatIQD(totals.totalExpenses)}
                  </td>
                  <td style={{ ...tdStyle, color: '#0F172A', backgroundColor: '#ECFDF5' }}>
                    {formatIQD(totals.netAfterExpenses)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Collectors Breakdown */}
          <div style={{ marginBottom: '22px' }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '10px',
              }}
            >
              2. أداء الأشخاص ({collectorRows.length})
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#F1F5F9' }}>
                  <th style={thStyle}>اسم الشخص</th>
                  <th style={thStyle}>فردي (لوحده)</th>
                  <th style={thStyle}>ثنائي (مُرسَل)</th>
                  <th style={thStyle}>مشاركة كزميل</th>
                  <th style={thStyle}>إجمالي المحصّل</th>
                  <th style={thStyle}>المسلّم</th>
                  <th style={thStyle}>المتبقي بذمته</th>
                </tr>
              </thead>
              <tbody>
                {collectorRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      style={{
                        ...tdStyle,
                        textAlign: 'center',
                        color: '#64748B',
                      }}
                    >
                      لا توجد حسابات مسجّلة ضمن هذا التصنيف (0)
                    </td>
                  </tr>
                ) : (
                  collectorRows.map((row) => (
                    <tr
                      key={row.id}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      <td style={{ ...tdStyle, fontWeight: 800 }}>
                        {row.name}
                      </td>
                      <td style={tdStyle}>
                        {row.soloRounds} ({formatIQD(row.soloAmount)})
                      </td>
                      <td style={tdStyle}>
                        {row.pairSubmittedRounds} (
                        {formatIQD(row.pairSubmittedAmount)})
                      </td>
                      <td style={tdStyle}>{row.pairPartnerRounds} جولة</td>
                      <td style={{ ...tdStyle, fontWeight: 800, color: '#059669' }}>
                        {formatIQD(row.totalSubmittedAmount)}
                      </td>
                      <td style={tdStyle}>
                        {formatIQD(row.totalHandedOver)}
                      </td>
                      <td
                        style={{
                          ...tdStyle,
                          fontWeight: 800,
                          color: row.remaining > 0 ? '#D97706' : '#059669',
                        }}
                      >
                        {formatIQD(row.remaining)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Detailed Collections */}
          <div style={{ marginBottom: '22px' }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '10px',
              }}
            >
              3. سجل الجباية التفصيلي ({periodCollections.length})
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '11px',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#F1F5F9' }}>
                  <th style={thStyle}>التاريخ</th>
                  <th style={thStyle}>اسم الشخص</th>
                  <th style={thStyle}>نوع الجباية</th>
                  <th style={thStyle}>المنازل</th>
                  <th style={thStyle}>المتوقع</th>
                  <th style={thStyle}>المستلم</th>
                  <th style={thStyle}>النقص</th>
                  <th style={thStyle}>ملاحظات / الحالة</th>
                </tr>
              </thead>
              <tbody>
                {periodCollections.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      style={{
                        ...tdStyle,
                        textAlign: 'center',
                        color: '#64748B',
                      }}
                    >
                      لا توجد حركات جباية ضمن هذه الفترة (0)
                    </td>
                  </tr>
                ) : (
                  periodCollections.map((c) => (
                    <tr
                      key={c.id}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      <td style={tdStyle}>{formatDateArabic(c.date)}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>
                        {c.collectorName}
                      </td>
                      <td style={tdStyle}>
                        {c.collectionMode === 'pair'
                          ? `مع زميله (${c.partnerName})`
                          : 'لوحده'}
                      </td>
                      <td style={tdStyle}>{formatNumber(c.housesCount)}</td>
                      <td style={tdStyle}>{formatIQD(c.expectedAmount)}</td>
                      <td style={{ ...tdStyle, fontWeight: 800, color: '#059669' }}>
                        {formatIQD(c.actualAmount)}
                      </td>
                      <td
                        style={{
                          ...tdStyle,
                          color: c.shortageAmount > 0 ? '#DC2626' : '#64748B',
                          fontWeight: c.shortageAmount > 0 ? 700 : 400,
                        }}
                      >
                        {c.shortageAmount > 0
                          ? formatIQD(c.shortageAmount)
                          : '0 د.ع'}
                      </td>
                      <td style={tdStyle}>
                        {[
                          c.isEdited ? `معدّل (${c.editCount})` : 'أصلية',
                          c.exceptionReason || '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr
                  style={{
                    backgroundColor: '#F8FAFC',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <td colSpan={3} style={tdStyle}>
                    الإجمالي
                  </td>
                  <td style={tdStyle}>{formatNumber(totals.totalHouses)}</td>
                  <td style={tdStyle}>{formatIQD(totals.totalExpected)}</td>
                  <td style={{ ...tdStyle, color: '#059669' }}>
                    {formatIQD(totals.totalCollected)}
                  </td>
                  <td style={{ ...tdStyle, color: totals.totalShortage > 0 ? '#DC2626' : '#0F172A' }}>
                    {formatIQD(totals.totalShortage)}
                  </td>
                  <td style={tdStyle}>—</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Handovers */}
          <div style={{ marginBottom: '22px' }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '10px',
              }}
            >
              4. تسليمات المبالغ للإدارة ({periodHandovers.length})
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '11px',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#F1F5F9' }}>
                  <th style={thStyle}>التاريخ والوقت</th>
                  <th style={thStyle}>اسم الشخص</th>
                  <th style={thStyle}>المبلغ المسلّم</th>
                  <th style={thStyle}>الملاحظة</th>
                  <th style={thStyle}>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {periodHandovers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{
                        ...tdStyle,
                        textAlign: 'center',
                        color: '#64748B',
                      }}
                    >
                      لا توجد تسليمات ضمن هذه الفترة (0)
                    </td>
                  </tr>
                ) : (
                  periodHandovers.map((h) => (
                    <tr
                      key={h.id}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      <td style={tdStyle}>
                        {formatDateTimeArabic(h.submittedAt)}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>
                        {h.collectorName}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 800 }}>
                        {formatIQD(h.amount)}
                      </td>
                      <td style={tdStyle}>{h.note}</td>
                      <td style={tdStyle}>
                        {h.status === 'confirmed'
                          ? `مؤكد (${h.confirmedBy || 'الإدارة'})`
                          : 'قيد المراجعة'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr
                  style={{
                    backgroundColor: '#F8FAFC',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <td colSpan={2} style={tdStyle}>
                    إجمالي المبالغ المسلّمة
                  </td>
                  <td colSpan={3} style={tdStyle}>
                    {formatIQD(totals.totalHandedOver)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* External Expenses */}
          <div style={{ marginBottom: '20px' }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '10px',
              }}
            >
              5. الحسابات الخارجية والملاحظات ({periodExpenses.length})
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '11px',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#F1F5F9' }}>
                  <th style={thStyle}>التاريخ</th>
                  <th style={thStyle}>الوصف</th>
                  <th style={thStyle}>المبلغ</th>
                  <th style={thStyle}>ملاحظات</th>
                  <th style={thStyle}>أضافه</th>
                </tr>
              </thead>
              <tbody>
                {periodExpenses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{
                        ...tdStyle,
                        textAlign: 'center',
                        color: '#64748B',
                      }}
                    >
                      لا توجد حسابات خارجية ضمن هذه الفترة (0)
                    </td>
                  </tr>
                ) : (
                  periodExpenses.map((e) => (
                    <tr
                      key={e.id}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      <td style={tdStyle}>{formatDateArabic(e.date)}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>
                        {e.description}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 800, color: '#DC2626' }}>
                        {formatIQD(e.amount)}
                      </td>
                      <td style={tdStyle}>{e.notes || '—'}</td>
                      <td style={tdStyle}>{e.createdBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr
                  style={{
                    backgroundColor: '#F8FAFC',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <td colSpan={2} style={tdStyle}>
                    إجمالي الحسابات الخارجية
                  </td>
                  <td colSpan={3} style={{ ...tdStyle, color: '#DC2626' }}>
                    {formatIQD(totals.totalExpenses)}
                  </td>
                </tr>
                <tr
                  style={{
                    backgroundColor: '#ECFDF5',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <td colSpan={2} style={tdStyle}>
                    الصافي بعد خصم الخارجية (المسلّم - الخارجية)
                  </td>
                  <td colSpan={3} style={{ ...tdStyle, color: '#065F46' }}>
                    {formatIQD(totals.netAfterExpenses)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Footer */}
          <div
            style={{
              borderTop: '1px solid #CBD5E1',
              paddingTop: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 700,
              color: '#64748B',
            }}
          >
            <span>نظام مُنجز لإدارة الجباية</span>
            <span>نهاية التقرير — جميع الأرقام والصفوف كاملة</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const thStyle: React.CSSProperties = {
  border: '1px solid #CBD5E1',
  padding: '8px 10px',
  textAlign: 'right',
  fontWeight: 800,
  color: '#0F172A',
  whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
  border: '1px solid #CBD5E1',
  padding: '7px 10px',
  textAlign: 'right',
  color: '#1E293B',
  verticalAlign: 'top',
};
