import React, { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  /** Optional stagger delay in milliseconds (applied via transitionDelay class map or timer). */
  delayMs?: 0 | 80 | 120 | 160 | 240 | 320;
  /** Set true for above-the-fold hero copy so it glides in immediately on mount. */
  immediate?: boolean;
}

const DELAY_CLASS_MAP: Record<number, string> = {
  0: '',
  80: 'delay-[80ms]',
  120: 'delay-[120ms]',
  160: 'delay-[160ms]',
  240: 'delay-[240ms]',
  320: 'delay-[320ms]',
};

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  delayMs = 0,
  immediate = false,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (immediate) {
      const raf = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -28px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [immediate]);

  return (
    <div
      ref={ref}
      className={`audiory-reveal ${visible ? 'is-visible' : ''} ${DELAY_CLASS_MAP[delayMs] || ''} ${className}`}
    >
      {children}
    </div>
  );
};
