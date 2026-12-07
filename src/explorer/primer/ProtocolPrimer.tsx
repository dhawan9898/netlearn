import { useId } from 'react';
import { LABEL_PROTO, protoVar } from '../colors';
import type { Explainer } from './types';
import './primer.css';

/** Stack labels that have no colour of their own. */
const STACK_COLOR: Record<string, string> = { '802.1Q': 'eth', 'LLC/SNAP': 'eth', 'HTTP/3': 'quic', SAE: 'wifi' };

function chipColor(label: string) {
  const base = label.replace(/\s*\(inner\)$/, '');
  if (STACK_COLOR[base]) return protoVar(STACK_COLOR[base]);
  return protoVar(LABEL_PROTO[base] ? base : 'data');
}

interface Props {
  explainer: Explainer;
  /** True once the simulation is showing: the explainer becomes a collapsible panel. */
  started: boolean;
  open: boolean;
  onToggle: () => void;
  onStart: () => void;
}

/** "Learn first": what a protocol is and how it works, shown before its simulation. */
export function ProtocolPrimer({ explainer: e, started, open, onToggle, onStart }: Props) {
  const bodyId = useId();
  return (
    <section className={`primer card${open ? ' open' : ''}`} aria-labelledby={`${bodyId}-h`}>
      <header className="primer-head">
        <div>
          <p className="kicker">{started ? 'About this protocol' : 'Step 1 of 2 · Learn first'}</p>
          <h2 id={`${bodyId}-h`}>{e.name}</h2>
        </div>
        <div className="primer-actions">
          {started ? (
            <button className="btn small" onClick={onToggle} aria-expanded={open} aria-controls={bodyId}>
              {open ? 'Hide explanation' : 'Show explanation'}
            </button>
          ) : (
            <button className="btn small ghost" onClick={onStart}>Skip to simulation</button>
          )}
        </div>
      </header>

      {open && (
        <div className="primer-body" id={bodyId}>
          <p className="primer-what">{e.what}</p>

          <div className="primer-row two">
            <div className="primer-block">
              <h3>Why it exists</h3>
              <p>{e.why}</p>
            </div>
            <div className="primer-block">
              <h3>Where it sits</h3>
              <p className="primer-osi">{e.layer.osi}</p>
              <ol className="primer-stack" aria-label="Headers, outermost first">
                {e.layer.stack.map((s, i) => (
                  <li key={i}><span className="proto-chip" style={{ background: chipColor(s) }}>{s}</span></li>
                ))}
              </ol>
              <p className="muted small">{e.layer.note}</p>
            </div>
          </div>

          <div className="primer-block">
            <h3>How it works</h3>
            <ol className="primer-steps">
              {e.steps.map((s, i) => (
                <li key={i}>
                  <strong>{s.title}.</strong> {s.detail}
                </li>
              ))}
            </ol>
          </div>

          <div className="primer-block">
            <h3>Key header fields</h3>
            <div className="primer-fields" role="table" aria-label="Key header fields">
              {e.fields.map((f, i) => (
                <div key={i} role="row" className="primer-field">
                  <div role="rowheader" className="pf-name">
                    {f.name}
                    {f.size && <span className="pf-size">{f.size}</span>}
                  </div>
                  <div role="cell" className="pf-meaning">{f.meaning}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="primer-row three">
            <div className="primer-block callout callout-tip">
              <h3 className="callout-title">Watch for in the simulation</h3>
              <ul>{e.watch.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
            <div className="primer-block callout callout-warn">
              <h3 className="callout-title">Common pitfalls</h3>
              <ul>{e.pitfalls.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
            <div className="primer-block callout">
              <h3 className="callout-title">In the real world</h3>
              <ul>{e.realWorld.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          </div>

          <div className="primer-specs">
            <span className="muted small">Read the specs:</span>
            {e.specs.map((s) => (
              <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="primer-spec" title={s.title}>
                {s.id} <span className="muted">{s.title}</span>
              </a>
            ))}
          </div>

          {!started && (
            <div className="primer-start">
              <button className="btn primary lg" onClick={onStart}>Start simulation ▶</button>
              <span className="muted small">Step 2 of 2: watch every packet, then inspect its bytes.</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
