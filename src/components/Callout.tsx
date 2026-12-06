import type { ReactNode } from 'react';

type Kind = 'note' | 'tip' | 'warn' | 'key';
const LABELS: Record<Kind, string> = {
  note: 'Note',
  tip: 'Tip',
  warn: 'Common mistake',
  key: 'Key idea',
};

export function Callout({ kind = 'note', title, children }: { kind?: Kind; title?: string; children: ReactNode }) {
  return (
    <aside className={`callout callout-${kind}`}>
      <div className="callout-title">{title ?? LABELS[kind]}</div>
      <div>{children}</div>
    </aside>
  );
}
