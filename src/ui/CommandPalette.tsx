import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { LESSONS } from '../content';
import { SCENARIOS } from '../explorer/scenarios';
import { LABS } from '../labs';
import { useProgress } from '../lib/progress';
import { Dialog } from './Dialog';
import { SearchIcon } from './icons';

interface Item {
  id: string;
  group: 'Pages' | 'Lessons' | 'Explorer' | 'Labs' | 'Actions';
  title: string;
  hint: string;
  icon: string;
  haystack: string;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  actions: { id: string; title: string; hint: string; icon: string; run: () => void }[];
}

/** ⌘K / Ctrl+K search across lessons, explorer scenarios, labs and quick actions. */
export function CommandPalette({ open, onClose, actions }: Props) {
  const navigate = useNavigate();
  const progress = useProgress();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setQuery(''); setActive(0); }
  }

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => { onClose(); navigate(to); };
    return [
      { id: 'p-home', group: 'Pages', title: 'Home', hint: 'Course overview', icon: '⌂', haystack: 'home start course', run: go('/') },
      { id: 'p-learn', group: 'Pages', title: 'All lessons', hint: 'Course outline', icon: '☰', haystack: 'lessons course modules outline', run: go('/learn') },
      { id: 'p-explore', group: 'Pages', title: 'Protocol explorer', hint: 'All packet scenarios', icon: '▶', haystack: 'explorer scenarios packets', run: go('/explore') },
      { id: 'p-labs', group: 'Pages', title: 'Interactive labs', hint: 'Hands-on tools', icon: '⚗', haystack: 'labs tools practice', run: go('/labs') },
      ...LESSONS.map((l) => ({
        id: `l-${l.id}`, group: 'Lessons' as const, title: l.title, hint: `${l.module.title} · ${l.minutes} min`,
        icon: progress.completed[l.id] ? '✓' : '§', haystack: `${l.title} ${l.summary} ${l.module.title} ${l.module.layer}`, run: go(`/learn/${l.id}`),
      })),
      ...SCENARIOS.map((s) => ({
        id: `s-${s.id}`, group: 'Explorer' as const, title: s.title, hint: s.protocols.slice(0, 4).join(' · '),
        icon: '◉', haystack: `${s.title} ${s.tagline} ${s.protocols.join(' ')} ${s.category}`, run: go(`/explore/${s.id}`),
      })),
      ...LABS.map((l) => ({ id: `b-${l.id}`, group: 'Labs' as const, title: l.title, hint: 'Lab', icon: '⚗', haystack: `${l.title} ${l.blurb}`, run: go(`/labs/${l.id}`) })),
      ...actions.map((a) => ({ ...a, group: 'Actions' as const, haystack: a.title, run: () => { onClose(); a.run(); } })),
    ];
  }, [actions, navigate, onClose, progress]);

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return items.filter((i) => i.group !== 'Lessons' || !progress.completed[i.id.slice(2)]).slice(0, 12);
    const scored = items
      .map((i) => {
        const hay = i.haystack.toLowerCase();
        const title = i.title.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return null;
        const score = terms.reduce((s, t) => s + (title.startsWith(t) ? 6 : title.includes(t) ? 3 : 1), 0);
        return { i, score };
      })
      .filter((x): x is { i: Item; score: number } => !!x)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
    // Keep each group together, ordered by its best match.
    const best = new Map<string, number>();
    scored.forEach((x) => best.set(x.i.group, Math.max(best.get(x.i.group) ?? 0, x.score)));
    return scored.sort((a, b) => (best.get(b.i.group)! - best.get(a.i.group)!) || a.i.group.localeCompare(b.i.group) || b.score - a.score).map((x) => x.i);
  }, [items, query, progress]);

  const cur = Math.min(active, Math.max(results.length - 1, 0));

  const activeId = results[cur]?.id;
  useEffect(() => {
    if (activeId) document.getElementById(`pi-${activeId}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((cur + 1) % Math.max(results.length, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((cur - 1 + results.length) % Math.max(results.length, 1)); }
    else if (e.key === 'Enter' && results[cur]) { e.preventDefault(); results[cur].run(); }
  };

  return (
    <Dialog open={open} onClose={onClose} label="Search NetLearn" className="palette">
      <div className="palette-search">
        <span className="palette-glyph"><SearchIcon size={20} /></span>
        <input
          autoFocus
          className="palette-input"
          placeholder="Search lessons, scenarios, labs…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKey}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results[cur] ? `pi-${results[cur].id}` : undefined}
          aria-label="Search"
        />
        <kbd className="kbd palette-esc">Esc</kbd>
        <button type="button" className="palette-cancel" onClick={onClose}>Cancel</button>
      </div>
      <ul id="palette-list" className="palette-list" role="listbox" aria-label="Results">
        {results.map((r, idx) => {
          const header = idx === 0 || results[idx - 1].group !== r.group ? r.group : null;
          return (
            <li key={r.id} role="presentation">
              {header && <div className="palette-group" aria-hidden="true">{header}</div>}
              <div
                id={`pi-${r.id}`}
                role="option"
                aria-selected={idx === cur}
                className={`palette-item${idx === cur ? ' on' : ''}`}
                onPointerMove={() => idx !== cur && setActive(idx)}
                onClick={r.run}
              >
                <span className="palette-icon" aria-hidden="true">{r.icon}</span>
                <span className="palette-title">{r.title}</span>
                <span className="palette-hint">{r.hint}</span>
              </div>
            </li>
          );
        })}
        {!results.length && <li className="palette-empty">Nothing matches “{query}”.</li>}
      </ul>
      <div className="palette-foot"><span><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> move</span><span><kbd className="kbd">↵</kbd> open</span></div>
    </Dialog>
  );
}
