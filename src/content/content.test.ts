import { describe, expect, it } from 'vitest';
import { LESSONS, MODULES } from './index';
import { LABS } from '../labs';

describe('course content', () => {
  it('has unique lesson ids', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique lab ids', () => {
    const ids = LABS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every module has lessons and every lesson has a valid quiz', () => {
    for (const m of MODULES) {
      expect(m.lessons.length).toBeGreaterThan(0);
      for (const l of m.lessons) {
        expect(l.quiz.length, l.id).toBeGreaterThanOrEqual(3);
        for (const q of l.quiz) {
          expect(q.options.length, q.q).toBeGreaterThanOrEqual(2);
          expect(q.answer, q.q).toBeGreaterThanOrEqual(0);
          expect(q.answer, q.q).toBeLessThan(q.options.length);
          expect(new Set(q.options).size, q.q).toBe(q.options.length);
          expect(q.why.length, q.q).toBeGreaterThan(10);
        }
      }
    }
  });
});
