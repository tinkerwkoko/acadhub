import { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  as?: 'div' | 'ol' | 'ul' | 'dl';
  className?: string;
  /** 'rise' lifts the block in, 'stagger' lifts each child in turn, 'side' swings the block in from the right. */
  effect?: 'rise' | 'stagger' | 'side';
  delayMs?: number;
}

/** Brings a block in the first time it scrolls into view. Without IntersectionObserver it simply shows. */
export function ScrollReveal({
  children,
  as: Tag = 'div',
  className = '',
  effect = 'rise',
  delayMs = 0
}: ScrollRevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Also show blocks already scrolled past, e.g. after a jump to the end of the page.
        if (entry && (entry.isIntersecting || entry.boundingClientRect.top < 0)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -18% 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={[className, `reveal-${effect}`, visible && 'is-visible'].filter(Boolean).join(' ')}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      // Keyboard focus must never land on something still hidden.
      onFocus={() => setVisible(true)}
    >
      {children}
    </Tag>
  );
}
