import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  open: boolean;
  onClose: () => void;
  label: string;
  /** Sticky header (title, actions). The drag handle sits above it. */
  header?: ReactNode;
  children: ReactNode;
}

/**
 * Non-modal glass bottom sheet for phones. It covers the lower part of the screen so the content
 * above (the network map) stays visible. Drag the handle down to close, up to expand; Escape closes.
 * Portalled to body so its backdrop-filter blurs the page and not a parent surface.
 */
export function BottomSheet({ open, onClose, label, header, children }: Props) {
  const [tall, setTall] = useState(false);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    sheet.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  // Capture only once the finger actually moves, so taps on the header buttons still click.
  const onDown = (e: React.PointerEvent) => { start.current = e.clientY; };
  const onMove = (e: React.PointerEvent) => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    if (!drag && Math.abs(dy) < 6) return;
    const el = e.currentTarget as HTMLElement;
    if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
    setDrag(dy || 1);
  };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag > 80) { if (tall) setTall(false); else onClose(); }
    else if (drag < -60) setTall(true);
    setDrag(0);
  };

  return createPortal(
    <div
      ref={sheet}
      className={`sheet glass-pop${tall ? ' tall' : ''}${drag ? ' dragging' : ''}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={drag ? { transform: `translateY(${Math.max(-40, drag)}px)` } : undefined}
    >
      <div className="sheet-grip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <button type="button" className="sheet-handle" aria-label={tall ? 'Shrink panel' : 'Expand panel'} onClick={() => setTall((t) => !t)} />
        {header}
      </div>
      <div className="sheet-body">{children}</div>
    </div>,
    document.body,
  );
}
