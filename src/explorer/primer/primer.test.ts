import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../scenarios';
import { EXPLAINERS, explainerFor } from './index';

describe('protocol explainers', () => {
  it('cover every scenario exactly once', () => {
    const ids = EXPLAINERS.map((e) => e.scenarioId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SCENARIOS) expect(explainerFor(s.id), s.id).toBeDefined();
    for (const id of ids) expect(SCENARIOS.some((s) => s.id === id), id).toBe(true);
  });

  it('are complete', () => {
    for (const e of EXPLAINERS) {
      expect(e.what.length, e.scenarioId).toBeGreaterThan(80);
      expect(e.why.length, e.scenarioId).toBeGreaterThan(60);
      expect(e.layer.stack.length, e.scenarioId).toBeGreaterThan(0);
      expect(e.fields.length, e.scenarioId).toBeGreaterThanOrEqual(4);
      expect(e.steps.length, e.scenarioId).toBeGreaterThanOrEqual(4);
      expect(e.watch.length, e.scenarioId).toBeGreaterThanOrEqual(3);
      expect(e.pitfalls.length, e.scenarioId).toBeGreaterThanOrEqual(3);
      expect(e.realWorld.length, e.scenarioId).toBeGreaterThanOrEqual(2);
      expect(e.specs.length, e.scenarioId).toBeGreaterThan(0);
      for (const s of e.specs) expect(s.url, s.id).toMatch(/^https:\/\//);
    }
  });

  it('cite RFC links that match their numbers', () => {
    for (const e of EXPLAINERS) for (const s of e.specs) {
      const m = /^RFC (\d+)$/.exec(s.id);
      if (m) expect(s.url).toBe(`https://www.rfc-editor.org/rfc/rfc${m[1]}`);
    }
  });
});
