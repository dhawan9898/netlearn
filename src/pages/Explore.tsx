import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Explorer } from '../explorer/Explorer';
import { SCENARIOS, scenarioById } from '../explorer/scenarios';
import { protoVar } from '../explorer/colors';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';

export function ExploreIndex() {
  useDocumentTitle('Protocol explorer');
  return (
    <div className="page wide">
      <p className="kicker">Protocol explorer</p>
      <h1>Watch real packets move</h1>
      <p className="lead">Pick a scenario. Every packet is built byte by byte with correct checksums, so you can decode it like a real capture.</p>
      <ScenarioCards />
    </div>
  );
}

export function ScenarioCards() {
  return (
    <div className="scenario-grid">
      {SCENARIOS.map((s) => (
        <Link key={s.id} to={`/explore/${s.id}`} className="scenario-card glass-hover">
          <div className="scenario-count">{s.steps.length} packets</div>
          <h3>{s.title}</h3>
          <p>{s.tagline}</p>
          <div className="chip-row">
            {s.protocols.map((p) => <span key={p} className="proto-chip sm" style={{ background: protoVar(p === 'Ethernet' ? 'eth' : p === 'IPv4' ? 'ipv4' : p) }}>{p}</span>)}
          </div>
        </Link>
      ))}
    </div>
  );
}

export function ExplorePage() {
  const { scenarioId = '' } = useParams();
  const [params] = useSearchParams();
  const scenario = scenarioById(scenarioId);
  useDocumentTitle(scenario ? `${scenario.title} · Explorer` : 'Not found');
  if (!scenario) return <NotFound />;
  const start = Math.max(0, Math.min(scenario.steps.length - 1, Number(params.get('step') ?? 1) - 1 || 0));
  return (
    <div className="page wide">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/explore">Explorer</Link>
      </nav>
      <div className="explore-head">
        <div>
          <h1>{scenario.title}</h1>
          <p className="lead">{scenario.tagline}</p>
        </div>
        <div className="scenario-switch" role="tablist" aria-label="Scenarios">
          {SCENARIOS.map((s) => (
            <Link key={s.id} to={`/explore/${s.id}`} role="tab" aria-selected={s.id === scenario.id} className={s.id === scenario.id ? 'on' : ''}>{s.title}</Link>
          ))}
        </div>
      </div>
      <Explorer key={scenario.id} scenarioId={scenario.id} startAt={start} variant="full" />
      <p className="muted small">Captured on the laptop's link. Public addresses come from documentation ranges, except the resolver 1.1.1.1. Every checksum is real; TLS payloads are random stand-ins for ciphertext.</p>
    </div>
  );
}
