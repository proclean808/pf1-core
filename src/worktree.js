/**
 * One builder owns each worktree/task. Other models contribute bounded suggestions, tests and
 * reviews — recorded, never written concurrently.
 */
export class WorktreeLocks {
  constructor({ ledger } = {}) {
    this.ledger = ledger;
    this.owners = new Map(); // taskId -> builderId
    this.suggestions = new Map(); // taskId -> [{from, kind, body}]
    for (const e of ledger?.entries ?? []) {
      if (e.type === 'WORKTREE_ACQUIRED') this.owners.set(e.data.taskId, e.actor);
      if (e.type === 'WORKTREE_RELEASED') this.owners.delete(e.data.taskId);
    }
  }

  acquire(taskId, builderId) {
    const owner = this.owners.get(taskId);
    if (owner && owner !== builderId) throw new Error(`worktree for ${taskId} owned by ${owner}`);
    this.owners.set(taskId, builderId);
    this.ledger?.append({ type: 'WORKTREE_ACQUIRED', actor: builderId, data: { taskId } });
  }

  release(taskId, builderId) {
    if (this.owners.get(taskId) !== builderId) throw new Error('only the owner can release');
    this.owners.delete(taskId);
    this.ledger?.append({ type: 'WORKTREE_RELEASED', actor: builderId, data: { taskId } });
  }

  assertWriter(taskId, instanceId) {
    if (this.owners.get(taskId) !== instanceId) {
      throw new Error(`${instanceId} is not the builder for ${taskId}; submit a suggestion instead`);
    }
  }

  suggest(taskId, from, { kind = 'suggestion', body }) {
    if (this.owners.get(taskId) === from) throw new Error('builder cannot file a suggestion on its own task');
    if (!body || body.length > 2000) throw new Error('suggestions must be non-empty and bounded (≤2000 chars)');
    const list = this.suggestions.get(taskId) ?? [];
    list.push({ from, kind, body });
    this.suggestions.set(taskId, list);
    this.ledger?.append({ type: 'SUGGESTION', actor: from, data: { taskId, kind, body } });
  }
}
