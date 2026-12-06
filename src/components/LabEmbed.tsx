import { Link } from 'react-router-dom';
import { labById } from '../labs';

export function LabEmbed({ id }: { id: string }) {
  const lab = labById(id);
  if (!lab) return null;
  const { Component } = lab;
  return (
    <section className="lab-embed" aria-label={`Interactive lab: ${lab.title}`}>
      <header className="lab-embed-head">
        <span className="lab-kicker">Try it</span>
        <h3>{lab.title}</h3>
        <Link to={`/labs/${lab.id}`} className="small">Open full screen</Link>
      </header>
      <Component />
    </section>
  );
}
