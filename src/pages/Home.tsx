import { Link } from 'react-router-dom';
import { LESSONS, MODULES } from '../content';
import { LABS } from '../labs';
import { resetProgress, useProgress } from '../lib/progress';
import { ProgressBar } from '../components/Layout';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { Explorer } from '../explorer/Explorer';
import { CategoryTiles, LabCard, ModuleCard, ScenarioCard } from './catalog';
import { SCENARIOS, scenarioById } from '../explorer/scenarios';

const FEATURED = ['web', 'dhcp', 'traceroute'];

const LAYER_STRIP = [
  { n: 7, name: 'Application', eg: 'HTTP · DNS · TLS', proto: 'dns', module: 'application' },
  { n: 4, name: 'Transport', eg: 'TCP · UDP', proto: 'tcp', module: 'transport' },
  { n: 3, name: 'Network', eg: 'IPv4 · ICMP', proto: 'ipv4', module: 'network' },
  { n: 2, name: 'Link', eg: 'Ethernet · ARP', proto: 'eth', module: 'link' },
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
          <div className="stats">
            <Link className="stat" to="/learn"><span className="stat-n">{LESSONS.length}</span><span className="stat-l">Lessons →</span></Link>
            <Link className="stat" to="/explore"><span className="stat-n">{packets}</span><span className="stat-l">Real packets →</span></Link>
            <Link className="stat" to="/labs"><span className="stat-n">{LABS.length}</span><span className="stat-l">Labs →</span></Link>
          </div>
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
          <Link to="/explore" className="small">All {SCENARIOS.length} scenarios →</Link>
        </div>
        <h3 className="sub-head">Start here</h3>
        <div className="scenario-grid">
          {FEATURED.map((id) => scenarioById(id)).filter((s) => s !== undefined).map((s) => <ScenarioCard key={s.id} s={s} />)}
        </div>
        <h3 className="sub-head">Browse by topic</h3>
        <CategoryTiles />
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2>Learn layer by layer</h2>
          <Link to="/learn" className="small">All {LESSONS.length} lessons →</Link>
        </div>
        <div className="layer-strip">
          {LAYER_STRIP.map((l) => (
            <Link key={l.n} to={`/learn?m=${l.module}`} className="layer-strip-row tile" style={{ '--lc': `var(--p-${l.proto})` } as React.CSSProperties}>
              <span className="ls-n">L{l.n}</span>
              <span className="ls-name">{l.name}</span>
              <span className="ls-eg">{l.eg}</span>
            </Link>
          ))}
        </div>
        <ol className="module-grid">
          {MODULES.map((m, mi) => <ModuleCard key={m.id} m={m} index={mi} progress={progress} />)}
        </ol>
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2>Interactive labs</h2>
          <Link to="/labs" className="small">All labs →</Link>
        </div>
        <div className="lab-grid">
          {LABS.map((lab) => <LabCard key={lab.id} lab={lab} />)}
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
