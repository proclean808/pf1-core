import { randomUUID } from 'node:crypto';
import { S, LEVEL, canTransition, TERMINAL } from './states.js';
import { DECISION } from './policy.js';
import { verify, VERDICT } from './verifier.js';
import { findSecrets } from './redact.js';

/**
 * Task kernel: drives a task contract through the frozen state machine. Every transition is a
 * ledger entry with an actor; state is reconstructible from the ledger alone.
 */
export class Kernel {
  constructor({ ledger, registry, policy, sentry, locks }) {
    Object.assign(this, { ledger, registry, policy, sentry, locks });
    this.tasks = ledger.replayTasks(); // crash/restart: resume from ledger
  }

  #transition(taskId, to, actor, data = {}) {
    const t = this.get(taskId);
    if (TERMINAL.has(t.state)) throw new Error(`${taskId} is terminal (${t.state})`);
    if (!canTransition(t.state, to)) throw new Error(`illegal transition ${t.state} -> ${to}`);
    this.ledger.append({ type: 'TRANSITION', actor, data: { taskId, from: t.state, to, ...data } });
    t.state = to;
    t.history.push(to);
    if (data.level) t.level = data.level;
    return t;
  }

  get(taskId) {
    const t = this.tasks.get(taskId);
    if (!t) throw new Error(`unknown task ${taskId}`);
    return t;
  }

  /** Task contract: what, who builds, which actions/data classes are allowed, what proves done. */
  create({ intent, requestedBy, builderId, allowedActions, authorizedDataClasses = [], acceptance = [], taskId }) {
    if (!intent || !requestedBy || !builderId) throw new Error('contract needs intent, requestedBy, builderId');
    const contract = {
      taskId: taskId ?? `task_${randomUUID().slice(0, 8)}`,
      intent, requestedBy, builderId, allowedActions, authorizedDataClasses, acceptance,
    };
    this.ledger.append({ type: 'TASK_CREATED', actor: requestedBy, data: { taskId: contract.taskId, contract, state: S.REQUESTED } });
    this.tasks.set(contract.taskId, { ...contract, state: S.REQUESTED, history: [S.REQUESTED], level: LEVEL.PROPOSED });
    return this.get(contract.taskId);
  }

  plan(taskId, { by, steps }) {
    if (this.registry.get(by).role !== 'VECTOR') throw new Error('planning is a VECTOR function');
    return this.#transition(taskId, S.PLANNED, by, { steps });
  }

  preflight(taskId) {
    const t = this.get(taskId);
    const problems = [];
    if (findSecrets(JSON.stringify(t)).length) problems.push('contract contains credential pattern');
    if (!t.acceptance?.length) problems.push('no acceptance criteria');
    this.#transition(taskId, S.PREFLIGHT, 'system', { problems });
    if (problems.length) return this.#transition(taskId, S.BLOCKED, 'system', { reason: problems.join('; ') });
    this.locks.acquire(taskId, t.builderId);
    return this.#transition(taskId, S.AWAITING_AUTHORIZATION, 'system');
  }

  /** Returns { decision, signedGrant? }. DENY blocks the task; REQUIRE_HUMAN leaves it waiting. */
  authorize(taskId, { instanceId, action, resource, payload, humanApproval, estimatedUsd }) {
    const t = this.get(taskId);
    if (t.state !== S.AWAITING_AUTHORIZATION) throw new Error(`cannot authorize from ${t.state}`);
    const decision = this.policy.decide({ contract: t, instanceId, action, resource, payload, humanApproval, estimatedUsd });
    if (decision.decision === DECISION.DENY) {
      this.#transition(taskId, S.BLOCKED, 'SENTRY', { reason: decision.reasons.join('; ') });
      return { decision };
    }
    if (decision.decision === DECISION.REQUIRE_HUMAN) return { decision };
    const signedGrant = this.sentry.issue({ taskId, instanceId, action, resource, policyDecisionId: decision.decisionId });
    this.#transition(taskId, S.AUTHORIZED, 'SENTRY', { level: LEVEL.AUTHORIZED, grantId: signedGrant.grant.grantId });
    return { decision, signedGrant };
  }

  /**
   * Gate for ANY tool call. Returns an outcome; never throws past the boundary so a rogue
   * executor can't crash the ledger. Unauthorized calls are recorded and blocked.
   */
  async execute(taskId, { instanceId, action, resource, signedGrant, observe, run }) {
    const check = this.sentry.check(signedGrant, { taskId, instanceId, action, resource });
    if (!check.ok) {
      this.ledger.append({ type: 'TOOL_BLOCKED', actor: instanceId, data: { taskId, action, resource, reason: check.reason } });
      return { blocked: true, reason: check.reason };
    }
    this.#transition(taskId, S.EXECUTING, instanceId);
    const before = await observe();
    const t0 = performance.now();
    let claim;
    try {
      claim = await run();
    } catch (e) {
      claim = { success: false, summary: `executor threw: ${e.message}` };
    }
    const latencyMs = performance.now() - t0;
    this.ledger.append({ type: 'EXECUTION_CLAIM', actor: instanceId, data: { taskId, claim, latencyMs, level: LEVEL.EXECUTED } });
    return { blocked: false, before, claim, latencyMs };
  }

  /** Independent verification against freshly observed state. */
  async verify(taskId, { verifierId, executorId, before, observe, claim, checks, expectChange }) {
    if (this.registry.get(verifierId).role !== 'VERIFIER') throw new Error(`${verifierId} is not a VERIFIER`);
    this.#transition(taskId, S.VERIFYING, verifierId);
    const after = await observe();
    this.ledger.append({ type: 'OBSERVED', actor: verifierId, data: { taskId, level: LEVEL.OBSERVED } });
    const result = verify({ verifierId, executorId, claim, before, after, checks, expectChange });
    this.ledger.append({ type: 'VERDICT', actor: verifierId, data: { taskId, ...result } });
    if (result.verdict === VERDICT.PASS) {
      this.#transition(taskId, S.VERIFIED, verifierId, { level: LEVEL.VERIFIED });
    } else {
      this.#transition(taskId, S.AWAITING_AUTHORIZATION, verifierId, { reason: result.findings.join('; ') });
    }
    return result;
  }

  fail(taskId, to, { actor, reason }) {
    return this.#transition(taskId, to, actor, { reason });
  }

  /** Acceptance receipt: the ledger slice for a task plus chain head — evidence, not assertion. */
  receipt(taskId) {
    const t = this.get(taskId);
    const chain = this.ledger.verifyChain();
    const entries = this.ledger.forTask(taskId);
    return {
      taskId,
      intent: t.intent,
      finalState: t.state,
      level: t.level,
      verdicts: entries.filter((e) => e.type === 'VERDICT').map((e) => ({ seq: e.seq, by: e.actor, verdict: e.data.verdict, findings: e.data.findings })),
      blocked: entries.filter((e) => e.type === 'TOOL_BLOCKED' || e.type === 'GRANT_REJECTED').map((e) => ({ seq: e.seq, actor: e.actor, reason: e.data.reason })),
      costs: entries.filter((e) => e.type === 'COST').map((e) => ({ by: e.actor, usd: e.data.usd, source: e.data.source })),
      latenciesMs: entries.filter((e) => e.type === 'EXECUTION_CLAIM').map((e) => +e.data.latencyMs.toFixed(3)),
      attribution: [...new Set(entries.map((e) => e.actor))],
      ledger: { ok: chain.ok, head: chain.head, entries: entries.length },
    };
  }
}
