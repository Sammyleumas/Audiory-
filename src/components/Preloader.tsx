import React, { useEffect, useState } from 'react';
import { Headphones } from 'lucide-react';

interface PreloaderProps {
  /** Set true once initial app/auth state is ready to reveal. */
  ready: boolean;
  /** Minimum ms to let the entrance animation play smoothly. */
  minDurationMs?: number;
}

const WAVE_BARS = [
  { heightClass: 'h-4', delayClass: '[animation-delay:0ms]' },
  { heightClass: 'h-7', delayClass: '[animation-delay:140ms]' },
  { heightClass: 'h-9', delayClass: '[animation-delay:280ms]' },
  { heightClass: 'h-6', delayClass: '[animation-delay:420ms]' },
  { heightClass: 'h-4', delayClass: '[animation-delay:560ms]' },
];

export const Preloader: React.FC<PreloaderProps> = ({ ready, minDurationMs = 10000 }) => {
  const [minElapsed, setMinElapsed] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [unmounted, setUnmounted] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), minDurationMs);
    return () => window.clearTimeout(timer);
  }, [minDurationMs]);

  useEffect(() => {
    if (!ready || !minElapsed) return;
    setFadingOut(true);
    const removeTimer = window.setTimeout(() => setUnmounted(true), 520);
    return () => window.clearTimeout(removeTimer);
  }, [ready, minElapsed]);

  if (unmounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Audiory"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#FAF6F1] dark:bg-[#141210] text-[#1E1B18] dark:text-[#F5F0EA] transition-all duration-500 ease-out ${
        fadingOut ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient soft radial warmth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[28rem] h-[28rem] rounded-full bg-[radial-gradient(circle,rgba(220,98,76,0.14)_0%,rgba(250,246,241,0)_70%)] dark:bg-[radial-gradient(circle,rgba(240,127,104,0.14)_0%,rgba(20,18,16,0)_70%)]"
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        {/* Breathing emblem with expanding coral acoustic halos */}
        <div className="relative flex items-center justify-center w-28 h-28 mb-7">
          <span
            aria-hidden="true"
            className="audiory-halo absolute inset-3 rounded-[28px] border border-[#DC624C]/45 dark:border-[#F07F68]/45"
          />
          <span
            aria-hidden="true"
            className="audiory-halo-delayed absolute inset-3 rounded-[28px] border border-[#DC624C]/35 dark:border-[#F07F68]/35"
          />
          <div className="audiory-breathe relative w-20 h-20 rounded-[24px] bg-[#DC624C] dark:bg-[#E06D56] text-white flex items-center justify-center shadow-[0_18px_40px_-14px_rgba(220,98,76,0.65)]">
            <Headphones className="w-9 h-9" strokeWidth={1.9} />
          </div>
        </div>

        {/* Display wordmark */}
        <h1 className="audiory-rise font-display text-4xl sm:text-[2.75rem] font-semibold tracking-tight text-[#1E1B18] dark:text-[#F5F0EA]">
          Audiory
        </h1>

        {/* Subtle animated soundwave bars */}
        <div
          aria-hidden="true"
          className="audiory-rise-delayed mt-5 flex items-end justify-center gap-1.5 h-9"
        >
          {WAVE_BARS.map((bar, idx) => (
            <span
              key={idx}
              className={`audiory-wave-bar w-1.5 rounded-full bg-[#DC624C] dark:bg-[#F07F68] ${bar.heightClass} ${bar.delayClass}`}
            />
          ))}
        </div>

        {/* Quiet status copy */}
        <p className="audiory-rise-delayed mt-5 text-xs sm:text-sm text-[#6F675E] dark:text-[#A89F95] tracking-wide">
          Preparing your personal library
        </p>

        {/* Minimal hairline progress meter */}
        <div className="audiory-rise-delayed mt-5 w-44 h-1 rounded-full bg-[#E9E0D5] dark:bg-[#2A2520] overflow-hidden">
          <div
            className={`h-full w-full rounded-full bg-[#DC624C] dark:bg-[#F07F68] transition-transform duration-300 ${
              fadingOut ? 'scale-x-100 origin-left' : 'audiory-progress-track'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
