import { ROLES } from './roles.js';

/**
 * Instance registry. "Four instances per provider" is a configurable TARGET, not an entitlement
 * or a fourfold quota. Each instance has its own identity, budget, task and evidence trail.
 */
export class InstanceRegistry {
  constructor({ targetPerProvider = 4, ledger } = {}) {
    this.targetPerProvider = targetPerProvider;
    this.ledger = ledger;
    this.instances = new Map();
    for (const e of ledger?.entries ?? []) {
      if (e.type === 'INSTANCE_REGISTERED') this.instances.set(e.data.instance.id, { ...e.data.instance });
      if (e.type === 'INSTANCE_ONLINE') this.instances.get(e.data.instanceId).online = true;
      if (e.type === 'COST') this.instances.get(e.actor).spentUsd = e.data.spentUsd;
    }
  }

  register({ id, provider, model, role, device = 'remote', budgetUsd }) {
    if (this.instances.has(id)) throw new Error(`instance ${id} already registered`);
    if (!ROLES[role]) throw new Error(`unknown role ${role}`);
    if (typeof budgetUsd !== 'number' || budgetUsd < 0) throw new Error('each instance needs an explicit budget');
    const sameProvider = [...this.instances.values()].filter((i) => i.provider === provider).length;
    if (sameProvider >= this.targetPerProvider) {
      throw new Error(`provider ${provider} at configured target of ${this.targetPerProvider} instances`);
    }
    const inst = { id, provider, model, role, device, budgetUsd, spentUsd: 0, taskId: null, online: false };
    this.instances.set(id, inst);
    this.ledger?.append({ type: 'INSTANCE_REGISTERED', actor: 'system', data: { instance: inst } });
    return inst;
  }

  get(id) {
    const i = this.instances.get(id);
    if (!i) throw new Error(`unknown instance ${id}`);
    return i;
  }

  /** Online status must be independently confirmed (e.g. a heartbeat observed by someone else). */
  confirmOnline(id, { observedBy, evidence }) {
    if (!observedBy || observedBy === id) throw new Error('online status must be confirmed by a different party');
    const i = this.get(id);
    i.online = true;
    this.ledger?.append({ type: 'INSTANCE_ONLINE', actor: observedBy, data: { instanceId: id, evidence } });
  }

  canSpend(id, usd) {
    const i = this.get(id);
    return i.spentUsd + usd <= i.budgetUsd;
  }

  /** Record a measured cost. Never estimated — callers pass provider-reported usage. */
  charge(id, usd, { taskId, source }) {
    if (!source) throw new Error('cost must cite its measurement source');
    const i = this.get(id);
    if (!this.canSpend(id, usd)) throw new Error(`instance ${id} budget exceeded`);
    i.spentUsd += usd;
    this.ledger?.append({ type: 'COST', actor: id, data: { taskId, usd, source, spentUsd: i.spentUsd } });
  }
}
