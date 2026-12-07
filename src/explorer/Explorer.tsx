import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { NetworkScene } from './NetworkScene';
import { PacketInspector } from './PacketInspector';
import { LABEL_PROTO, protoVar } from './colors';
import { scenarioById } from './scenarios';
import { prefersReducedMotion } from '../lib/theme';
import { PHONE_QUERY, PORTRAIT_PHONE_QUERY, useMedia } from '../lib/useMedia';
import { BottomSheet } from '../ui/BottomSheet';

const TRAVEL_MS = 1600;
const DWELL_MS = 3200;
const SPEEDS = [0.5, 1, 2];

interface Props {
  scenarioId: string;
  startAt?: number;
  /** hero: scene only, autoplays and loops. embed: scene + narration + collapsible inspector. full: everything. */
  variant?: 'hero' | 'embed' | 'full';
  autoplay?: boolean;
}

export function Explorer({ scenarioId, startAt = 0, variant = 'full', autoplay }: Props) {
  const scenario = scenarioById(scenarioId)!;
  const reduced = typeof window !== 'undefined' && prefersReducedMotion();
  const [step, setStep] = useState(startAt);
  const [progress, setProgress] = useState(reduced ? 1 : 0);
  const [playing, setPlaying] = useState(autoplay ?? variant === 'hero');
  const [speed, setSpeed] = useState(1);
  const [showInspector, setShowInspector] = useState(variant === 'full');
  const [sheet, setSheet] = useState(false);
  const phone = useMedia(PHONE_QUERY);
  const portrait = useMedia(PORTRAIT_PHONE_QUERY);
  const raf = useRef(0);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const n = scenario.steps.length;
  const cur = scenario.steps[step];

  // Animate the packet along its path whenever progress < 1.
  useEffect(() => {
    if (progress >= 1) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setProgress((p) => Math.min(1, p + (dt * speed) / TRAVEL_MS));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [progress < 1, speed, step]); // eslint-disable-line react-hooks/exhaustive-deps

  // When playing, wait on each packet then advance.
  useEffect(() => {
    if (!playing || progress < 1) return;
    const id = setTimeout(() => {
      if (step < n - 1) go(step + 1);
      else if (variant === 'hero') go(0);
      else setPlaying(false);
    }, (variant === 'hero' ? 1400 : DWELL_MS) / speed);
    return () => clearTimeout(id);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  function go(i: number) {
    const next = Math.max(0, Math.min(n - 1, i));
    setStep(next);
    setProgress(reduced ? 1 : 0);
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(step + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(step - 1); }
    else if (e.key === ' ' && variant === 'full') { e.preventDefault(); setPlaying((p) => !p); }
  };

  // Swipe left/right on the map to step; vertical moves still scroll the page (touch-action: pan-y).
  const onSwipeStart = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onSwipeEnd = (e: React.PointerEvent) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0) return;
    const dx = e.clientX - s0.x;
    const dy = e.clientY - s0.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4 && performance.now() - s0.t < 800) {
      setPlaying(false);
      go(step + (dx < 0 ? 1 : -1));
    }
  };

  const togglePlay = () => {
    if (!playing) {
      if (step === n - 1) go(0);
      else if (progress >= 1) go(step + 1);
    }
    setPlaying((p) => !p);
  };
  const nextSpeed = () => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]);

  const proto = LABEL_PROTO[cur.packet.label] ?? 'data';

  if (variant === 'hero') {
    return (
      <div className="explorer hero-explorer" aria-label={`${scenario.title} animation`}>
        <NetworkScene scenario={scenario} step={cur} progress={progress} />
        <div className="hero-caption">
          <span className="proto-chip" style={{ background: protoVar(proto) }}>{cur.packet.label}</span>
          <span>{cur.title}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`explorer ${variant}`} onKeyDown={onKey} tabIndex={-1}>
      <div className="scene-wrap" onPointerDown={onSwipeStart} onPointerUp={onSwipeEnd} onPointerCancel={() => (swipe.current = null)}>
        <NetworkScene scenario={scenario} step={cur} progress={progress} portrait={portrait} />
        <div className="scene-step-badge">
          {step + 1} / {n}
        </div>
        {phone && <span className="swipe-hint" aria-hidden="true">Swipe to step</span>}
      </div>

      <div className="timeline" role="tablist" aria-label="Packets in this scenario">
        {scenario.steps.map((s, i) => {
          const p = LABEL_PROTO[s.packet.label] ?? 'data';
          return (
            <button
              key={i}
              role="tab"
              aria-selected={i === step}
              className={`tl-dot${i === step ? ' cur' : ''}${i < step ? ' past' : ''}`}
              style={{ '--lc': protoVar(p) } as React.CSSProperties}
              onClick={() => go(i)}
              title={`${i + 1}. ${s.title}`}
            >
              <span className="sr-only">{`${i + 1}. ${s.title}`}</span>
            </button>
          );
        })}
      </div>

      <div className="narration">
        <div className="narration-head">
          <span className="proto-chip" style={{ background: protoVar(proto) }}>{cur.packet.label}</span>
          <h3>{cur.title}</h3>
          {cur.drop !== undefined && <span className="drop-tag">Lost in transit</span>}
          {cur.capture && <span className="capture-tag" title="Where this packet was captured">Captured on: {cur.capture}</span>}
        </div>
        <p aria-live="polite">{cur.narration}</p>
      </div>

      <div className={`player${phone ? ' phone' : ''}`}>
        <button className="ctl" onClick={() => go(step - 1)} disabled={step === 0} aria-label="Previous packet">⏮</button>
        <button className="ctl play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button className="ctl" onClick={() => go(step + 1)} disabled={step === n - 1} aria-label="Next packet">⏭</button>
        <button className="ctl" onClick={() => setProgress(reduced ? 1 : 0)} aria-label="Replay this packet" title="Replay this packet">↻</button>
        {phone ? (
          <>
            <button className="ctl speed-ctl" onClick={nextSpeed} aria-label={`Speed ${speed}×, tap to change`}>{speed}×</button>
            <button className="ctl bytes-ctl" onClick={() => setSheet(true)} aria-expanded={sheet} aria-haspopup="dialog">Bytes</button>
          </>
        ) : (
          <>
            <div className="speed" role="group" aria-label="Speed">
              {SPEEDS.map((s) => (
                <button key={s} className={s === speed ? 'on' : ''} onClick={() => setSpeed(s)} aria-pressed={s === speed}>{s}×</button>
              ))}
            </div>
            <span className="player-hint">← → to step{variant === 'full' ? ' · space to play' : ''}</span>
            {variant === 'embed' && (
              <>
                <button className="btn small" onClick={() => setShowInspector((v) => !v)} aria-expanded={showInspector}>
                  {showInspector ? 'Hide bytes' : 'Inspect packet bytes'}
                </button>
                <Link className="btn small ghost" to={`/explore/${scenario.id}?step=${step + 1}`}>Open explorer ↗</Link>
              </>
            )}
          </>
        )}
      </div>
      {phone && variant === 'embed' && (
        <Link className="btn small ghost open-explorer" to={`/explore/${scenario.id}?step=${step + 1}`}>Open in the explorer ↗</Link>
      )}

      {variant === 'full' && (
        <div className="pkt-list-wrap">
          <table className="pkt-list">
            <thead>
              <tr><th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th>Length</th><th>Info</th></tr>
            </thead>
            <tbody>
              {scenario.steps.map((s, i) => {
                const p = LABEL_PROTO[s.packet.label] ?? 'data';
                return (
                  <tr
                    key={i}
                    className={`${i === step ? 'cur' : ''}${i > step ? ' future' : ''}`}
                    style={{ '--lc': protoVar(p) } as React.CSSProperties}
                    onClick={() => go(i)}
                    aria-current={i === step}
                  >
                    <td>{i + 1}</td>
                    <td>{s.time.toFixed(4)}</td>
                    <td>{s.packet.src}</td>
                    <td>{s.packet.dst}</td>
                    <td><span className="proto-chip sm" style={{ background: protoVar(p) }}>{s.packet.label}</span></td>
                    <td>{s.packet.bytes.length}</td>
                    <td className="info"><span className="pkt-route">{s.packet.src} → {s.packet.dst}</span>{s.packet.info}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!phone && showInspector && <PacketInspector packet={cur.packet} compact={variant === 'embed'} />}
      {phone && (
        <BottomSheet
          open={sheet}
          onClose={() => setSheet(false)}
          label="Packet bytes"
          header={
            <div className="sheet-head">
              <span className="proto-chip" style={{ background: protoVar(proto) }}>{cur.packet.label}</span>
              <span className="sheet-title">{step + 1}/{n} · {cur.title}</span>
              <button className="ctl sm" onClick={() => go(step - 1)} disabled={step === 0} aria-label="Previous packet">‹</button>
              <button className="ctl sm" onClick={() => go(step + 1)} disabled={step === n - 1} aria-label="Next packet">›</button>
              <button className="ctl sm" onClick={() => setSheet(false)} aria-label="Close bytes">✕</button>
            </div>
          }
        >
          <PacketInspector packet={cur.packet} compact bytesPerRow={8} />
        </BottomSheet>
      )}
    </div>
  );
}
