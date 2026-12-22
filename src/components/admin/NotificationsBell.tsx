import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Volume2,
  VolumeX,
  CheckCheck,
  Smartphone,
  Banknote,
  FilePlus2,
  Pencil,
  MessageSquareWarning,
} from 'lucide-react';
import type { AppNotification, NotificationType } from '../../types';
import {
  getDeviceNotificationSupport,
  isSoundMuted,
  requestDeviceNotifications,
  setSoundMuted,
} from '../../services/notificationService';
import { formatDateTimeArabic } from '../../utils/format';

interface NotificationsBellProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigateByType: (type: NotificationType) => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export const NotificationsBell: React.FC<NotificationsBellProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onNavigateByType,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [deviceStatus, setDeviceStatus] = useState(() =>
    getDeviceNotificationSupport()
  );
  const wrapRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', onDocClick);
    }
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    onNotify(
      next ? 'تم كتم صوت التنبيهات.' : 'تم تفعيل صوت التنبيهات الخفيف.',
      'success'
    );
  };

  const handleEnableDevicePush = async () => {
    const res = await requestDeviceNotifications();
    setDeviceStatus(getDeviceNotificationSupport());
    onNotify(res.message, res.ok ? 'success' : 'warning');
  };

  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'handover':
        return <Banknote className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />;
      case 'collection_edit':
        return <Pencil className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />;
      case 'report':
        return (
          <MessageSquareWarning className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
        );
      case 'collection_add':
      default:
        return <FilePlus2 className="w-4 h-4 text-[#0F172A] shrink-0 mt-0.5" />;
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative w-11 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-[#0F172A] transition-colors shrink-0"
        aria-label="الإشعارات"
        aria-expanded={open}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#EF4444] text-white text-[11px] font-extrabold flex items-center justify-center tabular-nums shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-16 sm:top-[calc(100%+8px)] sm:w-[370px] max-h-[75vh] flex flex-col rounded-2xl bg-white shadow-xl border border-slate-200 z-50 overflow-hidden animate-slide-up"
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <h3 className="text-sm font-extrabold text-[#0F172A]">
              الإشعارات ({unreadCount} جديد)
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-200/70"
                title={muted ? 'تشغيل صوت التنبيه' : 'كتم صوت التنبيه'}
                aria-label={muted ? 'تشغيل صوت التنبيه' : 'كتم صوت التنبيه'}
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#EF4444]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#059669]" />
                )}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0F172A] flex items-center gap-1 whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>تحديد الكل كمقروء</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-slate-100 max-h-[360px]">
            {notifications.length === 0 ? (
              <p className="text-center py-10 text-xs font-semibold text-slate-500">
                لا توجد إشعارات بعد.
              </p>
            ) : (
              notifications.slice(0, 30).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.isRead) onMarkRead(n.id);
                    onNavigateByType(n.type);
                    setOpen(false);
                  }}
                  className={`w-full text-right px-4 py-3 flex items-start gap-3 transition-colors hover:bg-slate-50 ${
                    !n.isRead ? 'bg-emerald-50/45' : 'bg-white'
                  }`}
                >
                  {getIcon(n.type)}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#0F172A] truncate">
                        {n.title}
                      </span>
                      {!n.isRead && (
                        <span className="text-[10px] font-extrabold text-[#059669] shrink-0">
                          جديد
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-600 mt-0.5 leading-relaxed">
                      {n.message}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-400 mt-1 tabular-nums">
                      {formatDateTimeArabic(n.createdAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Optional Device Push Activation */}
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/80">
            <button
              type="button"
              onClick={handleEnableDevicePush}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-[#0F172A] flex items-center justify-center gap-2 transition-colors"
            >
              <Smartphone className="w-4 h-4 text-[#10B981]" />
              <span>
                {deviceStatus.permission === 'granted'
                  ? 'إشعارات الجهاز مفعّلة'
                  : 'تفعيل إشعارات الجهاز'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
