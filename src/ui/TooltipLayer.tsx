import { useEffect, useRef, useState } from 'react';

interface Tip { text: string; x: number; y: number; below: boolean }

const SEL = '[data-tip], [title]';

/**
 * One glass tooltip for the whole app. Any element with a `title` (or `data-tip`) gets it
 * on hover and keyboard focus. Native titles are moved to data-tip so the browser's own
 * tooltip does not appear on top.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const target = useRef<Element | null>(null);

  useEffect(() => {
    const adopt = (el: Element) => {
      const t = el.getAttribute('title');
      if (t) {
        el.setAttribute('data-tip', t);
        el.removeAttribute('title');
        // Keep an accessible name for icon-only controls that relied on the title.
        if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t);
      }
      return el.getAttribute('data-tip');
    };
    const place = (el: Element, text: string) => {
      const r = el.getBoundingClientRect();
      const below = r.top < 56;
      setTip({ text, x: Math.min(Math.max(r.left + r.width / 2, 120), window.innerWidth - 120), y: below ? r.bottom + 10 : r.top - 10, below });
    };
    const show = (e: Event, delay: number) => {
      const el = (e.target as Element | null)?.closest?.(SEL);
      if (!el || el === target.current) return;
      const text = adopt(el);
      if (!text) return;
      target.current = el;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => place(el, text), delay);
    };
    const hide = (e?: Event) => {
      if (e && e.type === 'pointerout') {
        const to = (e as PointerEvent).relatedTarget as Node | null;
        if (to && target.current?.contains(to)) return;
      }
      clearTimeout(timer.current);
      target.current = null;
      setTip(null);
    };
    const onOver = (e: Event) => show(e, 380);
    const onFocus = (e: Event) => { if ((e.target as Element).matches?.(':focus-visible')) show(e, 0); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    const hideAll = () => hide();
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerout', hide, { passive: true });
    document.addEventListener('pointerdown', hideAll, { passive: true });
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hideAll);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hideAll, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', hide);
      document.removeEventListener('pointerdown', hideAll);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hideAll);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hideAll, { capture: true });
      clearTimeout(timer.current);
    };
  }, []);

  if (!tip) return null;
  return (
    <div role="tooltip" className={`glass-tip${tip.below ? ' below' : ''}`} style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  );
}
