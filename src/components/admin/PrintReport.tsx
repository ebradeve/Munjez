import React from 'react';
import type {
  Account,
  AuditLog,
  CollectionEntry,
  ExternalExpense,
  FieldReport,
  Handover,
  PeriodFilter,
} from '../../types';
import {
  formatDateArabic,
  formatDateTimeArabic,
  formatIQD,
  formatNumber,
  getPeriodLabel,
} from '../../utils/format';
import { BrandMark } from '../BrandMark';

interface CollectorSummary {
  collector: Account;
  soloRounds: number;
  soloAmount: number;
  pairSubmittedRounds: number;
  pairSubmittedAmount: number;
  pairPartnerRounds: number;
  totalSubmittedAmount: number;
  totalHandedOver: number;
  remaining: number;
}

interface PrintReportProps {
  adminName: string;
  period: PeriodFilter;
  generatedAt: string;
  kpis: {
    totalCollected: number;
    totalHandedOver: number;
    remainingWithCollectors: number;
    totalHouses: number;
    totalShortage: number;
    totalExpenses: number;
    netAfterExpenses: number;
  };
  collectorSummaries: CollectorSummary[];
  collections: CollectionEntry[];
  handovers: Handover[];
  reports: FieldReport[];
  auditLogs: AuditLog[];
  externalExpenses: ExternalExpense[];
}

