import { useMemo } from 'react';
import { NodeIcon } from './icons';
import { LABEL_PROTO, protoVar } from './colors';
import type { Scenario, Step } from './scenarios';
import './protocols.css';

interface Pt { x: number; y: number }

function pointAt(points: Pt[], t: number): Pt {
  if (points.length === 1) return points[0];
  const segs = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  const total = segs.reduce((a, b) => a + b, 0);
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const r = segs[i] === 0 ? 0 : Math.min(1, d / segs[i]);
      return { x: points[i].x + (points[i + 1].x - points[i].x) * r, y: points[i].y + (points[i + 1].y - points[i].y) * r };
    }
    d -= segs[i];
  }
  return points[points.length - 1];
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Portrait phones: turn the left-to-right topology into a top-to-bottom one so nodes stay big
 * enough to read. x becomes y (compressed so neighbours sit ~130 units apart) and y becomes x.
 */
function portraitLayout(nodes: Scenario['nodes']) {
  // Only nodes on roughly the same row can collide once stacked, so size the squeeze from those pairs.
  let minGap = 260;
  for (const a of nodes) for (const b of nodes) {
    const gap = b.x - a.x;
    if (gap > 0 && Math.abs(a.y - b.y) < 90) minGap = Math.min(minGap, gap);
  }
  const k = Math.min(1, Math.max(0.5, 130 / minGap));
  const minX = Math.min(...nodes.map((n) => n.x));
  const ys = nodes.map((n) => n.y);
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const laid = nodes.map((n) => ({ ...n, x: 200 + (n.y - cy), y: 60 + (n.x - minX) * k }));
  const lx = laid.map((n) => n.x);
  const half = Math.max(180, (Math.max(...lx) - Math.min(...lx)) / 2 + 95);
  const h = Math.max(...laid.map((n) => n.y)) + 95;
  return { nodes: laid, box: { x: 200 - half, y: 0, w: half * 2, h } };
}

export function NetworkScene({ scenario, step, progress, portrait = false }: { scenario: Scenario; step: Step; progress: number; portrait?: boolean }) {
  const layout = useMemo(
    () => (portrait ? portraitLayout(scenario.nodes) : { nodes: scenario.nodes, box: { x: 0, y: 0, w: 1000, h: 400 } }),
    [scenario, portrait],
  );
  const { box } = layout;
  const byId = Object.fromEntries(layout.nodes.map((n) => [n.id, n]));
  const proto = LABEL_PROTO[step.packet.label] ?? 'data';
  const color = protoVar(proto);
  const activeLinks = new Set<string>();
  const endpoints = new Set<string>();
  step.paths.forEach((path) => {
    path.slice(1).forEach((id, i) => {
      activeLinks.add(`${path[i]}|${id}`);
      activeLinks.add(`${id}|${path[i]}`);
    });
    endpoints.add(path[0]);
    if (progress >= 1 && step.drop === undefined) endpoints.add(path[path.length - 1]);
  });
  // A dropped packet only travels part of its path, then a cross marks where it was lost.
  const reach = step.drop ?? 1;
  const t = ease(progress) * reach;
  const lost = step.drop !== undefined && progress >= 1;
  const label = step.packet.label;
  const w = label.length * 8.5 + 22;

  return (
    <svg className={`scene${portrait ? ' portrait' : ''}`} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label={`Network diagram: ${step.title}`}>
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" className="scene-grid" />
        </pattern>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="url(#grid)" />

      {scenario.links.map(([a, b]) => {
        const A = byId[a];
        const B = byId[b];
        const active = activeLinks.has(`${a}|${b}`);
        return (
          <g key={`${a}-${b}`}>
            <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} className="scene-link" />
            {active && <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} className="scene-link-active" style={{ stroke: color }} />}
          </g>
        );
      })}

      {layout.nodes.map((n) => {
        const on = endpoints.has(n.id);
        return (
          <g key={n.id} transform={`translate(${n.x},${n.y})`} className={`scene-node${on ? ' on' : ''}`} style={on ? ({ '--glow': color } as React.CSSProperties) : undefined}>
            <circle r={38} className="scene-node-halo" />
            <circle r={32} className="scene-node-bg" />
            <g className="scene-icon">
              <NodeIcon kind={n.kind} />
            </g>
            <text y={56} textAnchor="middle" className="scene-label">{n.label}</text>
            <text y={72} textAnchor="middle" className="scene-sub">{n.sub}</text>
          </g>
        );
      })}

      {step.paths.map((path, i) => {
        const pts = path.map((id) => byId[id]);
        const trail = [0.05, 0.1, 0.15].map((d) => pointAt(pts, Math.max(0, t - d)));
        const pos = pointAt(pts, t);
        if (lost) {
          return (
            <g key={i} transform={`translate(${pos.x},${pos.y})`} className="scene-drop" aria-label="Packet lost here">
              <circle r={16} />
              <path d="M-7 -7 L7 7 M7 -7 L-7 7" />
            </g>
          );
        }
        return (
          <g key={i} className="packet" style={{ opacity: progress >= 1 ? 0.0 : 1 }}>
            {progress > 0 && trail.map((p, k) => <circle key={k} cx={p.x} cy={p.y} r={5 - k * 1.3} fill={color} opacity={0.5 - k * 0.14} />)}
            <g transform={`translate(${pos.x},${pos.y})`} filter="url(#glow)">
              <rect x={-w / 2} y={-13} width={w} height={26} rx={13} fill={color} />
              <text textAnchor="middle" y={5} className="packet-label">{label}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
