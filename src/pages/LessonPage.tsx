import { Link, useParams } from 'react-router-dom';
import { LESSONS, lessonById } from '../content';
import { Quiz } from '../components/Quiz';
import { setCompleted, useProgress } from '../lib/progress';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { NotFound } from './NotFound';
import { Explorer } from '../explorer/Explorer';

// Lessons that have a matching animated scenario: [scenario id, starting packet index].
const WATCH: Record<string, [string, number]> = {
  encapsulation: ['web', 4],
  ethernet: ['web', 0],
  arp: ['web', 0],
  ipv4: ['web', 2],
  'nat-icmp': ['traceroute', 2],
  'ports-udp': ['web', 2],
  tcp: ['web', 4],
  'tcp-control': ['web', 10],
  dhcp: ['dhcp', 0],
  dns: ['web', 2],
  'http-tls': ['web', 7],
  'type-a-url': ['web', 0],
  wifi: ['wifi', 0],
  'tunnels-overlays': ['vxlan', 1],
  'network-ops': ['netops', 0],
  'realtime-apps': ['voip', 0],
};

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
        <Link to="/">Home</Link> <span aria-hidden="true">/</span> <Link to="/learn">Lessons</Link> <span aria-hidden="true">/</span> <Link to={`/learn?m=${lesson.module.id}`}>{lesson.module.title}</Link>
      </nav>
      <header className="lesson-head">
        <p className="kicker">{lesson.module.layer} · Lesson {lesson.index + 1} of {LESSONS.length} · {lesson.minutes} min</p>
        <h1>{lesson.title}</h1>
        <p className="lead">{lesson.summary}</p>
      </header>

      {WATCH[lesson.id] && (
        <section className="watch" aria-label="Watch it happen">
          <div className="watch-head"><span className="lab-kicker">Watch it happen</span><span className="muted small">Real packets, decoded byte by byte</span></div>
          <Explorer key={lesson.id} scenarioId={WATCH[lesson.id][0]} startAt={WATCH[lesson.id][1]} variant="embed" />
        </section>
      )}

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
          <Link to={`/learn/${prev.id}`} className="glass-hover pager-link">
            <span className="small muted">← Previous</span>
            <span>{prev.title}</span>
          </Link>
        ) : <span />}
        {next ? (
          <Link to={`/learn/${next.id}`} className="glass-hover pager-link right" onClick={() => !done && setCompleted(lesson.id, true)}>
            <span className="small muted">Next →</span>
            <span>{next.title}</span>
          </Link>
        ) : (
          <Link to="/labs" className="glass-hover pager-link right">
            <span className="small muted">You finished the course →</span>
            <span>Practise in the labs</span>
          </Link>
        )}
      </nav>
    </article>
  );
}
