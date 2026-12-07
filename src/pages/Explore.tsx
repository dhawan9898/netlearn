import { Link, useParams, useSearchParams } from 'react-router-dom';
import { LearnThenSimulate } from '../explorer/primer/LearnThenSimulate';
import { SCENARIOS, scenarioById, type Category, type Scenario } from '../explorer/scenarios';
import { CATEGORIES, ScenarioCard, categoryOf, scenariosIn } from './catalog';
import { protoVar } from '../explorer/colors';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';

export function ExploreIndex() {
  useDocumentTitle('Protocol explorer');
  const [params, setParams] = useSearchParams();
  const cat = (params.get('cat') ?? '') as Category | '';
  const q = params.get('q') ?? '';
  const needle = q.trim().toLowerCase();
  const matches = (s: Scenario) =>
    !needle || [s.title, s.tagline, ...s.protocols].some((t) => t.toLowerCase().includes(needle));
  const groups = CATEGORIES.filter((c) => !cat || c.id === cat)
    .map((c) => ({ c, list: scenariosIn(c.id).filter(matches) }))
    .filter((g) => g.list.length > 0);
  const total = groups.reduce((a, g) => a + g.list.length, 0);
  const set = (k: string, v: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v) next.set(k, v); else next.delete(k);
      return next;
    }, { replace: true });
  };

  return (
    <div className="page wide">
      <p className="kicker">Protocol explorer</p>
      <h1>Watch real packets move</h1>
      <p className="lead">Pick a scenario. Every packet is built byte by byte with correct checksums, so you can decode it like a real capture.</p>

      <div className="filter-bar" role="search">
        <div className="filter-chips" role="group" aria-label="Filter by category">
          <button className={`fchip${!cat ? ' on' : ''}`} aria-pressed={!cat} onClick={() => set('cat', '')}>
            All <span className="fcount">{SCENARIOS.length}</span>
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} className={`fchip${cat === c.id ? ' on' : ''}`} aria-pressed={cat === c.id} onClick={() => set('cat', cat === c.id ? '' : c.id)} style={{ '--lc': protoVar(c.proto) } as React.CSSProperties}>
              <span className="fdot" aria-hidden="true" />{c.title} <span className="fcount">{scenariosIn(c.id).length}</span>
            </button>
          ))}
        </div>
        <input className="input filter-search" type="search" placeholder="Search: TCP, DNS, VLAN…" value={q} onChange={(e) => set('q', e.target.value)} aria-label="Search scenarios" />
      </div>
      <p className="small muted filter-status" aria-live="polite">
        {total === SCENARIOS.length ? `${total} scenarios in ${groups.length} groups` : `Showing ${total} of ${SCENARIOS.length} scenarios`}
        {(cat || q) && <> · <button className="link-btn" onClick={() => setParams({}, { replace: true })}>Clear filters</button></>}
      </p>

      {groups.map(({ c, list }) => (
        <section key={c.id} className="scenario-group" aria-labelledby={`grp-${c.id}`} style={{ '--lc': protoVar(c.proto) } as React.CSSProperties}>
          <div className="group-head">
            <h2 id={`grp-${c.id}`}><span className="cat-icon" aria-hidden="true">{c.icon}</span>{c.title} <span className="fcount">{list.length}</span></h2>
            <p className="muted small">{c.blurb}</p>
          </div>
          <div className="scenario-grid">
            {list.map((s) => <ScenarioCard key={s.id} s={s} showCategory={false} />)}
          </div>
        </section>
      ))}
      {total === 0 && <p className="muted">No scenarios match "{q}". Try a protocol name like TCP or DNS.</p>}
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
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/explore">Explorer</Link> <span aria-hidden="true">/</span> <Link to={`/explore?cat=${scenario.category}`}>{categoryOf(scenario.category).title}</Link>
      </nav>
      <div className="explore-head">
        <div>
          <h1>{scenario.title}</h1>
          <p className="lead">{scenario.tagline}</p>
        </div>
        <div className="scenario-nav">
          <Link to={`/explore?cat=${scenario.category}`} className="tile-tag link-tag" title="See every scenario in this group">{categoryOf(scenario.category).title}</Link>
          <div className="scenario-switch" role="tablist" aria-label={`${categoryOf(scenario.category).title} scenarios`}>
            {scenariosIn(scenario.category).map((s) => (
              <Link key={s.id} to={`/explore/${s.id}`} role="tab" aria-selected={s.id === scenario.id} className={s.id === scenario.id ? 'on' : ''}>{s.title}</Link>
            ))}
          </div>
        </div>
      </div>
      <LearnThenSimulate key={scenario.id} scenarioId={scenario.id} startAt={start} skipPrimer={params.has('step')} />
      <p className="muted small">Captured on the laptop's link. Public addresses come from documentation ranges, except the resolver 1.1.1.1. Every checksum is real; TLS payloads are random stand-ins for ciphertext.</p>
      <ScenarioPager current={scenario} />
    </div>
  );
}

/** Previous / next scenario, in the same grouped order as the explorer index. */
function ScenarioPager({ current }: { current: Scenario }) {
  const ordered = CATEGORIES.flatMap((c) => scenariosIn(c.id));
  const i = ordered.findIndex((s) => s.id === current.id);
  const prev = ordered[i - 1];
  const next = ordered[i + 1];
  return (
    <nav className="pager" aria-label="Scenario navigation">
      {prev ? (
        <Link to={`/explore/${prev.id}`} className="glass-hover pager-link">
          <span className="small muted">← Previous scenario</span>
          <span>{prev.title}</span>
        </Link>
      ) : <span />}
      {next ? (
        <Link to={`/explore/${next.id}`} className="glass-hover pager-link right">
          <span className="small muted">Next scenario →</span>
          <span>{next.title}</span>
        </Link>
      ) : (
        <Link to="/explore" className="glass-hover pager-link right">
          <span className="small muted">That was the last one →</span>
          <span>All scenarios</span>
        </Link>
      )}
    </nav>
  );
}
