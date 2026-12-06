import { useState } from 'react';
import { formatIPv4, parseIPv4, subnetInfo } from '../lib/ip';

type Ask = 'network' | 'broadcast' | 'hosts' | 'firstHost' | 'lastHost';
const ASK_TEXT: Record<Ask, string> = {
  network: 'What is the network address?',
  broadcast: 'What is the broadcast address?',
  hosts: 'How many usable hosts does this subnet have?',
  firstHost: 'What is the first usable host?',
  lastHost: 'What is the last usable host?',
};

interface Problem {
  address: number;
  prefix: number;
  ask: Ask;
}

function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function makeProblem(): Problem {
  const bases = [
    () => (10 << 24) + randInt(0, 0xffffff),
    () => (((172 << 24) >>> 0) + ((16 + randInt(0, 15)) << 16) + randInt(0, 0xffff)) >>> 0,
    () => (((192 << 24) >>> 0) + (168 << 16) + randInt(0, 0xffff)) >>> 0,
  ];
  const address = bases[randInt(0, 2)]() >>> 0;
  const prefix = randInt(17, 30);
  const asks: Ask[] = ['network', 'broadcast', 'hosts', 'firstHost', 'lastHost'];
  return { address, prefix, ask: asks[randInt(0, asks.length - 1)] };
}

export function SubnetPractice() {
  const [problem, setProblem] = useState<Problem>(makeProblem);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<null | { ok: boolean; expected: string }>(null);
  const [streak, setStreak] = useState(0);

  const info = subnetInfo(problem.address, problem.prefix);
  const expected = problem.ask === 'hosts' ? String(info.usableHosts) : (info[problem.ask] as string);

  function check(e: React.FormEvent) {
    e.preventDefault();
    let ok: boolean;
    if (problem.ask === 'hosts') {
      ok = Number(answer.replace(/,/g, '').trim()) === info.usableHosts;
    } else {
      const v = parseIPv4(answer);
      ok = v !== null && formatIPv4(v) === expected;
    }
    setResult({ ok, expected });
    setStreak((s) => (ok ? s + 1 : 0));
  }

  function next() {
    setProblem(makeProblem());
    setAnswer('');
    setResult(null);
  }

  return (
    <div className="lab">
      <p className="practice-q">
        Host <code className="mono big">{formatIPv4(problem.address)}/{problem.prefix}</code>
      </p>
      <form onSubmit={check} className="practice-form">
        <label htmlFor="practice-answer">{ASK_TEXT[problem.ask]}</label>
        <div className="row">
          <input
            id="practice-answer"
            className="input mono"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={!!result}
            autoComplete="off"
            spellCheck={false}
            placeholder={problem.ask === 'hosts' ? 'e.g. 62' : 'e.g. 10.0.0.0'}
          />
          {!result ? (
            <button className="btn primary" type="submit" disabled={!answer.trim()}>
              Check
            </button>
          ) : (
            <button className="btn primary" type="button" onClick={next} autoFocus>
              Next problem
            </button>
          )}
        </div>
      </form>
      {result && (
        <div className={`feedback ${result.ok ? 'ok' : 'bad'}`} role="status">
          <strong>{result.ok ? 'Correct.' : `Not quite. The answer is ${result.expected}.`}</strong>
          <p>
            Mask {info.mask} leaves {32 - problem.prefix} host bits, so each block is {info.totalAddresses} addresses.
            The block containing this host runs from {info.network} to {info.broadcast ?? info.lastHost}, which gives{' '}
            {info.usableHosts} usable hosts ({info.firstHost} to {info.lastHost}).
          </p>
        </div>
      )}
      <p className="muted small">Streak: {streak}</p>
    </div>
  );
}
