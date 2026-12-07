import { APP_EXPLAINERS } from './apps';
import { CORE_EXPLAINERS } from './core';
import { INFRA_EXPLAINERS } from './infra';
import { SECURITY_EXPLAINERS } from './security';
import type { Explainer } from './types';

export type { Explainer } from './types';

export const EXPLAINERS: Explainer[] = [...CORE_EXPLAINERS, ...SECURITY_EXPLAINERS, ...INFRA_EXPLAINERS, ...APP_EXPLAINERS];

const byId = new Map(EXPLAINERS.map((e) => [e.scenarioId, e]));
export const explainerFor = (scenarioId: string) => byId.get(scenarioId);

/* Which scenarios the learner has already read. First visits open on the explainer; later ones go straight to the simulation. */
const SEEN_KEY = 'netlearn:primer-seen:v1';

function readSeen(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function hasSeenPrimer(id: string): boolean {
  return typeof localStorage !== 'undefined' && !!readSeen()[id];
}

export function markPrimerSeen(id: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...readSeen(), [id]: true }));
  } catch { /* storage blocked */ }
}
