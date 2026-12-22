import type { CollectionEntry, PeriodFilter } from '../types';

export function formatIQD(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('en-US')} د.ع`;
}

export function formatNumber(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  return safe.toLocaleString('en-US');
}

export function todayISO(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateArabic(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTimeArabic(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('ar-IQ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeArabic(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleTimeString('ar-IQ', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isDateInPeriod(dateStr: string, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  if (!dateStr || typeof dateStr !== 'string') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const parts = dateStr.split('-');
  const target =
    parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date(dateStr);
  target.setHours(0, 0, 0, 0);

  if (Number.isNaN(target.getTime())) return false;
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  if (period === 'daily') return diffDays === 0;
  if (period === 'weekly') return diffDays >= 0 && diffDays < 7;
  if (period === 'monthly') return diffDays >= 0 && diffDays < 30;
  return true;
}

export function getPeriodLabel(period: PeriodFilter): string {
  switch (period) {
    case 'daily':
      return 'اليوم';
    case 'weekly':
      return 'آخر 7 أيام';
    case 'monthly':
      return 'آخر 30 يوماً';
    case 'all':
      return 'كل الفترات';
  }
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function normalizeDigits(input: string): string {
  // Convert Arabic-Indic / Persian digits to Western ASCII digits for easy mobile entry
  return input
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .trim();
}

export function detectPotentialDuplicatePairs(entries: CollectionEntry[]): Set<string> {
  const flagged = new Set<string>();
  const paired = entries.filter((e) => e.collectionMode === 'pair' && e.partnerId);

  for (let i = 0; i < paired.length; i++) {
    for (let j = i + 1; j < paired.length; j++) {
      const a = paired[i];
      const b = paired[j];
      const isSameDate = a.date === b.date;
      const isMirrorPair =
        a.collectorId === b.partnerId && a.partnerId === b.collectorId;
      if (isSameDate && isMirrorPair) {
        flagged.add(a.id);
        flagged.add(b.id);
      }
    }
  }
  return flagged;
}

export function sanitizeStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}
