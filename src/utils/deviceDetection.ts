export type DeviceType = 'ios' | 'android' | 'tablet' | 'desktop';
export type OrientationType = 'portrait' | 'landscape';

function detectDeviceType(): DeviceType {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  const vpWidth = window.visualViewport?.width || window.innerWidth;
  const vpHeight = window.visualViewport?.height || window.innerHeight;
  const minDim = Math.min(vpWidth, vpHeight);
  const maxDim = Math.max(vpWidth, vpHeight);

  const isIPadOS =
    /iPad/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isAndroidTablet = isAndroid && (!/Mobile/i.test(ua) || minDim >= 600);

  if (isIPadOS) return 'tablet';
  if (isIPhoneOrIPod) return 'ios';
  if (isAndroidTablet) return 'tablet';
  if (isAndroid) return 'android';

  // Touch devices with tablet-sized viewports (e.g., Windows/ChromeOS tablets)
  if (maxTouchPoints > 1 && minDim >= 600 && maxDim <= 1400) {
    return 'tablet';
  }

  return 'desktop';
}

function detectOrientation(): OrientationType {
  if (typeof window === 'undefined') return 'portrait';
  const width = window.visualViewport?.width || window.innerWidth;
  const height = window.visualViewport?.height || window.innerHeight;
  return width > height ? 'landscape' : 'portrait';
}

export function applyDeviceAttributes(): {
  device: DeviceType;
  orientation: OrientationType;
} {
  const device = detectDeviceType();
  const orientation = detectOrientation();

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-device', device);
    document.documentElement.setAttribute('data-orientation', orientation);
  }

  return { device, orientation };
}

export function initDeviceDetection(): () => void {
  if (typeof window === 'undefined') return () => {};

  const update = () => {
    applyDeviceAttributes();
  };

  update();

  window.addEventListener('resize', update, { passive: true });
  window.addEventListener('orientationchange', update, { passive: true });
  window.visualViewport?.addEventListener('resize', update, { passive: true });

  return () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    window.visualViewport?.removeEventListener('resize', update);
  };
}
