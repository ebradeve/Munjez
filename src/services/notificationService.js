const MUTE_KEY = 'munjiz_notif_muted_v1';

export function isSoundMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

// Gentle synthesized notification chime using Web Audio API (no external audio asset needed)
export function playNotificationChime(urgent = false) {
  if (isSoundMuted()) return;
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq, startOffset, duration, gainPeak) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (urgent) {
      playTone(880, 0, 0.16, 0.09);
      playTone(1046, 0.18, 0.22, 0.09);
    } else {
      playTone(659.25, 0, 0.14, 0.06);
      playTone(783.99, 0.13, 0.2, 0.05);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Browser autoplay policy may block until first interaction
  }
}

export function getDeviceNotificationSupport() {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      isIOS: false,
      isStandalone: false,
      needsIOSHomeScreen: false,
    };
  }

  const ua = (window.navigator.userAgent || '').toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const supported = 'Notification' in window;
  const permission = supported ? window.Notification.permission : 'unsupported';

  return {
    supported,
    permission,
    isIOS,
    isStandalone,
    needsIOSHomeScreen: isIOS && !isStandalone,
  };
}

export async function requestDeviceNotifications() {
  const status = getDeviceNotificationSupport();

  if (status.needsIOSHomeScreen) {
    return {
      ok: false,
      reason: 'ios_install_required',
      message:
        'على أجهزة iPhone، يرجى تثبيت تطبيق "مُنجز" على الشاشة الرئيسية أولاً عبر زر المشاركة (Share) ← إضافة إلى الشاشة الرئيسية لتفعيل إشعارات الجهاز.',
    };
  }

  if (!status.supported) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'متصفحك الحالي لا يدعم إشعارات الجهاز المباشرة.',
    };
  }

  try {
    const result = await window.Notification.requestPermission();
    if (result === 'granted') {
      return {
        ok: true,
        reason: 'granted',
        message: 'تم تفعيل إشعارات الجهاز بنجاح.',
      };
    }
    return {
      ok: false,
      reason: result,
      message:
        result === 'denied'
          ? 'تم رفض صلاحية الإشعارات من إعدادات المتصفح. يمكنك تفعيلها من إعدادات الموقع.'
          : 'لم يتم تأكيد تفعيل الإشعارات.',
    };
  } catch {
    return {
      ok: false,
      reason: 'error',
      message: 'تعذّر طلب إذن إشعارات الجهاز.',
    };
  }
}

export function showBrowserNotification(title, body) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => {
          reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            dir: 'rtl',
            lang: 'ar',
          });
        })
        .catch(() => {
          // Fallback to window Notification
          new window.Notification(title, { body, icon: '/icon-192.png', dir: 'rtl' });
        });
    } else {
      new window.Notification(title, { body, icon: '/icon-192.png', dir: 'rtl' });
    }
  } catch {
    // ignore if restricted inside iframe
  }
}
