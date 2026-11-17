import { randomUUID } from 'node:crypto';
import { roleMay, CONSEQUENTIAL } from './roles.js';
import { findSecrets } from './redact.js';

export const DECISION = Object.freeze({ ALLOW: 'ALLOW', DENY: 'DENY', REQUIRE_HUMAN: 'REQUIRE_HUMAN' });

/** Data classes that may never reach a model without explicit per-task authorization. */
export const RESTRICTED_CLASSES = new Set(['proprietary', 'investor_record', 'credential']);

/**
 * Policy engine. Every consequential action requires a decision; every decision is evidence.
 */
export class Policy {
  constructor({ registry, ledger, locks }) {
    this.registry = registry;
    this.ledger = ledger;
    this.locks = locks;
  }

  /**
   * @param {object} req
   * @param {object} req.contract  task contract (authorizedDataClasses, allowedActions)
   * @param {string} req.instanceId
   * @param {string} req.action
   * @param {string} req.resource
   * @param {number} [req.estimatedUsd]  pre-check only; actual cost is charged from measured usage
   * @param {{classes?:string[], text?:string}} [req.payload]  what would be sent to a model/tool
   * @param {{by:string, at:number}} [req.humanApproval]
   */
  decide(req) {
    const reasons = [];
    const inst = this.registry.get(req.instanceId);
    let decision = DECISION.ALLOW;
    const deny = (r) => { reasons.push(r); decision = DECISION.DENY; };

    if (!roleMay(inst.role, req.action)) deny(`role ${inst.role} may not ${req.action}`);
    if (!req.contract.allowedActions?.includes(req.action)) deny(`action ${req.action} not in task contract`);
    if (req.estimatedUsd && !this.registry.canSpend(inst.id, req.estimatedUsd)) deny('instance budget exhausted');

    if (['write', 'execute', 'push'].includes(req.action)) {
      try { this.locks.assertWriter(req.contract.taskId, inst.id); } catch (e) { deny(e.message); }
    }

    for (const cls of req.payload?.classes ?? []) {
      if (RESTRICTED_CLASSES.has(cls) && !req.contract.authorizedDataClasses?.includes(cls)) {
        deny(`data class ${cls} not authorized for this task`);
      }
    }
    if (req.payload?.text && findSecrets(req.payload.text).length) deny('payload contains a credential pattern');

    if (decision === DECISION.ALLOW && CONSEQUENTIAL.has(req.action) && !req.humanApproval?.by) {
      decision = DECISION.REQUIRE_HUMAN;
      reasons.push(`${req.action} is consequential: human approval required`);
    }

    const record = {
      decisionId: randomUUID(),
      taskId: req.contract.taskId,
      instanceId: inst.id,
      action: req.action,
      resource: req.resource,
      decision,
      reasons,
      humanApproval: req.humanApproval ?? null,
    };
    this.ledger.append({ type: 'POLICY_DECISION', actor: 'SENTRY', data: record });
    return record;
  }
}
