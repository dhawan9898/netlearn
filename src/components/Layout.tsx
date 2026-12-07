import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { MODULES, LESSONS, lessonById } from '../content';
import { useProgress, type Progress } from '../lib/progress';
import { prefersReducedMotion, useMotion, useTheme } from '../lib/theme';
import { CommandPalette } from '../ui/CommandPalette';
import { SettingsPopover, type GlassPref } from '../ui/SettingsPopover';
import { Toaster } from '../ui/Toaster';
import { TooltipLayer } from '../ui/TooltipLayer';
import { toast } from '../ui/toast';
import { SearchIcon } from '../ui/icons';

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <div className="progress-fill" style={{ width: `${value}%` }} />
    </div>
  );
}

function useGlass() {
  const [glass, setGlass] = useState<GlassPref>(() => {
    try { return localStorage.getItem('netlearn:glass') === 'frosted' ? 'frosted' : 'clear'; } catch { return 'clear'; }
  });
  useEffect(() => {
    document.documentElement.dataset.glass = glass;
    try { localStorage.setItem('netlearn:glass', glass); } catch { /* storage blocked */ }
  }, [glass]);
  return [glass, setGlass] as const;
}

/** Celebrate progress with a toast when a lesson is completed or a quiz score improves. */
function useProgressToasts(progress: Progress) {
  const prev = useRef(progress);
  useEffect(() => {
    const before = prev.current;
    prev.current = progress;
    if (before === progress) return;
    const newly = Object.keys(progress.completed).filter((id) => !before.completed[id]);
    if (newly.length === 1) {
      const done = LESSONS.filter((l) => progress.completed[l.id]).length;
      toast({ tone: 'ok', title: `Lesson complete: ${lessonById(newly[0])?.title ?? newly[0]}`, body: `${done} of ${LESSONS.length} lessons done.` });
      return;
    }
    for (const [id, q] of Object.entries(progress.quiz)) {
      const b = before.quiz[id];
      if (b && b.score === q.score) continue;
      toast({ tone: q.score === q.total ? 'ok' : 'info', title: q.score === q.total ? 'Perfect quiz score!' : 'Quiz score saved', body: `${q.score} / ${q.total} on ${lessonById(id)?.title ?? 'this lesson'}.` });
    }
  }, [progress]);
}

