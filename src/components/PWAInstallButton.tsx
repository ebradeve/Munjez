import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallButtonProps {
  variant?: 'default' | 'sidebar' | 'subtle';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'default',
}) => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (isInstalled) return null;
  if (!deferredPrompt && !isIOS) return null;

  const btnClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 text-white px-4 py-2.5 text-sm font-bold transition-colors whitespace-nowrap min-h-[44px]'
      : variant === 'subtle'
        ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] px-4 py-2.5 text-sm font-bold transition-colors whitespace-nowrap min-h-[44px]'
        : 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white px-4 py-2.5 text-sm font-bold transition-colors whitespace-nowrap min-h-[44px]';

  return (
    <>
      <button type="button" onClick={handleInstall} className={btnClasses}>
        <Download className="w-4 h-4 shrink-0" />
        <span>تثبيت تطبيق مُنجز</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="طريقة التثبيت على iPhone"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-[#0F172A]">
                تثبيت مُنجز على iPhone
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 mb-4 leading-relaxed">
              لإضافة التطبيق على الشاشة الرئيسية وفتحه بملء الشاشة بدون شريط
              المتصفح:
            </p>
            <ol className="space-y-3 text-sm font-semibold text-[#0F172A] mb-6">
              <li className="flex items-center gap-3 p-3 rounded-xl bg-slate-50">
                <Share className="w-5 h-5 text-[#10B981] shrink-0" />
                <span>
                  1. اضغط على زر <strong>مشاركة (Share)</strong> أسفل متصفح
                  Safari.
                </span>
              </li>
              <li className="flex items-center gap-3 p-3 rounded-xl bg-slate-50">
                <PlusSquare className="w-5 h-5 text-[#10B981] shrink-0" />
                <span>
                  2. اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#0F172A] text-white font-bold text-sm hover:bg-[#1E293B] transition-colors"
            >
              حسناً، فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
