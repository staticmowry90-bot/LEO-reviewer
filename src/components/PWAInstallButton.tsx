import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 font-medium transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install Offline App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 font-medium transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-3.5 py-2 text-xs'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Offline App Guide'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192B] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="pwa-guide-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Install L.E.O reviewer for Offline Use
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  All 51 jurisdiction seed records and your local submissions are cached on this
                  device via Service Worker & IndexedDB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4 text-sm text-slate-700 dark:text-slate-300">
              {isIOS ? (
                <>
                  <p className="flex items-start gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">01.</span>
                    <span>
                      Tap the <strong className="inline-flex items-center gap-1 text-slate-950 dark:text-white">Share <Share className="w-3.5 h-3.5 inline" /></strong> button in Safari&apos;s toolbar.
                    </span>
                  </p>
                  <p className="flex items-start gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">02.</span>
                    <span>
                      Scroll down and select <strong className="text-slate-950 dark:text-white">Add to Home Screen</strong>.
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-start gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">01.</span>
                    <span>
                      In Chrome, Edge, or Brave, click the <strong className="text-slate-950 dark:text-white">Install App</strong> icon in the
                      browser address bar (or open browser menu → <em>Install L.E.O reviewer</em>).
                    </span>
                  </p>
                  <p className="flex items-start gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">02.</span>
                    <span>
                      Once installed, the full 50-state archive, ICE tracker, and CSV/JSON import
                      tools work without internet access.
                    </span>
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-medium text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-18 lg:bottom-4 left-4 z-40 flex items-center gap-2 rounded-md border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/90 px-3 py-2 text-xs font-medium text-amber-950 dark:text-amber-100 shadow-sm"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-800 dark:text-amber-300" />
      <span>Offline Mode — Local IndexedDB ledger & cached archive active.</span>
    </div>
  );
};
