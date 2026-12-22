import React from 'react';
import {
  Wifi,
  WifiOff,
  Loader2,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import type { SyncState } from '../types';

interface SyncStatusBarProps {
  syncState: SyncState;
  pendingCount: number;
  dataMode: 'firebase' | 'demo';
  onRetryQueue?: () => void;
}

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({
  syncState,
  pendingCount,
  dataMode,
  onRetryQueue,
}) => {
  if (syncState === 'sending') {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309] whitespace-nowrap">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>جاري الإرسال...</span>
      </div>
    );
  }

  if (syncState === 'synced') {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>تم الإرسال بنجاح</span>
      </div>
    );
  }

  if (syncState === 'offline') {
    return (
      <div className="inline-flex items-center gap-2 text-xs font-bold text-[#DC2626] whitespace-nowrap">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>
          غير متصل
          {pendingCount > 0 ? ` · ${pendingCount} بانتظار الإرسال` : ''}
        </span>
      </div>
    );
  }

  if (pendingCount > 0) {
    return (
      <button
        type="button"
        onClick={onRetryQueue}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309] hover:text-[#92400E] underline underline-offset-2 whitespace-nowrap"
      >
        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
        <span>مزامنة {pendingCount} عمليات معلّقة</span>
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669] whitespace-nowrap">
      <Wifi className="w-3.5 h-3.5 shrink-0" />
      <span>
        {dataMode === 'firebase' ? 'متصل بالإنترنت' : 'متصل (وضع المعاينة المحلي)'}
      </span>
    </div>
  );
};
