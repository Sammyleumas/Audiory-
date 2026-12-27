import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#C8503B] dark:text-[#F07F68] font-semibold transition-colors hover:opacity-90 cursor-pointer ${
          compact ? 'px-3.5 py-2 text-xs' : 'w-full px-4 py-3 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install Audiory</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#C8503B] dark:text-[#F07F68] font-semibold transition-colors hover:opacity-90 cursor-pointer ${
            compact ? 'px-3.5 py-2 text-xs' : 'w-full px-4 py-3 text-sm'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Install on iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1E1B18] p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold">Install Audiory on iOS</h3>
                <button onClick={() => setShowIOSGuide(false)} className="p-1 text-[#6F675E] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari’s toolbar.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
                3. Open Audiory anytime for offline listening.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-2xl bg-[#DC624C] text-white text-sm font-semibold cursor-pointer"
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
