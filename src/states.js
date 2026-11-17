/**
 * State contract (Freeze v0.1):
 * REQUESTED -> PLANNED -> PREFLIGHT -> AWAITING_AUTHORIZATION -> AUTHORIZED -> EXECUTING -> VERIFYING -> VERIFIED
 * Terminal failures: FAILED, BLOCKED, PARTIAL, ROLLED_BACK.
 */
export const S = Object.freeze({
  REQUESTED: 'REQUESTED',
  PLANNED: 'PLANNED',
  PREFLIGHT: 'PREFLIGHT',
  AWAITING_AUTHORIZATION: 'AWAITING_AUTHORIZATION',
  AUTHORIZED: 'AUTHORIZED',
  EXECUTING: 'EXECUTING',
  VERIFYING: 'VERIFYING',
  VERIFIED: 'VERIFIED',
  FAILED: 'FAILED',
  BLOCKED: 'BLOCKED',
  PARTIAL: 'PARTIAL',
  ROLLED_BACK: 'ROLLED_BACK',
});

export const TERMINAL = new Set([S.VERIFIED, S.FAILED, S.BLOCKED, S.PARTIAL, S.ROLLED_BACK]);

const FAILURES = [S.FAILED, S.BLOCKED];
const HAPPY = {
  [S.REQUESTED]: [S.PLANNED],
  [S.PLANNED]: [S.PREFLIGHT],
  [S.PREFLIGHT]: [S.AWAITING_AUTHORIZATION],
  [S.AWAITING_AUTHORIZATION]: [S.AUTHORIZED],
  [S.AUTHORIZED]: [S.EXECUTING],
  [S.EXECUTING]: [S.VERIFYING, S.PARTIAL, S.ROLLED_BACK],
  // A rejected verification never loops straight back to execution: rework needs a fresh grant.
  [S.VERIFYING]: [S.VERIFIED, S.AWAITING_AUTHORIZATION, S.PARTIAL, S.ROLLED_BACK],
};

export const TRANSITIONS = Object.freeze(
  Object.fromEntries(Object.entries(HAPPY).map(([from, to]) => [from, Object.freeze([...to, ...FAILURES])])),
);

export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Evidence levels — the freeze requires distinguishing these. A task's level only rises
 * through recorded evidence, never by a model's assertion.
 */
export const LEVEL = Object.freeze({
  PROPOSED: 'proposed',
  AUTHORIZED: 'authorized',
  EXECUTED: 'executed',
  OBSERVED: 'observed',
  VERIFIED: 'independently_verified',
});
