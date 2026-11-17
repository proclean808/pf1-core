import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boot } from '../src/index.js';

export const tmpLedger = () => join(mkdtempSync(join(tmpdir(), 'pf1-')), 'ledger.jsonl');

/** Demo MVP topology: one of each. */
export function stack(ledgerPath = tmpLedger()) {
  const s = boot({ ledgerPath });
  s.registry.register({ id: 'cc-s25', provider: 'anthropic', model: 'claude-code-cli', role: 'HAND', device: 'S25', budgetUsd: 5 });
  s.registry.register({ id: 'vector-1', provider: 'anthropic', model: 'planner', role: 'VECTOR', budgetUsd: 1 });
  s.registry.register({ id: 'reviewer-1', provider: 'openai', model: 'reviewer', role: 'SCOUT', budgetUsd: 1 });
  s.registry.register({ id: 'verifier-1', provider: 'google', model: 'verifier', role: 'VERIFIER', budgetUsd: 1 });
  s.registry.register({ id: 'echo-1', provider: 'local', model: 'voice', role: 'ECHO', device: 'S25', budgetUsd: 0 });
  return { ...s, ledgerPath };
}

export function contract(over = {}) {
  return {
    intent: 'Build interactive pitch module',
    requestedBy: 'founder',
    builderId: 'cc-s25',
    allowedActions: ['write', 'push'],
    acceptance: ['tests pass', 'preview renders'],
    ...over,
  };
}

export const human = { by: 'founder', at: 0 };

/** Drive a task to AUTHORIZED for `write`. */
export function authorized(s, over) {
  const t = s.kernel.create(contract(over));
  s.kernel.plan(t.taskId, { by: 'vector-1', steps: ['scaffold', 'test', 'pr'] });
  s.kernel.preflight(t.taskId);
  const { signedGrant, decision } = s.kernel.authorize(t.taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', humanApproval: human });
  return { taskId: t.taskId, signedGrant, decision };
}
