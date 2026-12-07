import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
import { SCENARIOS, type Category, type Scenario } from '../explorer/scenarios';
import { protoVar } from '../explorer/colors';
import type { Module } from '../content/types';
import type { Progress } from '../lib/progress';
import { ProgressBar } from '../components/Layout';
import type { Lab } from '../labs';
import { lessonById } from '../content';
import './catalog.css';

/** How the explorer groups scenarios, in display order. Scenario data owns the category; this only labels it. */
export const CATEGORIES: { id: Category; title: string; blurb: string; proto: string; icon: string }[] = [
  { id: 'Everyday', title: 'Everyday apps', blurb: 'What happens when you browse, join a network, send email, chat or make a call.', proto: 'dns', icon: '☕' },
  { id: 'Network', title: 'Switching, addressing and ops', blurb: 'Layer 2 and 3 in practice: ping, NAT, IPv6, VLANs, overlays and network monitoring.', proto: 'ipv4', icon: '⇄' },
  { id: 'Routing', title: 'Routing', blurb: 'How routers learn paths and forward traffic: OSPF, BGP and MPLS.', proto: 'ospf', icon: '⑂' },
  { id: 'Transport', title: 'Transport and reliability', blurb: 'How TCP recovers lost data and how QUIC does it over UDP.', proto: 'tcp', icon: '⇵' },
  { id: 'Security', title: 'Security and VPNs', blurb: 'Encryption and authentication on the wire: TLS, SSH, Wi-Fi security, VPNs and DNSSEC.', proto: 'tls', icon: '🔒' },
];

export const categoryOf = (id: Category) => CATEGORIES.find((c) => c.id === id)!;
export const scenariosIn = (id: Category) => SCENARIOS.filter((s) => s.category === id);

const chipProto = (p: string) => (p === 'Ethernet' ? 'eth' : p === 'IPv4' ? 'ipv4' : p);

export function ScenarioCard({ s, showCategory = true }: { s: Scenario; showCategory?: boolean }) {
  const cat = categoryOf(s.category);
  return (
    <Link to={`/explore/${s.id}`} className="scenario-card glass-hover tile" style={{ '--lc': protoVar(cat.proto) } as CSSProperties}>
      <div className="tile-meta">
        {showCategory && <span className="tile-tag">{cat.title}</span>}
        <span className="scenario-count">{s.steps.length} packets</span>
      </div>
      <h3>{s.title}</h3>
      <p>{s.tagline}</p>
      <div className="chip-row">
        {s.protocols.map((p) => <span key={p} className="proto-chip sm" style={{ background: protoVar(chipProto(p)) }}>{p}</span>)}
      </div>
      <span className="card-cta">Watch it →</span>
    </Link>
  );
}

/** One clickable tile per explorer category; each opens the explorer filtered to that category. */
export function CategoryTiles() {
  return (
    <div className="category-grid">
      {CATEGORIES.map((c) => {
        const list = scenariosIn(c.id);
        return (
          <Link key={c.id} to={`/explore?cat=${c.id}`} className="card category-tile glass-hover tile" style={{ '--lc': protoVar(c.proto) } as CSSProperties}>
            <div className="tile-meta">
              <span className="cat-icon" aria-hidden="true">{c.icon}</span>
              <span className="scenario-count">{list.length} scenarios</span>
            </div>
            <h3>{c.title}</h3>
            <p className="muted">{c.blurb}</p>
            <ul className="cat-sample">
              {list.slice(0, 3).map((s) => <li key={s.id}>{s.title}</li>)}
              {list.length > 3 && <li className="muted">+ {list.length - 3} more</li>}
            </ul>
            <span className="card-cta">Browse {list.length} →</span>
          </Link>
        );
      })}
    </div>
  );
}

/** The lesson a module card should open: the first unfinished one, or the first if all are done. */
export function moduleTarget(m: Module, progress: Progress) {
  const done = m.lessons.filter((l) => progress.completed[l.id]).length;
  const next = m.lessons.find((l) => !progress.completed[l.id]) ?? m.lessons[0];
  const cta = done === 0 ? 'Start module' : done === m.lessons.length ? 'Review module' : 'Continue';
  return { next, done, cta };
}

/**
 * A module card that is clickable as a whole (it opens the next lesson), while each lesson
 * inside it stays its own link. The title link stretches over the card; lesson links sit above it.
 */
export function ModuleCard({ m, index, progress, as: Tag = 'li' }: { m: Module; index: number; progress: Progress; as?: 'li' | 'div' }) {
  const { next, done, cta } = moduleTarget(m, progress);
  return (
    <Tag className="card module-card glass-hover tile has-stretch" id={`module-${m.id}`}>
      <div className="row between">
        <span className="module-num">{String(index + 1).padStart(2, '0')}</span>
        <span className="layer-pill">{m.layer}</span>
      </div>
      <h3><Link to={`/learn/${next.id}`} className="stretch">{m.title}</Link></h3>
      <ul className="module-lessons">
        {m.lessons.map((l) => (
          <li key={l.id}>
            <Link to={`/learn/${l.id}`} className="above-stretch">
              <span className={`check${progress.completed[l.id] ? ' done' : ''}`} aria-hidden="true">{progress.completed[l.id] ? '✓' : ''}</span>
              <span>{l.title}</span>
              {progress.completed[l.id] && <span className="sr-only"> (completed)</span>}
            </Link>
            <span className="muted tiny">{l.minutes}m</span>
          </li>
        ))}
      </ul>
      <ProgressBar value={(done / m.lessons.length) * 100} label={`${m.title} progress`} />
      <div className="row between module-foot">
        <span className="muted tiny">{done} / {m.lessons.length} done</span>
        <span className="card-cta">{cta} →</span>
      </div>
    </Tag>
  );
}

export function LabCard({ lab, showTopic = true, heading: H = 'h3' }: { lab: Lab; showTopic?: boolean; heading?: 'h2' | 'h3' }) {
  const lesson = lab.lesson ? lessonById(lab.lesson) : undefined;
  return (
    <Link to={`/labs/${lab.id}`} className="card lab-card glass-hover tile">
      <div className="tile-meta">
        {showTopic && <span className="tile-tag">{lab.topic}</span>}
        <span className="muted tiny">Interactive</span>
      </div>
      <H className="h3">{lab.title}</H>
      <p className="muted">{lab.blurb}</p>
      {lesson && <p className="tiny muted lab-lesson">Goes with: {lesson.title}</p>}
      <span className="card-cta">Open lab →</span>
    </Link>
  );
}
