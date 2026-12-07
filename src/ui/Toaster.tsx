import { dismissToast, useToasts } from './toast';

const ICON = { ok: '✓', info: 'i', warn: '!' } as const;

/** Glass toasts stacked at the bottom right. Announced politely to screen readers. */
export function Toaster() {
  const list = useToasts();
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast glass-pop tone-${t.tone ?? 'info'}${t.leaving ? ' leaving' : ''}`}>
          <span className="toast-icon" aria-hidden="true">{ICON[t.tone ?? 'info']}</span>
          <div className="toast-text">
            <strong>{t.title}</strong>
            {t.body && <span>{t.body}</span>}
          </div>
          <button className="toast-x" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">✕</button>
        </div>
      ))}
    </div>
  );
}
