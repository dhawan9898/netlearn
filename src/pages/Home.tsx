import { Link } from 'react-router-dom';
import { LESSONS, MODULES } from '../content';
import { LABS } from '../labs';
import { resetProgress, useProgress } from '../lib/progress';
import { ProgressBar } from '../components/Layout';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { Explorer } from '../explorer/Explorer';
import { ScenarioCards } from './Explore';
import { SCENARIOS } from '../explorer/scenarios';

const LAYER_STRIP = [
  { n: 7, name: 'Application', eg: 'HTTP · DNS · TLS', proto: 'dns' },
  { n: 4, name: 'Transport', eg: 'TCP · UDP', proto: 'tcp' },
  { n: 3, name: 'Network', eg: 'IPv4 · ICMP', proto: 'ipv4' },
  { n: 2, name: 'Link', eg: 'Ethernet · ARP', proto: 'eth' },
];

export function Home() {
  useDocumentTitle();
  const progress = useProgress();
  const next = LESSONS.find((l) => !progress.completed[l.id]);
  const done = LESSONS.filter((l) => progress.completed[l.id]).length;
  const started = done > 0 || Object.keys(progress.quiz).length > 0;
  const packets = SCENARIOS.reduce((a, s) => a + s.steps.length, 0);

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <p className="kicker">Interactive networking course</p>
          <h1>
            See how the Internet <span className="grad">actually works.</span>
          </h1>
          <p className="lead">
            Watch packets move across a live network, then open them up and read every byte. From Ethernet frames to TLS 1.3, one layer at a time.
          </p>
          <div className="row wrap">
            <Link className="btn primary lg" to="/explore/web">▶ Watch a page load</Link>
            {next ? (
              <Link className="btn lg" to={`/learn/${next.id}`}>{started ? `Continue: ${next.title}` : 'Start the course'}</Link>
            ) : (
              <span className="badge-done">🎉 Course complete</span>
            )}
          </div>
          <dl className="stats">
            <div><dt>Lessons</dt><dd>{LESSONS.length}</dd></div>
            <div><dt>Real packets</dt><dd>{packets}</dd></div>
            <div><dt>Labs</dt><dd>{LABS.length}</dd></div>
          </dl>
          {started && (
            <div className="hero-progress">
              <ProgressBar value={(done / LESSONS.length) * 100} label="Course progress" />
              <span className="small muted">{done} of {LESSONS.length} lessons complete</span>
            </div>
          )}
        </div>
        <div className="hero-visual">
          <Explorer scenarioId="web" variant="hero" />
        </div>
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2>Protocol explorer</h2>
          <Link to="/explore" className="small">All scenarios →</Link>
        </div>
        <ScenarioCards />
      </section>

      <section className="home-section">
        <div className="section-head"><h2>Learn layer by layer</h2></div>
        <div className="layer-strip">
          {LAYER_STRIP.map((l) => (
            <div key={l.n} className="layer-strip-row" style={{ '--lc': `var(--p-${l.proto})` } as React.CSSProperties}>
              <span className="ls-n">L{l.n}</span>
              <span className="ls-name">{l.name}</span>
              <span className="ls-eg">{l.eg}</span>
            </div>
          ))}
        </div>
        <ol className="module-grid">
          {MODULES.map((m, mi) => {
            const mDone = m.lessons.filter((l) => progress.completed[l.id]).length;
            return (
              <li key={m.id} className="card module-card glass-hover">
                <div className="row between">
                  <span className="module-num">{String(mi + 1).padStart(2, '0')}</span>
                  <span className="layer-pill">{m.layer}</span>
                </div>
                <h3>{m.title}</h3>
                <ul className="module-lessons">
                  {m.lessons.map((l) => (
                    <li key={l.id}>
                      <Link to={`/learn/${l.id}`}>
                        <span className={`check${progress.completed[l.id] ? ' done' : ''}`} aria-hidden="true">{progress.completed[l.id] ? '✓' : ''}</span>
                        <span>{l.title}</span>
                      </Link>
                      <span className="muted tiny">{l.minutes}m</span>
                    </li>
                  ))}
                </ul>
                <ProgressBar value={(mDone / m.lessons.length) * 100} label={`${m.title} progress`} />
              </li>
            );
          })}
        </ol>
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2>Interactive labs</h2>
          <Link to="/labs" className="small">All labs →</Link>
        </div>
        <div className="lab-grid">
          {LABS.map((lab) => (
            <Link key={lab.id} to={`/labs/${lab.id}`} className="card lab-card glass-hover">
              <h3>{lab.title}</h3>
              <p className="muted">{lab.blurb}</p>
              <span className="card-cta">Open lab →</span>
            </Link>
          ))}
        </div>
      </section>

      {started && (
        <p className="small muted reset">
          Want a fresh start?{' '}
          <button className="link-btn" onClick={() => window.confirm('Reset all lesson progress and quiz scores?') && resetProgress()}>Reset progress</button>
        </p>
      )}
    </div>
  );
}
