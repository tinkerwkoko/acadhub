import { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  /** Text is never hidden while it waits: 'rise' only shifts it. 'none' leaves the block in place and only starts the drawing animations inside it. */
  effect?: 'rise' | 'none';
}

export function ScrollReveal({ children, className = '', delayMs = 0, effect = 'rise' }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const hidden = effect === 'rise' && !visible;
  return (
    <div
      ref={ref}
      className={`${className} ${visible ? 'is-visible' : ''}`.trim()}
      style={
        effect === 'rise'
          ? {
              transform: hidden ? 'translateY(24px)' : 'none',
              transition: `transform 600ms var(--ease-enter) ${delayMs}ms`
            }
          : undefined
      }
    >
      {children}
    </div>
  );
}
