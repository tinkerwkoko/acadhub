import { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  as?: 'div' | 'ol' | 'ul' | 'dl';
  className?: string;
  /** 'rise' fades the block up. 'stagger' does the same to each child in turn. 'none' only starts the drawing animations inside. */
  effect?: 'rise' | 'stagger' | 'none';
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
      { rootMargin: '0px 0px -12% 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const effectClass = effect === 'none' ? '' : `reveal-${effect}`;
  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={[className, effectClass, visible && 'is-visible'].filter(Boolean).join(' ')}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      // Keyboard focus must never land on something still hidden.
      onFocus={() => setVisible(true)}
    >
      {children}
    </Tag>
  );
}
