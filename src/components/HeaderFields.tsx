import { useState } from 'react';

export interface Field {
  name: string;
  bits: number;
  desc: string;
}

/**
 * Draws a protocol header as rows of 32 bits, the way RFCs do.
 * Fields wider than the remaining space in a row wrap onto the next row.
 * Click a field to read what it does.
 */
export function HeaderFields({ title, fields, rowBits = 32 }: { title: string; fields: Field[]; rowBits?: number }) {
  const [selected, setSelected] = useState<number | null>(null);

  const rows: { field: number; bits: number; cont: boolean }[][] = [[]];
  let used = 0;
  fields.forEach((f, i) => {
    let remaining = f.bits;
    let cont = false;
    while (remaining > 0) {
      const space = rowBits - used;
      const take = Math.min(space, remaining);
      rows[rows.length - 1].push({ field: i, bits: take, cont });
      used += take;
      remaining -= take;
      cont = true;
      if (used === rowBits) {
        rows.push([]);
        used = 0;
      }
    }
  });
  if (rows[rows.length - 1].length === 0) rows.pop();

  const sel = selected === null ? null : fields[selected];

  return (
    <figure className="header-fields">
      <figcaption>{title}</figcaption>
      <div className="hf-scale" aria-hidden="true">
        <span>0</span>
        <span>8</span>
        <span>16</span>
        <span>24</span>
        <span>{rowBits - 1}</span>
      </div>
      <div className="hf-rows">
        {rows.map((row, r) => (
          <div className="hf-row" key={r} style={{ gridTemplateColumns: `repeat(${rowBits}, 1fr)` }}>
            {row.map((cell, c) => {
              const f = fields[cell.field];
              return (
                <button
                  type="button"
                  key={c}
                  className={`hf-cell${selected === cell.field ? ' active' : ''}`}
                  style={{ gridColumn: `span ${cell.bits}` }}
                  onClick={() => setSelected(selected === cell.field ? null : cell.field)}
                  aria-pressed={selected === cell.field}
                  title={`${f.name} (${f.bits} bits)`}
                >
                  <span className="hf-name">{cell.cont ? `${f.name} (cont.)` : f.name}</span>
                  {!cell.cont && <span className="hf-bits">{f.bits}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="hf-detail" aria-live="polite">
        {sel ? (
          <>
            <strong>{sel.name}</strong> · {sel.bits} bits ({sel.bits % 8 === 0 ? `${sel.bits / 8} byte${sel.bits === 8 ? '' : 's'}` : 'sub-byte'})
            <p>{sel.desc}</p>
          </>
        ) : (
          <p className="muted">Click any field to see what it does.</p>
        )}
      </div>
    </figure>
  );
}
