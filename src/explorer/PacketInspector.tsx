import { useState } from 'react';
import type { Field, Layer, Packet } from './packets';
import { protoVar } from './colors';

interface Sel { start: number; length: number; key: string }

// Hover previews only make sense with a mouse; on touch, a tap pins the selection instead
// (emulated mouseenter on touch would leave a stuck highlight).
const mouse = (fn: () => void) => (e: React.PointerEvent) => { if (e.pointerType === 'mouse') fn(); };

function FieldRow({ f, depth, sel, onSel, k }: { f: Field; depth: number; sel: Sel | null; onSel: (s: Sel | null, pin?: boolean) => void; k: string }) {
  const [open, setOpen] = useState(false);
  const active = sel?.key === k;
  return (
    <li>
      <div
        className={`tree-row${active ? ' active' : ''}`}
        style={{ paddingLeft: 12 + depth * 16 }}
        onPointerEnter={mouse(() => onSel({ start: f.start, length: f.length, key: k }))}
        onPointerLeave={mouse(() => onSel(null))}
        onClick={() => {
          onSel({ start: f.start, length: f.length, key: k }, true);
          if (f.children) setOpen((o) => !o);
        }}
        title={f.desc}
      >
        {f.children ? <span className="tw">{open ? '▾' : '▸'}</span> : <span className="tw" />}
        <span className="tree-name">{f.name}:</span> <span className="tree-val">{f.value}</span>
      </div>
      {active && f.desc && <div className="tree-desc" style={{ marginLeft: 30 + depth * 16 }}>{f.desc}</div>}
      {open && f.children && (
        <ul>
          {f.children.map((c, i) => <FieldRow key={i} f={c} depth={depth + 1} sel={sel} onSel={onSel} k={`${k}.${i}`} />)}
        </ul>
      )}
    </li>
  );
}

function LayerBlock({ layer, li, sel, onSel, defaultOpen }: { layer: Layer; li: number; sel: Sel | null; onSel: (s: Sel | null, pin?: boolean) => void; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <li className="tree-layer" style={{ '--lc': protoVar(layer.proto) } as React.CSSProperties}>
      <button
        type="button"
        className="tree-layer-head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onPointerEnter={mouse(() => onSel({ start: layer.start, length: layer.length, key: `L${li}` }))}
        onPointerLeave={mouse(() => onSel(null))}
      >
        <span className="tw">{open ? '▾' : '▸'}</span>
        <span className="layer-name">{layer.name}</span>
        <span className="layer-sum">{layer.summary}</span>
        <span className="layer-len">{layer.length} B</span>
      </button>
      {open && (
        <ul>
          {layer.fields.map((f, i) => <FieldRow key={i} f={f} depth={1} sel={sel} onSel={onSel} k={`L${li}.${i}`} />)}
        </ul>
      )}
    </li>
  );
}

/** Human label for a selection key like "L2.3.1" (layer 2, field 3, child 1). */
function describe(packet: Packet, key?: string): { path: string; value?: string; proto: string } | null {
  if (!key) return null;
  const [l, ...idx] = key.slice(1).split('.').map(Number);
  const layer = packet.layers[l];
  if (!layer) return null;
  let f: Field | undefined;
  let list: Field[] | undefined = layer.fields;
  const names = [layer.name.split(' ').length > 3 ? layer.proto.toUpperCase() : layer.name];
  for (const i of idx) {
    f = list?.[i];
    if (!f) break;
    names.push(f.name);
    list = f.children;
  }
  return { path: names.join(' › '), value: f?.value, proto: layer.proto };
}

export function PacketInspector({ packet, compact = false, bytesPerRow = 16 }: { packet: Packet; compact?: boolean; bytesPerRow?: 8 | 16 }) {
  const [hover, setHover] = useState<Sel | null>(null);
  const [pinned, setPinned] = useState<Sel | null>(null);
  const sel = hover ?? pinned;
  const onSel = (s: Sel | null, pin?: boolean) => (pin ? setPinned(s) : setHover(s));

  const layerOf = (i: number) => packet.layers.findIndex((l) => i >= l.start && i < l.start + l.length);
  const fieldAt = (i: number): Sel | null => {
    for (const [li, l] of packet.layers.entries()) {
      const fi = l.fields.findIndex((f) => i >= f.start && i < f.start + f.length);
      if (fi >= 0) return { start: l.fields[fi].start, length: l.fields[fi].length, key: `L${li}.${fi}` };
    }
    return null;
  };
  const picked = describe(packet, pinned?.key);
  const per = bytesPerRow;
  const rows = Math.ceil(packet.bytes.length / per);
  const total = packet.bytes.length;

  return (
    <div className={`inspector${compact ? ' compact' : ''}`}>
      <div className="stackbar" aria-label="Encapsulation: bytes per layer">
        {packet.layers.map((l, i) => (
          <div
            key={i}
            className="stackbar-seg"
            style={{ flexGrow: Math.max(l.length, total * 0.06), background: protoVar(l.proto) }}
            title={`${l.name}: ${l.length} bytes`}
            onPointerEnter={mouse(() => setHover({ start: l.start, length: l.length, key: `L${i}` }))}
            onPointerLeave={mouse(() => setHover(null))}
            onClick={() => setPinned({ start: l.start, length: l.length, key: `L${i}` })}
          >
            <span>{l.proto.toUpperCase()}</span>
            <small>{l.length}B</small>
          </div>
        ))}
      </div>
      <div className="inspector-panes">
        <ul className="tree" key={packet.info}>
          <li className="tree-frame">Frame: {total} bytes on wire ({total * 8} bits)</li>
          {packet.layers.map((l, i) => (
            <LayerBlock key={i} layer={l} li={i} sel={sel} onSel={onSel} defaultOpen={i === packet.layers.length - 1 || packet.layers.length <= 2} />
          ))}
        </ul>
        <div className={`hex per-${per}`} onPointerLeave={mouse(() => setHover(null))}>
          {picked && (
            <div className="hex-sel" style={{ '--lc': protoVar(picked.proto) } as React.CSSProperties}>
              <b>{picked.path}</b>{picked.value && <>: <span>{picked.value}</span></>}
              <small>bytes {pinned!.start}–{pinned!.start + pinned!.length - 1}</small>
            </div>
          )}
          {Array.from({ length: rows }, (_, r) => {
            const slice = Array.from(packet.bytes.slice(r * per, r * per + per));
            return (
              <div className="hex-row" key={r}>
                <span className="hex-off">{(r * per).toString(16).padStart(4, '0')}</span>
                <span className="hex-bytes">
                  {slice.map((b, j) => {
                    const i = r * per + j;
                    const on = sel && i >= sel.start && i < sel.start + sel.length;
                    const li = layerOf(i);
                    return (
                      <span
                        key={j}
                        className={`hb${on ? ' on' : ''}${j === 8 && per === 16 ? ' gap' : ''}`}
                        style={{ '--lc': protoVar(packet.layers[li]?.proto ?? 'data') } as React.CSSProperties}
                        onPointerEnter={mouse(() => setHover(fieldAt(i)))}
                        onClick={() => setPinned(fieldAt(i))}
                      >
                        {b.toString(16).padStart(2, '0')}
                      </span>
                    );
                  })}
                </span>
                <span className="hex-ascii">
                  {slice.map((b, j) => {
                    const i = r * per + j;
                    const on = sel && i >= sel.start && i < sel.start + sel.length;
                    return <span key={j} className={on ? 'on' : ''}>{b >= 32 && b < 127 ? String.fromCharCode(b) : '·'}</span>;
                  })}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
