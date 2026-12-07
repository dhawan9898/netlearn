import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}

/**
 * Liquid glass modal built on the native <dialog>: focus is trapped and restored by the
 * browser, Escape closes it, and it animates in and out (the exit waits for the animation).
 */
export function Dialog({ open, onClose, label, className = '', children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  if (open && !mounted) setMounted(true);
  if (!open && mounted && !closing) setClosing(true);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setClosing(false);
      d.showModal();
    }
  }, [open, mounted]);

  useEffect(() => {
    if (!closing) return;
    const d = ref.current;
    const done = () => {
      d?.close();
      setClosing(false);
      setMounted(false);
    };
    const reduced = getComputedStyle(document.documentElement).getPropertyValue('--motion-scale').trim() === '0';
    const t = setTimeout(done, reduced ? 0 : 220);
    return () => clearTimeout(t);
  }, [closing]);

  if (!mounted) return null;
  return (
    <dialog
      ref={ref}
      className={`glass-dialog ${className}${closing ? ' closing' : ''}`}
      aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="glass-dialog-body refract">{children}</div>
    </dialog>
  );
}
