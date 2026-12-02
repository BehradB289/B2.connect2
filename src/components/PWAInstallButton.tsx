import React, { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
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

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex items-center gap-1.5 rounded-lg border border-[#D4A373]/30 bg-[#D4A373]/12 px-3 py-1.5 text-xs font-medium text-[#F5EBE0] transition-colors hover:bg-[#D4A373]/25 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[#D4A373]" />
        <span>{compact ? 'نصب اپ' : 'نصب اپلیکیشن b2کانکت'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="flex items-center gap-1.5 rounded-lg border border-[#D4A373]/20 bg-[#261B16]/70 px-3 py-1.5 text-xs font-medium text-[#B8A69B] transition-colors hover:border-[#D4A373]/40 hover:text-[#F5EBE0] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[#D4A373]" />
        <span>{compact ? 'نصب PWA' : 'نصب روی گوشی / دسکتاپ'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="mocha-glass w-full max-w-sm rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#D4A373]/15 pb-3">
              <h3 className="text-sm font-semibold text-[#F5EBE0]">نصب اپلیکیشن b2کانکت (PWA)</h3>
              <button
                type="button"
                aria-label="بستن راهنمای نصب"
                onClick={() => setShowGuide(false)}
                className="rounded p-1 text-[#B8A69B] hover:text-[#F5EBE0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs leading-6 text-[#B8A69B]">
              {isIOS ? (
                <>
                  <p>۱. در نوار پایین مرورگر Safari روی دکمه اشتراک‌گذاری (Share) بزنید.</p>
                  <p>۲. گزینه Add to Home Screen را انتخاب کنید تا b2کانکت به صفحه اصلی اضافه شود.</p>
                </>
              ) : (
                <>
                  <p>۱. از منوی مرورگر Chrome یا Edge گزینه Install App یا Add to Home Screen را انتخاب کنید.</p>
                  <p>۲. پس از نصب، کلاس آنلاین در حالت تمام‌صفحه بدون نوار آدرس اجرا می‌شود.</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg bg-[#D4A373] py-2 text-xs font-semibold text-[#140E0B] hover:bg-[#C68B59]"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#E09F3E]/40 bg-[#261B16] px-3 py-2 text-xs font-medium text-[#F5EBE0] shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#E09F3E]" />
      <span>اتصال اینترنت قطع شد — در حال تلاش برای اتصال مجدد</span>
    </div>
  );
};
