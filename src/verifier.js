import { stateHash } from './canonical.js';

export const VERDICT = Object.freeze({ PASS: 'PASS', REJECT: 'REJECT' });

/**
 * Independent verifier. No model self-certifies: the verifier must be a different instance than
 * the one that executed, and it judges observed state — never the executor's claim alone.
 *
 * @param {object} p
 * @param {string} p.verifierId
 * @param {string} p.executorId
 * @param {{success:boolean, summary?:string}} p.claim       what the executor reported
 * @param {object} p.before                                    observed snapshot before execution
 * @param {object} p.after                                     observed snapshot after execution (re-read by verifier)
 * @param {boolean} [p.expectChange=true]
 * @param {Array<{name:string, run:(after:object)=>boolean}>} [p.checks]
 */
export function verify({ verifierId, executorId, claim, before, after, expectChange = true, checks = [] }) {
  if (!verifierId || verifierId === executorId) {
    throw new Error('self-certification forbidden: verifier must differ from executor');
  }
  const findings = [];
  const beforeHash = stateHash(before);
  const afterHash = stateHash(after);
  const changed = beforeHash !== afterHash;

  if (claim?.success && expectChange && !changed) {
    findings.push('claimed success but observed state is unchanged');
  }
  if (!claim?.success) findings.push('executor did not claim success');

  const checkResults = checks.map(({ name, run }) => {
    let ok = false;
    try { ok = Boolean(run(after)); } catch { ok = false; }
    if (!ok) findings.push(`check failed: ${name}`);
    return { name, ok };
  });

  return {
    verdict: findings.length ? VERDICT.REJECT : VERDICT.PASS,
    verifierId,
    executorId,
    beforeHash,
    afterHash,
    changed,
    checks: checkResults,
    findings,
  };
}
