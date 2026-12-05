import { Link, useParams } from 'react-router-dom';
import { LESSONS, lessonById } from '../content';
import { Quiz } from '../components/Quiz';
import { setCompleted, useProgress } from '../lib/progress';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';

export function LessonPage() {
  const { lessonId = '' } = useParams();
  const lesson = lessonById(lessonId);
  const progress = useProgress();
  useDocumentTitle(lesson?.title ?? 'Not found');
  if (!lesson) return <NotFound />;

  const prev = LESSONS[lesson.index - 1];
  const next = LESSONS[lesson.index + 1];
  const done = !!progress.completed[lesson.id];
  const best = progress.quiz[lesson.id];
  const Body = lesson.body;

  return (
    <article className="page lesson" key={lesson.id}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <span>{lesson.module.title}</span>
      </nav>
      <header className="lesson-head">
        <p className="kicker">{lesson.module.layer} · Lesson {lesson.index + 1} of {LESSONS.length} · {lesson.minutes} min</p>
        <h1>{lesson.title}</h1>
        <p className="lead">{lesson.summary}</p>
      </header>

      <div className="prose">
        <Body />
      </div>

      <Quiz key={lesson.id} id={lesson.id} questions={lesson.quiz} />
      {best && <p className="small muted">Best quiz score: {best.score} / {best.total}</p>}

      <div className="complete-row">
        <button className={`btn ${done ? '' : 'primary'}`} onClick={() => setCompleted(lesson.id, !done)} aria-pressed={done}>
          {done ? '✓ Completed · mark as not done' : 'Mark lesson as complete'}
        </button>
      </div>

      <nav className="pager" aria-label="Lesson navigation">
        {prev ? (
          <Link to={`/learn/${prev.id}`} className="pager-link">
            <span className="small muted">← Previous</span>
            <span>{prev.title}</span>
          </Link>
        ) : <span />}
        {next ? (
          <Link to={`/learn/${next.id}`} className="pager-link right" onClick={() => !done && setCompleted(lesson.id, true)}>
            <span className="small muted">Next →</span>
            <span>{next.title}</span>
          </Link>
        ) : (
          <Link to="/labs" className="pager-link right">
            <span className="small muted">You finished the course →</span>
            <span>Practise in the labs</span>
          </Link>
        )}
      </nav>
    </article>
  );
}