/** A glass pill that glides under the active (or hovered) item of a nav bar. */
function useNavIndicator(pathname: string) {
  const ref = useRef<HTMLElement>(null);
  const moveTo = useCallback((el: Element | null | undefined) => {
    const nav = ref.current;
    if (!nav) return;
    if (!el) { nav.style.setProperty('--ind-o', '0'); return; }
    const a = el as HTMLElement;
    nav.style.setProperty('--ind-x', `${a.offsetLeft}px`);
    nav.style.setProperty('--ind-w', `${a.offsetWidth}px`);
    nav.style.setProperty('--ind-o', '1');
  }, []);
  const reset = useCallback(() => moveTo(ref.current?.querySelector('a.active')), [moveTo]);
  useLayoutEffect(() => {
    reset();
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, [pathname, reset]);
  return { ref, moveTo, reset };
}

export function Layout() {
  const { theme, pref, setPref, toggle } = useTheme();
  const [motion, setMotion] = useMotion();
  const [glass, setGlass] = useGlass();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const progress = useProgress();
  const location = useLocation();
  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    // Close the mobile drawer whenever the route changes (React's "adjust state during render" pattern).
    setLastPath(location.pathname);
    setOpen(false);
  }

  const done = LESSONS.filter((l) => progress.completed[l.id]).length;
  const pct = (done / LESSONS.length) * 100;
  const q = filter.trim().toLowerCase();

  useProgressToasts(progress);

  useEffect(() => {
    // Real backdrop refraction needs SVG filters in backdrop-filter, which only Chromium renders.
    const chromium = 'userAgentData' in navigator && CSS.supports('backdrop-filter', 'url(#liquid-refract) blur(2px)');
    document.documentElement.classList.toggle('has-refract', chromium);
  }, []);
  const nav = useNavIndicator(location.pathname);
  const scrollBar = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname]);

  useEffect(() => {
    // Reading progress line under the top bar, and the back-to-top button.
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const p = max > 0 ? Math.min(window.scrollY / max, 1) : 0;
        scrollBar.current?.style.setProperty('--p', String(p));
        setScrolled(window.scrollY > 600);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, [location.pathname]);

  useEffect(() => {
    // ⌘K / Ctrl+K anywhere, or "/" when not typing, opens search.
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setPaletteOpen((o) => !o); }
      else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setPaletteOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const paletteActions = useMemo(() => [
    { id: 'a-theme', title: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, hint: 'Appearance', icon: theme === 'dark' ? '☀' : '☾', run: () => toggle() },
    { id: 'a-motion', title: motion === 'reduced' ? 'Turn animations back on' : 'Reduce motion', hint: 'Accessibility', icon: '≈', run: () => setMotion(motion === 'reduced' ? 'system' : 'reduced') },
    { id: 'a-top', title: 'Back to top', hint: 'Scroll', icon: '↑', run: () => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }) },
  ], [theme, toggle, motion, setMotion]);

  useEffect(() => {
    // Liquid-glass sheen: glass surfaces light up where the pointer is.
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('.glass-hover') as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="app">
      <div className="backdrop" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
      </div>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="topbar">
        <button className="icon-btn menu-btn" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen((o) => !o)}>
          {open ? '✕' : '☰'}
        </button>
        <Link to="/" className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" /><g><line x1="16" y1="9" x2="9" y2="22" /><line x1="16" y1="9" x2="23" y2="22" /><line x1="9" y1="22" x2="23" y2="22" /><circle cx="16" cy="9" r="3" /><circle cx="9" cy="22" r="3" /><circle cx="23" cy="22" r="3" /></g></svg> NetLearn
        </Link>
        <nav className="top-nav" aria-label="Primary" ref={nav.ref} onPointerLeave={nav.reset}>
          <span className="nav-ind" aria-hidden="true" />
          {[['/', 'Home'], ['/learn', 'Lessons'], ['/explore', 'Explorer'], ['/labs', 'Labs']].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} onPointerEnter={(e) => nav.moveTo(e.currentTarget)} onFocus={(e) => nav.moveTo(e.currentTarget)} onBlur={nav.reset}>{label}</NavLink>
          ))}
        </nav>
        <button className="search-pill" onClick={() => setPaletteOpen(true)} aria-label="Search (Ctrl K)" aria-haspopup="dialog">
          <SearchIcon /><span className="search-pill-text">Search</span><kbd className="kbd">⌘K</kbd>
        </button>
        <button className="icon-btn theme-btn" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); }} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} title="Toggle theme">
          <span className="theme-glyph" key={theme} aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
        </button>
        <SettingsPopover theme={pref} onTheme={setPref} motion={motion} onMotion={setMotion} glass={glass} onGlass={setGlass} />
        <div className="scroll-progress" ref={scrollBar} aria-hidden="true" />
      </header>

      <div className="shell">
        <aside
          id="sidebar"
          className={`sidebar${open ? ' open' : ''}`}
          aria-label="Course contents"
          onClick={(e) => {
            // Close the mobile drawer once a link inside it is followed.
            if ((e.target as HTMLElement).closest('a')) setOpen(false);
          }}
        >
          <div className="sidebar-progress">
            <div className="row between small"><span>Your progress</span><span>{done} / {LESSONS.length} lessons</span></div>
            <ProgressBar value={pct} label="Course progress" />
          </div>
          <input className="input search" type="search" placeholder="Filter lessons…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter lessons" />
          <nav aria-label="Lessons">
            {MODULES.map((m) => {
              const lessons = m.lessons.filter((l) => !q || l.title.toLowerCase().includes(q) || l.summary.toLowerCase().includes(q));
              if (!lessons.length) return null;
              return (
                <div key={m.id} className="nav-module">
                  <div className="nav-module-title"><span>{m.title}</span><span className="layer-pill">{m.layer}</span></div>
                  <ul>
                    {lessons.map((l) => (
                      <li key={l.id}>
                        <NavLink to={`/learn/${l.id}`} className="nav-lesson">
                          <span className={`check${progress.completed[l.id] ? ' done' : ''}`} aria-hidden="true">{progress.completed[l.id] ? '✓' : ''}</span>
                          <span>{l.title}</span>
                          {progress.completed[l.id] && <span className="sr-only"> (completed)</span>}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {q && !MODULES.some((m) => m.lessons.some((l) => l.title.toLowerCase().includes(q) || l.summary.toLowerCase().includes(q))) && (
              <p className="muted small pad">No lessons match "{filter}".</p>
            )}
            <div className="nav-module">
              <div className="nav-module-title"><span>Hands-on</span></div>
              <ul>
                <li><NavLink to="/explore" className="nav-lesson"><span className="check icon" aria-hidden="true">▶</span><span>Protocol explorer</span></NavLink></li>
                <li><NavLink to="/labs" className="nav-lesson"><span className="check icon" aria-hidden="true">⚗</span><span>Interactive labs</span></NavLink></li>
              </ul>
            </div>
          </nav>
        </aside>
        <div className={`scrim${open ? ' on' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
        <main id="main" tabIndex={-1} className="main">
          <div className="route" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <nav className="tabbar" aria-label="Quick navigation">
        <NavLink to="/" end><span aria-hidden="true">⌂</span>Home</NavLink>
        <NavLink to="/learn"><span aria-hidden="true">☰</span>Lessons</NavLink>
        <NavLink to="/explore"><span aria-hidden="true">▶</span>Explorer</NavLink>
        <NavLink to="/labs"><span aria-hidden="true">⚗</span>Labs</NavLink>
        <button type="button" onClick={() => setPaletteOpen(true)}><span aria-hidden="true"><SearchIcon size={18} /></span>Search</button>
      </nav>

      <Toaster />
      <button
        className={`to-top glass-pop${scrolled ? ' show' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}
        aria-label="Back to top"
        tabIndex={scrolled ? 0 : -1}
      >↑</button>

      <CommandPalette open={paletteOpen} onClose={closePalette} actions={paletteActions} />
      <TooltipLayer />

      {/* Refraction map for liquid glass popups (used by browsers that support SVG backdrop filters). */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <filter id="liquid-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="2" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="28" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
    </div>
  );
}
