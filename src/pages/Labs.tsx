import { Link, useParams } from 'react-router-dom';
import { LABS, labById } from '../labs';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';

export function LabsIndex() {
  useDocumentTitle('Labs');
  return (
    <div className="page">
      <h1>Interactive labs</h1>
      <p className="lead">Hands-on tools to build intuition. Each one also appears inside the lesson it belongs to.</p>
      <div className="lab-grid">
        {LABS.map((lab) => (
          <Link key={lab.id} to={`/labs/${lab.id}`} className="card lab-card glass-hover">
            <h2 className="h3">{lab.title}</h2>
            <p className="muted">{lab.blurb}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function LabPage() {
  const { labId = '' } = useParams();
  const lab = labById(labId);
  useDocumentTitle(lab?.title ?? 'Not found');
  if (!lab) return <NotFound />;
  const { Component } = lab;
  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/labs">Labs</Link>
      </nav>
      <h1>{lab.title}</h1>
      <p className="lead">{lab.blurb}</p>
      <div className="lab-full"><Component key={lab.id} /></div>
    </div>
  );
}
