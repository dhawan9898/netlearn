import { useRef, useState } from 'react';
import { Explorer } from '../Explorer';
import { ProtocolPrimer } from './ProtocolPrimer';
import { explainerFor, hasSeenPrimer, markPrimerSeen } from './index';

interface Props {
  scenarioId: string;
  startAt: number;
  /** Open straight on the simulation, e.g. when a link points at a specific packet. */
  skipPrimer?: boolean;
}

/** The explainer first, then the simulation. On later visits the explainer starts collapsed above the player. */
export function LearnThenSimulate({ scenarioId, startAt, skipPrimer }: Props) {
  const explainer = explainerFor(scenarioId);
  const [started, setStarted] = useState(() => !explainer || !!skipPrimer || hasSeenPrimer(scenarioId));
  const [open, setOpen] = useState(!started);
  const simRef = useRef<HTMLDivElement>(null);

  const start = () => {
    markPrimerSeen(scenarioId);
    setStarted(true);
    setOpen(false);
    requestAnimationFrame(() => simRef.current?.scrollIntoView({ block: 'start' }));
  };

  return (
    <>
      {explainer && <ProtocolPrimer explainer={explainer} started={started} open={open} onToggle={() => setOpen((o) => !o)} onStart={start} />}
      {started && (
        <div ref={simRef} className="primer-sim">
          <Explorer scenarioId={scenarioId} startAt={startAt} variant="full" autoplay={false} />
        </div>
      )}
    </>
  );
}
