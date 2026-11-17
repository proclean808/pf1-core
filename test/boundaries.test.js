/** Non-negotiable boundaries from the freeze that aren't acceptance criteria per se. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { stack, contract } from './helpers.js';
import { S, canTransition, TRANSITIONS, AndroidKeystoreProvider } from '../src/index.js';

describe('state contract', () => {
  it('happy path is exactly the frozen sequence', () => {
    const seq = ['REQUESTED', 'PLANNED', 'PREFLIGHT', 'AWAITING_AUTHORIZATION', 'AUTHORIZED', 'EXECUTING', 'VERIFYING', 'VERIFIED'];
    for (let i = 0; i < seq.length - 1; i++) assert.ok(canTransition(seq[i], seq[i + 1]), `${seq[i]}->${seq[i + 1]}`);
  });
  it('no skipping straight to VERIFIED from any non-VERIFYING state', () => {
    for (const from of Object.keys(TRANSITIONS)) if (from !== S.VERIFYING) assert.equal(canTransition(from, S.VERIFIED), false, from);
  });
  it('terminal states have no exits', () => {
    for (const t of [S.VERIFIED, S.FAILED, S.BLOCKED, S.PARTIAL, S.ROLLED_BACK]) assert.equal(TRANSITIONS[t], undefined);
  });
  it('only VECTOR plans', () => {
    const s = stack();
    const t = s.kernel.create(contract());
    assert.throws(() => s.kernel.plan(t.taskId, { by: 'cc-s25', steps: [] }), /VECTOR/);
  });
});

describe('one builder per worktree', () => {
  it('second builder cannot take the worktree; others may only suggest (bounded)', () => {
    const s = stack();
    s.locks.acquire('t1', 'cc-s25');
    assert.throws(() => s.locks.acquire('t1', 'reviewer-1'), /owned by cc-s25/);
    s.locks.suggest('t1', 'reviewer-1', { body: 'Add aria-live to the transcript.' });
    assert.throws(() => s.locks.suggest('t1', 'reviewer-1', { body: 'x'.repeat(2001) }), /bounded/);
    assert.throws(() => s.locks.suggest('t1', 'cc-s25', { body: 'self' }), /own task/);
  });
});

describe('instances', () => {
  it('per-provider count is a configurable target, enforced', () => {
    const s = stack();
    s.registry.register({ id: 'a2', provider: 'anthropic', model: 'm', role: 'SCOUT', budgetUsd: 0 });
    s.registry.register({ id: 'a3', provider: 'anthropic', model: 'm', role: 'SCOUT', budgetUsd: 0 });
    assert.throws(() => s.registry.register({ id: 'a4', provider: 'anthropic', model: 'm', role: 'SCOUT', budgetUsd: 0 }), /target of 4/);
  });
  it('every instance has its own budget; costs must cite a measurement source', () => {
    const s = stack();
    assert.throws(() => s.registry.register({ id: 'nob', provider: 'x', model: 'm', role: 'SCOUT' }), /budget/);
    assert.throws(() => s.registry.charge('cc-s25', 1, { taskId: 't' }), /measurement source/);
    s.registry.charge('cc-s25', 4.5, { taskId: 't', source: 'claude --output-format json total_cost_usd' });
    assert.throws(() => s.registry.charge('cc-s25', 1, { taskId: 't', source: 'x' }), /budget exceeded/);
  });
  it('S26 is online only when confirmed by another party', () => {
    const s = stack();
    s.registry.register({ id: 'hand-s26', provider: 'local', model: 'executor', role: 'HAND', device: 'S26', budgetUsd: 0 });
    assert.throws(() => s.registry.confirmOnline('hand-s26', { observedBy: 'hand-s26' }), /different party/);
    assert.equal(s.registry.get('hand-s26').online, false);
    s.registry.confirmOnline('hand-s26', { observedBy: 'verifier-1', evidence: 'heartbeat ack' });
    assert.equal(s.registry.get('hand-s26').online, true);
  });
});

describe('keystore boundary', () => {
  it('dev key provider never claims hardware backing', () => {
    const s = stack();
    assert.equal(s.sentry.keys.hardwareBacked, false);
  });
  it('Android Keystore adapter refuses without a signed-app bridge and requires lock + auth to sign', () => {
    assert.throws(() => new AndroidKeystoreProvider(), /bridge/);
    const p = new AndroidKeystoreProvider({ sign: () => 'sig', publicKeyPem: () => '', attestation: () => ({ securityLevel: 'STRONGBOX' }), userAuthenticated: () => false, deviceLocked: () => true });
    assert.equal(p.hardwareBacked, true);
    assert.throws(() => p.sign(Buffer.from('x')), /authentication/);
  });
});
