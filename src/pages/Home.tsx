import { Link } from 'react-router-dom';
import { LESSONS, MODULES } from '../content';
import { LABS } from '../labs';
import { resetProgress, useProgress } from '../lib/progress';
import { ProgressBar } from '../components/Layout';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function Home() {
  useDocumentTitle();
  const progress = useProgress();
  const next = LESSONS.find((l) => !progress.completed[l.id]);
  const done = LESSONS.filter((l) => progress.completed[l.id]).length;
  const started = done > 0 || Object.keys(progress.quiz).length > 0;

  return (
    <div className="page">
      <section className="hero">
        <p className="kicker">Learn computer networking in depth</p>
        <h1>From bits on a wire to HTTPS, one layer at a time.</h1>
        <p className="lead">
          {LESSONS.length} short lessons, {LABS.length} hands-on labs and a quiz after every lesson. Everything runs in your
          browser and your progress is saved on this device.
        </p>
        <div className="row wrap">
          {next ? (
            <Link className="btn primary lg" to={`/learn/${next.id}`}>
              {started ? `Continue: ${next.title}` : 'Start the course'} →
            </Link>
          ) : (
            <span className="badge-done">🎉 You have completed every lesson</span>
          )}
          <Link className="btn lg" to="/labs">Explore the labs</Link>
        </div>
        {started && (
          <div className="hero-progress">
            <ProgressBar value={(done / LESSONS.length) * 100} label="Course progress" />
            <span className="small muted">{done} of {LESSONS.length} lessons complete</span>
          </div>
        )}
      </section>

      <h2 className="section-h">Course map</h2>
      <ol className="module-grid">
        {MODULES.map((m, mi) => {
          const mDone = m.lessons.filter((l) => progress.completed[l.id]).length;
          return (
            <li key={m.id} className="card module-card">
              <div className="row between">
                <span className="module-num">Module {mi + 1}</span>
                <span className="layer-pill">{m.layer}</span>
              </div>
              <h3>{m.title}</h3>
              <ul className="module-lessons">
                {m.lessons.map((l) => (
                  <li key={l.id}>
                    <Link to={`/learn/${l.id}`}>
                      <span className={`check${progress.completed[l.id] ? ' done' : ''}`} aria-hidden="true">{progress.completed[l.id] ? '✓' : ''}</span>
                      {l.title}
                    </Link>
                    <span className="muted tiny">{l.minutes} min</span>
                  </li>
                ))}
              </ul>
              <ProgressBar value={(mDone / m.lessons.length) * 100} label={`${m.title} progress`} />
            </li>
          );
        })}
      </ol>

      <h2 className="section-h">Interactive labs</h2>
      <div className="lab-grid">
        {LABS.map((lab) => (
          <Link key={lab.id} to={`/labs/${lab.id}`} className="card lab-card">
            <h3>{lab.title}</h3>
            <p className="muted">{lab.blurb}</p>
          </Link>
        ))}
      </div>

      {started && (
        <p className="small muted reset">
          Want a fresh start?{' '}
          <button
            className="link-btn"
            onClick={() => {
              if (window.confirm('Reset all lesson progress and quiz scores?')) resetProgress();
            }}
          >
            Reset progress
          </button>
        </p>
      )}
    </div>
  );
}