export const PrintReport: React.FC<PrintReportProps> = ({
  adminName,
  period,
  generatedAt,
  kpis,
  collectorSummaries,
  collections,
  handovers,
  reports,
  auditLogs,
  externalExpenses,
}) => {
  const exceptions = collections.filter(
    (c) => c.shortageAmount > 0 || c.hasException || c.exceptionReason
  );

  return (
    <div dir="rtl" className="print-only bg-white text-[#0F172A] space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b-2 border-[#0F172A]">
        <div className="flex items-center gap-3">
          <BrandMark size="md" showText={false} />
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A]">
              مُنجز - التقرير المالي والميداني
            </h1>
            <p className="text-xs font-bold text-slate-600 mt-0.5">
              الفترة: {getPeriodLabel(period)} · أُعدّ بواسطة: {adminName}
            </p>
          </div>
        </div>
        <div className="text-left text-xs font-semibold text-slate-600 tabular-nums">
          <p>تاريخ الطباعة:</p>
          <p className="font-bold text-[#0F172A]">
            {formatDateTimeArabic(generatedAt)}
          </p>
        </div>
      </div>

      {/* KPI Summary Table */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">1. الملخص المالي العام</h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">إجمالي المحصّل المعتمد</th>
              <th className="text-right font-bold">المسلّم للإدارة</th>
              <th className="text-right font-bold">المتبقي بذمة الجباة</th>
              <th className="text-right font-bold">إجمالي المنازل</th>
              <th className="text-right font-bold">إجمالي الفروقات</th>
              <th className="text-right font-bold">الحسابات الخارجية</th>
              <th className="text-right font-bold">الصافي بعد الخصم</th>
            </tr>
          </thead>
          <tbody>
            <tr className="font-extrabold tabular-nums">
              <td>{formatIQD(kpis.totalCollected)}</td>
              <td>{formatIQD(kpis.totalHandedOver)}</td>
              <td>{formatIQD(kpis.remainingWithCollectors)}</td>
              <td>{formatNumber(kpis.totalHouses)}</td>
              <td>{formatIQD(kpis.totalShortage)}</td>
              <td>{formatIQD(kpis.totalExpenses)}</td>
              <td>{formatIQD(kpis.netAfterExpenses)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Collectors Performance */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">
          2. ملخص أداء الجباة (بدون تكرار السجلات المشتركة)
        </h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">اسم الشخص</th>
              <th className="text-right font-bold">جولات فردية</th>
              <th className="text-right font-bold">جولات ثنائية (مُرسَلة)</th>
              <th className="text-right font-bold">مشاركة كزميل</th>
              <th className="text-right font-bold">إجمالي المحصّل</th>
              <th className="text-right font-bold">المسلّم للإدارة</th>
              <th className="text-right font-bold">المتبقي بذمته</th>
            </tr>
          </thead>
          <tbody>
            {collectorSummaries.map((s) => (
              <tr key={s.collector.id} className="tabular-nums">
                <td className="font-bold">{s.collector.name}</td>
                <td>
                  {s.soloRounds} ({formatIQD(s.soloAmount)})
                </td>
                <td>
                  {s.pairSubmittedRounds} ({formatIQD(s.pairSubmittedAmount)})
                </td>
                <td>{s.pairPartnerRounds} جولة</td>
                <td className="font-bold">{formatIQD(s.totalSubmittedAmount)}</td>
                <td>{formatIQD(s.totalHandedOver)}</td>
                <td className="font-bold">{formatIQD(s.remaining)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Detailed Collections */}
      <section>
        <h2 className="text-sm font-extrabold mb-2">
          3. سجل الجباية التفصيلي ({collections.length} عملية)
        </h2>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">التاريخ</th>
              <th className="text-right font-bold">اسم الشخص</th>
              <th className="text-right font-bold">النوع</th>
              <th className="text-right font-bold">المنازل</th>
              <th className="text-right font-bold">المتوقع</th>
              <th className="text-right font-bold">المستلم</th>
              <th className="text-right font-bold">النقص</th>
              <th className="text-right font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {collections.map((c) => (
              <tr key={c.id} className="tabular-nums">
                <td>{formatDateArabic(c.date)}</td>
                <td className="font-bold">{c.collectorName}</td>
                <td>
                  {c.collectionMode === 'pair'
                    ? `مع زميله (${c.partnerName})`
                    : 'لوحده'}
                </td>
                <td>{c.housesCount}</td>
                <td>{formatIQD(c.expectedAmount)}</td>
                <td className="font-bold">{formatIQD(c.actualAmount)}</td>
                <td>{c.shortageAmount > 0 ? formatIQD(c.shortageAmount) : '—'}</td>
                <td>{c.isEdited ? `تم التعديل (${c.editCount})` : 'أصلية'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Cash Handovers */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">
          4. تسليمات المبالغ للإدارة وملاحظاتها ({handovers.length})
        </h2>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">التاريخ والوقت</th>
              <th className="text-right font-bold">اسم الشخص</th>
              <th className="text-right font-bold">المبلغ المسلّم</th>
              <th className="text-right font-bold">الملاحظة (المستلم / المكان)</th>
              <th className="text-right font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {handovers.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center text-slate-500">
                  لا توجد تسليمات ضمن هذه الفترة
                </td>
              </tr>
            ) : (
              handovers.map((h) => (
                <tr key={h.id} className="tabular-nums">
                  <td>{formatDateTimeArabic(h.submittedAt)}</td>
                  <td className="font-bold">{h.collectorName}</td>
                  <td className="font-bold">{formatIQD(h.amount)}</td>
                  <td>{h.note}</td>
                  <td>
                    {h.status === 'confirmed'
                      ? `مؤكد (${h.confirmedBy || 'الإدارة'})`
                      : 'بانتظار التأكيد'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Exceptions & Shortages */}
      {exceptions.length > 0 && (
        <section className="print-break-inside-avoid">
          <h2 className="text-sm font-extrabold mb-2">
            5. الاستثناءات والفروقات ({exceptions.length})
          </h2>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="text-right font-bold">التاريخ</th>
                <th className="text-right font-bold">اسم الشخص</th>
                <th className="text-right font-bold">قيمة النقص</th>
                <th className="text-right font-bold">السبب</th>
                <th className="text-right font-bold">هاتف المواطن / العنوان</th>
              </tr>
            </thead>
            <tbody>
              {exceptions.map((c) => (
                <tr key={c.id} className="tabular-nums">
                  <td>{formatDateArabic(c.date)}</td>
                  <td className="font-bold">{c.collectorName}</td>
                  <td>{c.shortageAmount > 0 ? formatIQD(c.shortageAmount) : '—'}</td>
                  <td>{c.exceptionReason || '—'}</td>
                  <td>
                    {[c.citizenPhone, c.citizenAddress].filter(Boolean).join(' - ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Field Reports */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">
          6. بلاغات الحالات الميدانية ({reports.length})
        </h2>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">التاريخ</th>
              <th className="text-right font-bold">اسم الشخص</th>
              <th className="text-right font-bold">نص البلاغ</th>
            </tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr>
                <td colSpan={3} className="text-center text-slate-500">
                  لا توجد بلاغات ضمن هذه الفترة
                </td>
              </tr>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <td className="tabular-nums">{formatDateTimeArabic(r.createdAt)}</td>
                  <td className="font-bold">{r.collectorName}</td>
                  <td>{r.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Audit Log */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">
          7. سجل التعديلات المحمي ({auditLogs.length})
        </h2>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">وقت التعديل</th>
              <th className="text-right font-bold">اسم الشخص</th>
              <th className="text-right font-bold">القديم</th>
              <th className="text-right font-bold">الجديد (المعتمد)</th>
              <th className="text-right font-bold">سبب التعديل</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center text-slate-500">
                  لا توجد تعديلات مسجلة
                </td>
              </tr>
            ) : (
              auditLogs.map((l) => (
                <tr key={l.id} className="tabular-nums">
                  <td>{formatDateTimeArabic(l.editedAt)}</td>
                  <td className="font-bold">{l.editorName}</td>
                  <td>
                    {formatIQD(l.oldActualAmount)} ({l.oldHousesCount} منزل)
                  </td>
                  <td className="font-bold">
                    {formatIQD(l.newActualAmount)} ({l.newHousesCount} منزل)
                  </td>
                  <td>{l.editReason || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Confidential External Expenses */}
      <section className="print-break-inside-avoid">
        <h2 className="text-sm font-extrabold mb-2">
          8. الحسابات الخارجية والملاحظات الإدارية ({externalExpenses.length})
        </h2>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="text-right font-bold">التاريخ</th>
              <th className="text-right font-bold">الوصف</th>
              <th className="text-right font-bold">المبلغ</th>
              <th className="text-right font-bold">ملاحظات</th>
              <th className="text-right font-bold">أضافه</th>
            </tr>
          </thead>
          <tbody>
            {externalExpenses.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center text-slate-500">
                  لا توجد حسابات خارجية مسجلة ضمن هذه الفترة
                </td>
              </tr>
            ) : (
              externalExpenses.map((e) => (
                <tr key={e.id} className="tabular-nums">
                  <td>{formatDateArabic(e.date)}</td>
                  <td className="font-bold">{e.description}</td>
                  <td className="font-bold">{formatIQD(e.amount)}</td>
                  <td>{e.notes || '—'}</td>
                  <td>{e.createdBy}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-extrabold tabular-nums">
              <td colSpan={2}>إجمالي الحسابات الخارجية</td>
              <td colSpan={3}>{formatIQD(kpis.totalExpenses)}</td>
            </tr>
            <tr className="bg-slate-50 font-extrabold tabular-nums">
              <td colSpan={2}>صافي المبلغ المتبقي بعد الخصم (المسلّم - الخارجية)</td>
              <td colSpan={3}>{formatIQD(kpis.netAfterExpenses)}</td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
};
