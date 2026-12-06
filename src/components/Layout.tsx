import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { MODULES, LESSONS } from '../content';
import { useProgress } from '../lib/progress';
import { useTheme } from '../lib/theme';

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <div className="progress-fill" style={{ width: `${value}%` }} />
    </div>
  );
}

export function Layout() {
  const [theme, toggleTheme] = useTheme();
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

  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname]);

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
        <nav className="top-nav" aria-label="Primary">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/explore">Explorer</NavLink>
          <NavLink to="/labs">Labs</NavLink>
        </nav>
        <button className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} title="Toggle theme">
          {theme === 'dark' ? '☀' : '☾'}
        </button>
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
        {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
        <main id="main" tabIndex={-1} className="main">
          <div className="route" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
