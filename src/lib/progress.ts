import { useSyncExternalStore } from 'react';

const KEY = 'netlearn:progress:v1';

export interface Progress {
  completed: Record<string, boolean>;
  quiz: Record<string, { score: number; total: number }>;
}

const empty: Progress = { completed: {}, quiz: {} };

function read(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      completed: parsed.completed ?? {},
      quiz: parsed.quiz ?? {},
    };
  } catch {
    return empty;
  }
}

let state: Progress = typeof localStorage === 'undefined' ? empty : read();
const listeners = new Set<() => void>();

function write(next: Progress) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked (private mode). Progress still works for this visit.
  }
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  // Keep several open tabs in sync.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      state = read();
      listeners.forEach((l) => l());
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, () => state, () => empty);
}

export function setCompleted(id: string, done: boolean) {
  const completed = { ...state.completed };
  if (done) completed[id] = true;
  else delete completed[id];
  write({ ...state, completed });
}

export function recordQuiz(id: string, score: number, total: number) {
  const prev = state.quiz[id];
  // Keep the best score.
  if (prev && prev.score >= score) return;
  write({ ...state, quiz: { ...state.quiz, [id]: { score, total } } });
}

export function resetProgress() {
  write(empty);
}
