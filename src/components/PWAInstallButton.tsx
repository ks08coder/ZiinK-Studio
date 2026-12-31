import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'header' | 'menu' }> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'menu'
            ? 'w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left zk-hover text-xs font-medium'
            : 'hidden sm:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg zk-accent-btn text-xs font-medium whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'menu'
              ? 'w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left zk-hover text-xs'
              : 'hidden sm:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg border zk-border zk-card zk-hover text-xs font-medium whitespace-nowrap'
          }
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>Install iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={() => setShowIOSGuide(false)}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border zk-border zk-card p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm">Install on iPhone / iPad</h3>
                <button type="button" onClick={() => setShowIOSGuide(false)} className="p-1 rounded zk-hover">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs zk-muted leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Launch ZiinK Studio full-screen with offline access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg zk-accent-btn text-xs font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="no-print fixed bottom-4 left-4 z-[65] flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white/90" />
      <span>Offline Mode — Local notes & cache active</span>
    </div>
  );
};
