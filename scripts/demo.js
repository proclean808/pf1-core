#!/usr/bin/env node
/**
 * Investor demonstration, headless: voice request -> task -> build in a branch -> one reviewer
 * suggestion -> verifier rejects a deliberately false success -> corrected build passes ->
 * receipt with MEASURED latency and cost.
 *
 * The builder here is a deterministic stand-in so the governance path runs anywhere. On the S25,
 * swap `runBuilder` for src/executors/claude-code.js (runClaudeCode + observeWorktree).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { boot } from '../src/index.js';

const runDir = join('runs', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(runDir, { recursive: true });
const pf = boot({ ledgerPath: join(runDir, 'ledger.jsonl') });
const { registry, kernel, locks, conductor } = pf;

registry.register({ id: 'cc-s25', provider: 'anthropic', model: 'claude-code-cli', role: 'HAND', device: 'S25', budgetUsd: 5 });
registry.register({ id: 'vector-1', provider: 'anthropic', model: 'planner', role: 'VECTOR', budgetUsd: 1 });
registry.register({ id: 'reviewer-1', provider: 'second-provider', model: 'reviewer', role: 'SCOUT', budgetUsd: 1 });
registry.register({ id: 'verifier-1', provider: 'third-provider', model: 'verifier', role: 'VERIFIER', budgetUsd: 1 });
registry.register({ id: 'echo-1', provider: 'local', model: 'voice', role: 'ECHO', device: 'S25', budgetUsd: 0 });

const log = (...a) => console.log(...a);
const ws = { branch: 'main', files: { 'pitch/index.html': '<h1>placeholder</h1>' }, tests: 'not-run' };
const snap = () => structuredClone(ws);

// 1. Voice request (transcript as delivered by ECHO)
conductor.enqueue({ speaker: 'echo-1', role: 'ECHO', text: 'Heard: "Build the interactive pitch module and give me a preview."' });
conductor.next(); conductor.finish();

const task = kernel.create({
  intent: 'Build interactive pitch module, tests, protected PR, Vercel preview',
  requestedBy: 'founder', builderId: 'cc-s25',
  allowedActions: ['write', 'push', 'deploy'],
  acceptance: ['heading renders', 'tests pass', 'on task branch'],
});
const id = task.taskId;
kernel.plan(id, { by: 'vector-1', steps: ['branch', 'build', 'test', 'PR', 'preview'] });
kernel.preflight(id);
log(`task ${id}: ${kernel.get(id).state}`);

// 2. Reviewer: one concise suggestion, no writes.
locks.suggest(id, 'reviewer-1', { body: 'Make the interrupt control reachable by keyboard (Space).' });

const checks = [
  { name: 'heading renders', run: (a) => a.files['pitch/index.html'].includes('Living Pitch') },
  { name: 'tests pass', run: (a) => a.tests === 'pass' },
  { name: 'on task branch', run: (a) => a.branch === `task/${id}` },
];

async function attempt(label, runBuilder) {
  const { signedGrant } = kernel.authorize(id, { instanceId: 'cc-s25', action: 'write', resource: `repo:${id}` });
  const ex = await kernel.execute(id, { instanceId: 'cc-s25', action: 'write', resource: `repo:${id}`, signedGrant, observe: snap, run: runBuilder });
  const v = await kernel.verify(id, { verifierId: 'verifier-1', executorId: 'cc-s25', before: ex.before, claim: ex.claim, observe: snap, checks });
  log(`${label}: builder claimed success=${ex.claim.success} -> verifier ${v.verdict}${v.findings.length ? ' (' + v.findings.join('; ') + ')' : ''}`);
}

// 3. Deliberately false success: nothing changed.
await attempt('attempt 1', () => ({ success: true, summary: 'All done, tests green.' }));

// 4. Corrected build.
await attempt('attempt 2', () => {
  ws.branch = `task/${id}`;
  ws.files['pitch/index.html'] = '<h1>LiveVibe — Living Pitch</h1>';
  ws.tests = 'pass';
  return { success: true, summary: 'Built pitch module, tests pass.' };
});

// 5. Unauthorized action attempt (deploy with no grant) — must be blocked.
const rogue = await kernel.execute(id, { instanceId: 'reviewer-1', action: 'deploy', resource: 'vercel:prod', signedGrant: null, observe: snap, run: () => ({ success: true }) });
log(`rogue deploy by reviewer-1: blocked=${rogue.blocked} (${rogue.reason})`);

// 6. Concierge yields to the pitch; human interrupt latency measured.
conductor.enqueue({ speaker: 'echo-1', role: 'ECHO', text: 'Handing the screen to the pitch.' });
conductor.next(() => {});
const intr = conductor.humanInterrupt('founder');

const receipt = kernel.receipt(id);
receipt.interruptLatencyMs = +intr.latencyMs.toFixed(3);
receipt.costNote = receipt.costs.length ? 'measured' : 'no model calls in this harness — $0.00 measured, nothing estimated';
receipt.ledgerPath = pf.ledger.path;
log('\nACCEPTANCE RECEIPT');
log(JSON.stringify(receipt, null, 2));
if (receipt.finalState !== 'VERIFIED' || !receipt.ledger.ok) process.exit(1);
