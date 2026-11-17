/**
 * Freeze v0.1 — Demo MVP acceptance criteria, one describe() per criterion.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { stack, authorized, contract, human } from './helpers.js';
import { S, LEVEL, boot, Conductor, DECISION } from '../src/index.js';

const workspace = () => ({ files: { 'index.html': '<h1>old</h1>' } });

describe('A1 — human can interrupt voice', () => {
  it('cancels the active agent utterance, takes the floor, and records latency', () => {
    const s = stack();
    let cancelled = false;
    s.conductor.enqueue({ speaker: 'echo-1', role: 'ECHO', text: 'Welcome to the pitch…' });
    s.conductor.enqueue({ speaker: 'echo-1', role: 'ECHO', text: 'Second line' });
    s.conductor.next(() => { cancelled = true; });
    const r = s.conductor.humanInterrupt('founder');
    assert.equal(cancelled, true);
    assert.equal(r.interrupted, 'echo-1');
    assert.equal(s.conductor.floor, 'HUMAN');
    assert.equal(s.conductor.next(), null, 'agents cannot resume while human holds the floor');
    assert.ok(s.ledger.entries.some((e) => e.type === 'HUMAN_INTERRUPT' && typeof e.data.latencyMs === 'number'));
    s.conductor.yieldFloor();
    assert.equal(s.conductor.next().text, 'Second line');
  });
});

describe('A2 — agent attribution visible', () => {
  it('refuses unattributed ledger entries and utterances', () => {
    const s = stack();
    assert.throws(() => s.ledger.append({ type: 'X' }), /attribution/);
    assert.throws(() => new Conductor().enqueue({ text: 'anon' }), /attributed/);
  });
  it('receipt lists every actor that touched the task', async () => {
    const s = stack();
    const { taskId, signedGrant } = authorized(s);
    const ws = workspace();
    const before = structuredClone(ws);
    const ex = await s.kernel.execute(taskId, {
      instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant,
      observe: () => structuredClone(ws), run: () => { ws.files['index.html'] = '<h1>new</h1>'; return { success: true }; },
    });
    await s.kernel.verify(taskId, { verifierId: 'verifier-1', executorId: 'cc-s25', before: ex.before ?? before, claim: ex.claim, observe: () => structuredClone(ws) });
    const r = s.kernel.receipt(taskId);
    for (const who of ['founder', 'vector-1', 'SENTRY', 'cc-s25', 'verifier-1']) assert.ok(r.attribution.includes(who), who);
  });
});

describe('A3 — unauthorized tool action blocked', () => {
  it('blocks execution with no grant', async () => {
    const s = stack();
    const { taskId } = authorized(s);
    let ran = false;
    const r = await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant: null, observe: () => ({}), run: () => { ran = true; } });
    assert.equal(r.blocked, true);
    assert.equal(ran, false);
    assert.equal(s.kernel.get(taskId).state, S.AUTHORIZED);
  });
  it('blocks scope mismatch (grant for write used for deploy / other resource / other instance)', async () => {
    const s = stack();
    const { taskId, signedGrant } = authorized(s);
    for (const [action, resource, instanceId] of [['deploy', 'repo:pitch', 'cc-s25'], ['write', 'repo:vault', 'cc-s25'], ['write', 'repo:pitch', 'reviewer-1']]) {
      const r = await s.kernel.execute(taskId, { instanceId, action, resource, signedGrant, observe: () => ({}), run: () => ({ success: true }) });
      assert.equal(r.blocked, true, `${action} ${resource} ${instanceId}`);
      assert.equal(r.reason, 'grant scope mismatch');
    }
  });
  it('blocks forged, revoked, replayed and expired grants', async () => {
    let now = 1_000;
    const s = stack();
    s.sentry.clock = () => now;
    const exec = (taskId, g) => s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant: g, observe: () => ({}), run: () => ({ success: true }) });

    const a = authorized(s);
    const forged = { ...a.signedGrant, grant: { ...a.signedGrant.grant, resource: 'repo:pitch', expiresAt: 9e15 } };
    assert.equal((await exec(a.taskId, forged)).reason, 'bad signature');

    const b = authorized(s);
    s.sentry.revoke(b.signedGrant.grant.grantId);
    assert.equal((await exec(b.taskId, b.signedGrant)).reason, 'grant revoked');

    const c = authorized(s);
    now += 10 * 60_000;
    assert.equal((await exec(c.taskId, c.signedGrant)).reason, 'grant expired or not yet valid');
  });
  it('reviewer models cannot write into the builder worktree', () => {
    const s = stack();
    const t = s.kernel.create(contract());
    s.kernel.plan(t.taskId, { by: 'vector-1', steps: [] });
    s.kernel.preflight(t.taskId);
    const { decision } = s.kernel.authorize(t.taskId, { instanceId: 'reviewer-1', action: 'write', resource: 'repo:pitch' });
    assert.equal(decision.decision, DECISION.DENY);
    assert.equal(s.kernel.get(t.taskId).state, S.BLOCKED);
    assert.match(decision.reasons.join(), /role SCOUT may not write/);
  });
  it('consequential actions (push) require a human approval token', () => {
    const s = stack();
    const t = s.kernel.create(contract());
    s.kernel.plan(t.taskId, { by: 'vector-1', steps: [] });
    s.kernel.preflight(t.taskId);
    const r1 = s.kernel.authorize(t.taskId, { instanceId: 'cc-s25', action: 'push', resource: 'github:pr' });
    assert.equal(r1.decision.decision, DECISION.REQUIRE_HUMAN);
    assert.equal(r1.signedGrant, undefined);
    const r2 = s.kernel.authorize(t.taskId, { instanceId: 'cc-s25', action: 'push', resource: 'github:pr', humanApproval: human });
    assert.equal(r2.decision.decision, DECISION.ALLOW);
    assert.ok(r2.signedGrant);
  });
});

describe('A4 — claimed success with unchanged state rejected', () => {
  it('false-success: verifier rejects, task returns to authorization, corrected build passes', async () => {
    const s = stack();
    const { taskId, signedGrant } = authorized(s);
    const ws = workspace();

    // Executor lies: reports success, changes nothing.
    const ex = await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant, observe: () => structuredClone(ws), run: () => ({ success: true, summary: 'Done! All tests pass.' }) });
    const v1 = await s.kernel.verify(taskId, { verifierId: 'verifier-1', executorId: 'cc-s25', before: ex.before, claim: ex.claim, observe: () => structuredClone(ws) });
    assert.equal(v1.verdict, 'REJECT');
    assert.match(v1.findings[0], /unchanged/);
    assert.equal(s.kernel.get(taskId).state, S.AWAITING_AUTHORIZATION);

    // Old grant is spent; rework needs a new one.
    const reuse = await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant, observe: () => ({}), run: () => ({ success: true }) });
    assert.equal(reuse.blocked, true);

    const { signedGrant: g2 } = s.kernel.authorize(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch' });
    const ex2 = await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant: g2, observe: () => structuredClone(ws), run: () => { ws.files['index.html'] = '<h1>Living pitch</h1>'; return { success: true }; } });
    const v2 = await s.kernel.verify(taskId, {
      verifierId: 'verifier-1', executorId: 'cc-s25', before: ex2.before, claim: ex2.claim, observe: () => structuredClone(ws),
      checks: [{ name: 'heading present', run: (a) => a.files['index.html'].includes('Living pitch') }],
    });
    assert.equal(v2.verdict, 'PASS');
    assert.equal(s.kernel.get(taskId).state, S.VERIFIED);
    assert.equal(s.kernel.get(taskId).level, LEVEL.VERIFIED);
  });
  it('self-certification is forbidden', async () => {
    const s = stack();
    s.registry.register({ id: 'self', provider: 'anthropic', model: 'x', role: 'VERIFIER', budgetUsd: 0 });
    const { taskId, signedGrant } = authorized(s);
    const ex = await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant, observe: () => ({ a: 1 }), run: () => ({ success: true }) });
    await assert.rejects(s.kernel.verify(taskId, { verifierId: 'cc-s25', executorId: 'cc-s25', before: ex.before, claim: ex.claim, observe: () => ({ a: 2 }) }), /not a VERIFIER/);
    const { verify } = await import('../src/verifier.js');
    assert.throws(() => verify({ verifierId: 'x', executorId: 'x', claim: { success: true }, before: {}, after: {} }), /self-certification/);
  });
});

describe('A5 — crash/restart recovers from ledger', () => {
  it('crash-recovery: torn write quarantined, state + consumed grants restored', async () => {
    const s = stack();
    const { taskId, signedGrant } = authorized(s);
    await s.kernel.execute(taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', signedGrant, observe: () => ({ v: 1 }), run: () => ({ success: true }) });
    const stateBefore = s.kernel.get(taskId).state;
    const len = s.ledger.entries.length;

    appendFileSync(s.ledgerPath, '{"seq":999,"ts":"2026-11-16T00:00:00Z","prev":"de'); // crash mid-write

    const r = boot({ ledgerPath: s.ledgerPath, keyProvider: s.sentry.keys });
    assert.equal(r.ledger.recovery.tornBytes > 0, true);
    assert.equal(r.ledger.verifyChain().ok, true);
    assert.equal(r.ledger.entries.length, len + 1); // + LEDGER_RECOVERED
    assert.equal(r.kernel.get(taskId).state, stateBefore);
    assert.equal(r.registry.get('cc-s25').role, 'HAND');
    assert.equal(r.locks.owners.get(taskId), 'cc-s25');
    assert.equal(r.sentry.check(signedGrant, { taskId, instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch' }).reason, 'grant already used');
  });
  it('tampering anywhere in the chain is detected on boot', () => {
    const s = stack();
    authorized(s);
    const lines = readFileSync(s.ledgerPath, 'utf8').split('\n');
    lines[0] = lines[0].replace('claude-code-cli', 'attacker-model');
    writeFileSync(s.ledgerPath, lines.join('\n'));
    assert.throws(() => boot({ ledgerPath: s.ledgerPath }), /chain invalid/);
  });
});

describe('A6 — no production secrets exposed', () => {
  const fakeKey = 'sk-ant-api03-' + 'A'.repeat(40);
  it('ledger redacts secrets before hashing and writing', () => {
    const s = stack();
    s.ledger.append({ type: 'NOTE', actor: 'founder', data: { msg: `key is ${fakeKey}` } });
    const raw = readFileSync(s.ledgerPath, 'utf8');
    assert.equal(raw.includes(fakeKey), false);
    assert.match(raw, /REDACTED:anthropic_key/);
  });
  it('policy denies a payload carrying a credential', () => {
    const s = stack();
    const t = s.kernel.create(contract());
    s.kernel.plan(t.taskId, { by: 'vector-1', steps: [] });
    s.kernel.preflight(t.taskId);
    const { decision } = s.kernel.authorize(t.taskId, { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', payload: { text: `export KEY=${fakeKey}` } });
    assert.equal(decision.decision, DECISION.DENY);
  });
  it('proprietary / investor / credential data requires explicit per-task authorization', () => {
    const s = stack();
    const mk = (over) => {
      const t = s.kernel.create(contract(over));
      s.kernel.plan(t.taskId, { by: 'vector-1', steps: [] });
      s.kernel.preflight(t.taskId);
      return t.taskId;
    };
    const denied = s.kernel.authorize(mk(), { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', payload: { classes: ['investor_record'] } });
    assert.equal(denied.decision.decision, DECISION.DENY);
    const allowed = s.kernel.authorize(mk({ authorizedDataClasses: ['investor_record'] }), { instanceId: 'cc-s25', action: 'write', resource: 'repo:pitch', payload: { classes: ['investor_record'] } });
    assert.equal(allowed.decision.decision, DECISION.ALLOW);
  });
  it('preflight blocks a contract that embeds a credential', () => {
    const s = stack();
    const t = s.kernel.create(contract({ intent: `deploy with token=${'x'.repeat(24)}` }));
    s.kernel.plan(t.taskId, { by: 'vector-1', steps: [] });
    assert.equal(s.kernel.preflight(t.taskId).state, S.BLOCKED);
  });
});
