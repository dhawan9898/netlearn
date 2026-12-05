import { useState } from 'react';
import { recordQuiz } from '../lib/progress';

export interface Question {
  q: string;
  options: string[];
  answer: number;
  why: string;
}

export function Quiz({ id, questions }: { id: string; questions: Question[] }) {
  const [picked, setPicked] = useState<(number | null)[]>(() => questions.map(() => null));
  const [submitted, setSubmitted] = useState(false);

  const allAnswered = picked.every((p) => p !== null);
  const score = picked.filter((p, i) => p === questions[i].answer).length;

  function submit() {
    setSubmitted(true);
    recordQuiz(id, score, questions.length);
  }

  function retry() {
    setPicked(questions.map(() => null));
    setSubmitted(false);
  }

  return (
    <section className="quiz" aria-labelledby={`${id}-quiz`}>
      <h2 id={`${id}-quiz`}>Check your understanding</h2>
      <ol className="quiz-list">
        {questions.map((question, qi) => (
          <li key={qi} className="quiz-q">
            <fieldset disabled={submitted}>
              <legend>
                <span className="quiz-num">Question {qi + 1} of {questions.length}</span>
                {question.q}
              </legend>
              {question.options.map((opt, oi) => {
                const isPicked = picked[qi] === oi;
                const state = submitted
                  ? oi === question.answer
                    ? 'correct'
                    : isPicked
                      ? 'wrong'
                      : ''
                  : isPicked
                    ? 'picked'
                    : '';
                return (
                  <label key={oi} className={`quiz-opt ${state}`}>
                    <input
                      type="radio"
                      name={`${id}-${qi}`}
                      checked={isPicked}
                      onChange={() => setPicked((p) => p.map((v, i) => (i === qi ? oi : v)))}
                    />
                    <span>{opt}</span>
                    {submitted && oi === question.answer && <span className="sr-only"> (correct answer)</span>}
                  </label>
                );
              })}
            </fieldset>
            {submitted && (
              <p className={`quiz-why ${picked[qi] === question.answer ? 'ok' : 'bad'}`}>
                <strong>{picked[qi] === question.answer ? 'Correct. ' : 'Not quite. '}</strong>
                {question.why}
              </p>
            )}
          </li>
        ))}
      </ol>
      <div className="quiz-actions">
        {!submitted ? (
          <button className="btn primary" disabled={!allAnswered} onClick={submit}>
            {allAnswered ? 'Check answers' : `Answer all ${questions.length} questions`}
          </button>
        ) : (
          <>
            <p className="quiz-score" role="status">
              You scored {score} of {questions.length}.
              {score === questions.length ? ' Nice work.' : ' Review the explanations above and try again.'}
            </p>
            <button className="btn" onClick={retry}>
              Try again
            </button>
          </>
        )}
      </div>
    </section>
  );
}
