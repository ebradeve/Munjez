export function isSoundMuted(): boolean;
export function setSoundMuted(muted: boolean): void;
export function playNotificationChime(urgent?: boolean): void;
export function getDeviceNotificationSupport(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  isIOS: boolean;
  isStandalone: boolean;
  needsIOSHomeScreen: boolean;
};
export function requestDeviceNotifications(): Promise<{
  ok: boolean;
  reason: string;
  message: string;
}>;
export function showBrowserNotification(title: string, body: string): void;
