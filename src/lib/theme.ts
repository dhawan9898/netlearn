import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
export type ThemePref = Theme | 'system';
export type MotionPref = 'system' | 'reduced' | 'full';

const KEY = 'netlearn:theme';
const MOTION_KEY = 'netlearn:motion';

const media = (q: string) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null);

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function resolve(pref: ThemePref): Theme {
  if (pref !== 'system') return pref;
  return media('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
}

/** True when animations should be skipped, from the user's setting or the OS. */
export function prefersReducedMotion(): boolean {
  const m = document.documentElement.dataset.motion;
  if (m === 'reduced') return true;
  if (m === 'full') return false;
  return !!media('(prefers-reduced-motion: reduce)')?.matches;
}

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };

export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>(() => read<ThemePref>(KEY, ['light', 'dark', 'system'], 'dark'));
  const [systemTick, setSystemTick] = useState(0);
  const theme = resolve(pref);
  void systemTick;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Browser chrome and the installed app's status bar follow the in-app theme.
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f6fb' : '#070b16');
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem(KEY, pref); } catch { /* storage blocked */ }
    if (pref !== 'system') return;
    const mq = media('(prefers-color-scheme: light)');
    const on = () => setSystemTick((t) => t + 1);
    mq?.addEventListener('change', on);
    return () => mq?.removeEventListener('change', on);
  }, [pref]);

  /** Change the theme with a circular "liquid" reveal from the given point when the browser supports it. */
  const setPref = useCallback((next: ThemePref, origin?: { x: number; y: number }) => {
    const doc = document as ViewTransitionDoc;
    if (resolve(next) === document.documentElement.dataset.theme || !doc.startViewTransition || prefersReducedMotion()) {
      setPrefState(next);
      return;
    }
    const x = origin?.x ?? window.innerWidth - 40;
    const y = origin?.y ?? 30;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const vt = doc.startViewTransition(() => {
      document.documentElement.dataset.theme = resolve(next);
      setPrefState(next);
    });
    vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  }, []);

  return { theme, pref, setPref, toggle: (origin?: { x: number; y: number }) => setPref(theme === 'dark' ? 'light' : 'dark', origin) };
}

export function useMotion() {
  const [motion, setMotion] = useState<MotionPref>(() => read<MotionPref>(MOTION_KEY, ['system', 'reduced', 'full'], 'system'));
  useEffect(() => {
    document.documentElement.dataset.motion = motion;
    try { localStorage.setItem(MOTION_KEY, motion); } catch { /* storage blocked */ }
  }, [motion]);
  return [motion, setMotion] as const;
}
