/** A "learn first" explainer shown before a scenario's animation. */
export interface Explainer {
  /** Matches Scenario.id. */
  scenarioId: string;
  /** The protocol(s) this scenario teaches, as a short heading. */
  name: string;
  /** What it is, in two or three plain sentences. */
  what: string;
  /** The problem it solves: why it exists at all. */
  why: string;
  /** Where it sits in the stack. */
  layer: {
    /** OSI layer(s), e.g. "Layer 4 (transport)". */
    osi: string;
    /** Headers from outermost to innermost, as you would see them in a capture. */
    stack: string[];
    /** One line on what it runs over and what runs over it. */
    note: string;
  };
  /** The header fields worth knowing. */
  fields: { name: string; size?: string; meaning: string }[];
  /** How it works, in order. */
  steps: { title: string; detail: string }[];
  /** What to look for in this simulation. */
  watch: string[];
  /** Mistakes people make, and things that break in practice. */
  pitfalls: string[];
  /** Where you meet it in the real world. */
  realWorld: string[];
  /** Authoritative sources. */
  specs: { id: string; title: string; url: string }[];
}
