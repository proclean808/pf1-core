/**
 * Octa role lattice. Logical functions — not necessarily eight concurrently running models.
 * `may` lists the action classes a role is permitted to request from SENTRY.
 */
export const ROLES = Object.freeze({
  WATCH:    { purpose: 'attention',              may: ['observe'] },
  VECTOR:   { purpose: 'intent / planning',      may: ['plan'] },
  SCOUT:    { purpose: 'retrieval',              may: ['read', 'search'] },
  LEDGER:   { purpose: 'evidence',               may: ['record'] },
  HAND:     { purpose: 'execution',              may: ['write', 'execute', 'push', 'deploy'] },
  ECHO:     { purpose: 'voice',                  may: ['speak', 'listen'] },
  SENTRY:   { purpose: 'authorization',          may: ['grant', 'revoke'] },
  VERIFIER: { purpose: 'independent verdict',    may: ['read', 'observe', 'verdict'] },
});

/** Reviewer/suggester roles may never write into a builder's worktree. */
export const WRITE_ACTIONS = new Set(['write', 'execute', 'push', 'deploy']);

/** Actions that are consequential and therefore always need a human approval token. */
export const CONSEQUENTIAL = new Set(['push', 'deploy', 'execute']);

export function roleMay(role, action) {
  const r = ROLES[role];
  return Boolean(r && r.may.includes(action));
}
