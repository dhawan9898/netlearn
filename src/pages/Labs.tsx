import { Link, useParams } from 'react-router-dom';
import { LABS, LAB_TOPICS, labById } from '../labs';
import { LabCard } from './catalog';
import { lessonById } from '../content';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';

export function LabsIndex() {
  useDocumentTitle('Labs');
  return (
    <div className="page wide">
      <p className="kicker">Labs</p>
      <h1>Interactive labs</h1>
      <p className="lead">Hands-on tools to build intuition. Each one also appears inside the lesson it belongs to.</p>
      {LAB_TOPICS.map((t) => {
        const list = LABS.filter((l) => l.topic === t);
        if (!list.length) return null;
        return (
          <section key={t} className="scenario-group" aria-label={t}>
            <div className="group-head"><h2>{t} <span className="fcount">{list.length}</span></h2></div>
            <div className="lab-grid">
              {list.map((lab) => <LabCard key={lab.id} lab={lab} showTopic={false} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function LabPage() {
  const { labId = '' } = useParams();
  const lab = labById(labId);
  useDocumentTitle(lab?.title ?? 'Not found');
  if (!lab) return <NotFound />;
  const { Component } = lab;
  const lesson = lab.lesson ? lessonById(lab.lesson) : undefined;
  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/labs">Labs</Link> <span aria-hidden="true">/</span> <span>{lab.topic}</span>
      </nav>
      <h1>{lab.title}</h1>
      <p className="lead">{lab.blurb}</p>
      {lesson && <p className="small muted">Goes with the lesson <Link to={`/learn/${lesson.id}`}>{lesson.title}</Link>.</p>}
      <div className="lab-full"><Component key={lab.id} /></div>
    </div>
  );
}
