import type { ReactNode } from 'react';
import { useMedia } from '../lib/useMedia';

export interface SeqMessage {
  from: number;
  to: number;
  label: string;
  tone?: 'a' | 'b' | 'c' | 'warn';
}

/**
 * A ladder (sequence) diagram. Shows the first `visible` messages so a stepper
 * can reveal them one at a time.
 */
export function Sequence({
  actors,
  messages,
  visible = messages.length,
  current,
}: {
  actors: string[];
  messages: SeqMessage[];
  visible?: number;
  current?: number;
}) {
  // Phones: a narrower canvas so the ladder fits the screen at a readable size instead of scrolling sideways.
  // With more than three actors the labels would get too small, so those keep the wide canvas and scroll.
  const phone = useMedia('(max-width: 640px)');
  const fit = phone && actors.length <= 3;
  const width = fit ? 380 : 640;
  const pad = fit ? 58 : 70;
  const colGap = actors.length > 1 ? (width - pad * 2) / (actors.length - 1) : 0;
  const x = (i: number) => pad + i * colGap;
  const rowH = 44;
  const top = 46;
  const height = top + messages.length * rowH + 20;
  const boxW = Math.min(116, actors.length > 1 ? colGap - 8 : 116);

  return (
    <svg
      className={`seq${phone && !fit ? ' wide' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Sequence diagram between ${actors.join(', ')}`}
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
        </marker>
      </defs>
      {actors.map((a, i) => (
        <g key={a}>
          <rect x={x(i) - boxW / 2} y={6} width={boxW} height={28} rx={6} className="seq-actor" />
          <text x={x(i)} y={25} textAnchor="middle" className="seq-actor-text">
            {a}
          </text>
          <line x1={x(i)} y1={34} x2={x(i)} y2={height - 8} className="seq-life" />
        </g>
      ))}
      {messages.slice(0, visible).map((m, i) => {
        const y = top + i * rowH + 18;
        const x1 = x(m.from);
        const x2 = x(m.to);
        const self = m.from === m.to;
        return (
          <g key={i} className={`seq-msg tone-${m.tone ?? 'a'}${current === i ? ' current' : ''}`}>
            {self ? (
              <path d={`M${x1},${y - 8} h30 v16 h-30`} fill="none" markerEnd="url(#arrow)" />
            ) : (
              <line x1={x1} y1={y} x2={x2 + (x2 > x1 ? -2 : 2)} y2={y} markerEnd="url(#arrow)" />
            )}
            <text
              x={self ? x1 + 36 : (x1 + x2) / 2}
              y={self ? y + 4 : y - 7}
              textAnchor={self ? 'start' : 'middle'}
              className="seq-label"
            >
              {m.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function StepControls({
  step,
  total,
  onStep,
  children,
}: {
  step: number;
  total: number;
  onStep: (n: number) => void;
  children?: ReactNode;
}) {
  return (
    <div className="step-controls">
      <button className="btn" onClick={() => onStep(0)} disabled={step === 0} aria-label="Restart">
        ⟲ Restart
      </button>
      <button className="btn" onClick={() => onStep(step - 1)} disabled={step === 0}>
        ← Back
      </button>
      <span className="step-count" aria-live="polite">
        Step {step + 1} of {total}
      </span>
      <button className="btn primary" onClick={() => onStep(step + 1)} disabled={step >= total - 1}>
        Next →
      </button>
      {children}
    </div>
  );
}
