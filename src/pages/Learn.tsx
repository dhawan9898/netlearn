import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LESSONS, MODULES } from '../content';
import { useProgress } from '../lib/progress';
import { ProgressBar } from '../components/Layout';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { moduleTarget } from './catalog';
import { prefersReducedMotion } from '../lib/theme';

/** The course outline: every module and lesson as clickable tiles, grouped in course order. */
export function LearnIndex() {
  useDocumentTitle('Lessons');
  const progress = useProgress();
  const [params, setParams] = useSearchParams();
  const focus = params.get('m');
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const done = LESSONS.filter((l) => progress.completed[l.id]).length;
  const nextLesson = LESSONS.find((l) => !progress.completed[l.id]);

  // ?m=<module> (from the home page layer tiles or a lesson breadcrumb) scrolls to that module.
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`module-${focus}`);
    el?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }, [focus]);

  const modules = MODULES.map((m, mi) => ({
    m,
    mi,
    lessons: m.lessons.filter((l) => !q || l.title.toLowerCase().includes(q) || l.summary.toLowerCase().includes(q)),
  })).filter((x) => x.lessons.length > 0);

  return (
    <div className="page wide">
      <p className="kicker">Course</p>
      <h1>All lessons</h1>
      <p className="lead">
        {MODULES.length} modules, {LESSONS.length} lessons, from what a network is to troubleshooting. Each lesson explains the protocol first, then lets you watch it and test yourself.
      </p>
      <div className="learn-summary">
        <ProgressBar value={(done / LESSONS.length) * 100} label="Course progress" />
        <span className="small muted">{done} of {LESSONS.length} lessons complete</span>
        {nextLesson && <Link className="btn primary small" to={`/learn/${nextLesson.id}`}>{done ? 'Continue' : 'Start'}: {nextLesson.title} →</Link>}
      </div>

      <div className="filter-bar">
        <nav className="filter-chips" aria-label="Jump to module">
          {MODULES.map((m, mi) => (
            <button key={m.id} className={`fchip${focus === m.id ? ' on' : ''}`} onClick={() => setParams({ m: m.id }, { replace: true })}>
              <span className="fcount">{String(mi + 1).padStart(2, '0')}</span> {m.title}
            </button>
          ))}
        </nav>
        <input
          className="input filter-search"
          type="search"
          placeholder="Search lessons (e.g. subnet, TLS, VLAN)"
          value={params.get('q') ?? ''}
          onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          aria-label="Search lessons"
        />
      </div>

      {modules.map(({ m, mi, lessons }) => {
        const { next, done: mDone, cta } = moduleTarget(m, progress);
        return (
          <section key={m.id} id={`module-${m.id}`} className={`module-section${focus === m.id ? ' focused' : ''}`} aria-labelledby={`mh-${m.id}`}>
            <div className="group-head module-head">
              <div>
                <span className="module-num">Module {String(mi + 1).padStart(2, '0')}</span>
                <h2 id={`mh-${m.id}`}>{m.title} <span className="layer-pill">{m.layer}</span></h2>
              </div>
              <div className="module-head-side">
                <span className="small muted">{mDone} / {m.lessons.length} done</span>
                <Link className="btn small" to={`/learn/${next.id}`}>{cta} →</Link>
              </div>
            </div>
            <ol className="lesson-grid">
              {lessons.map((l) => {
                const n = m.lessons.indexOf(l) + 1;
                const isDone = !!progress.completed[l.id];
                const best = progress.quiz[l.id];
                return (
                  <li key={l.id}>
                    <Link to={`/learn/${l.id}`} className={`card lesson-tile glass-hover tile${isDone ? ' done' : ''}`}>
                      <div className="tile-meta">
                        <span className="tile-tag">Lesson {mi + 1}.{n}</span>
                        <span className="muted tiny">{l.minutes} min</span>
                      </div>
                      <h3>{l.title}</h3>
                      <p className="muted">{l.summary}</p>
                      <div className="row between lesson-foot">
                        <span className="tiny">
                          {isDone ? <span className="status ok">✓ Completed</span> : <span className="status">Not started</span>}
                          {best && <span className="muted"> · quiz {best.score}/{best.total}</span>}
                        </span>
                        <span className="card-cta">{isDone ? 'Review' : 'Read'} →</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {modules.length === 0 && <p className="muted">No lessons match "{q}".</p>}
    </div>
  );
}
