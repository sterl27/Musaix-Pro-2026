'use client';

import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from 'react';

type RevealProps = {
  children: ReactNode;
  as?: ElementType;
  className?: string;
  /** Seconds before it starts. */
  delay?: number;
  /** Pixels it travels in from. */
  x?: number;
  y?: number;
};

/** Fades and slides in the first time it scrolls into view. CSS turns the motion off for reduced-motion users. */
export function Reveal({ children, as: Tag = 'div', className, delay = 0, x = 0, y = 40 }: RevealProps) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const show = () => el.setAttribute('data-shown', 'true');
    if (typeof IntersectionObserver === 'undefined') {
      show();
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        show();
        io.disconnect();
      },
      { rootMargin: '0px 0px -80px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const style = { '--l3d-x': `${x}px`, '--l3d-y': `${y}px`, '--l3d-delay': `${delay}s` } as CSSProperties;
  return (
    <Tag ref={ref} className={['l3d-reveal', className].filter(Boolean).join(' ')} style={style}>
      {children}
    </Tag>
  );
}
