import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersIcon } from './icons';
import type { MotionPref, ThemePref } from '../lib/theme';

export type GlassPref = 'clear' | 'frosted';

interface Props {
  theme: ThemePref;
  onTheme: (t: ThemePref, origin?: { x: number; y: number }) => void;
  motion: MotionPref;
  onMotion: (m: MotionPref) => void;
  glass: GlassPref;
  onGlass: (g: GlassPref) => void;
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T, el: HTMLElement) => void }) {
  const id = useId();
  const idx = options.findIndex(([v]) => v === value);
  return (
    <div className="seg-field">
      <span id={id} className="seg-label">{label}</span>
      <div className="seg" role="radiogroup" aria-labelledby={id} style={{ ['--n' as string]: options.length, ['--i' as string]: idx }}>
        <span className="seg-thumb" aria-hidden="true" />
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={(e) => onChange(v, e.currentTarget)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** Gear button that opens a glass popover with appearance settings. */
export function SettingsPopover({ theme, onTheme, motion, onMotion, glass, onGlass }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  // The popover is portalled to <body>: a backdrop-filter inside the (already blurred) top bar
  // could only blur the bar itself, not the page behind it.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 10, right: Math.max(window.innerWidth - r.right, 8) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { const t = e.target as Node; if (!wrap.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    pop.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const centre = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  return (
    <div className="popover-wrap" ref={wrap}>
      <button ref={btn} className={`icon-btn${open ? ' pressed' : ''}`} aria-label="Appearance settings" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <SlidersIcon />
      </button>
      {createPortal(<div ref={pop} style={pos} className={`popover glass-pop refract${open ? ' open' : ''}`} role="dialog" aria-label="Appearance" inert={!open} aria-hidden={!open}>
        <Segmented label="Theme" value={theme} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'Auto']]} onChange={(v, el) => onTheme(v, centre(el))} />
        <Segmented label="Motion" value={motion} options={[['full', 'Full'], ['reduced', 'Reduced'], ['system', 'Auto']]} onChange={(v) => onMotion(v)} />
        <Segmented label="Glass" value={glass} options={[['clear', 'Clear'], ['frosted', 'Frosted']]} onChange={(v) => onGlass(v)} />
        <p className="tiny muted popover-note">Press <kbd className="kbd">⌘K</kbd> or <kbd className="kbd">/</kbd> to search anywhere.</p>
      </div>, document.body)}
    </div>
  );
}
