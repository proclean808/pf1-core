import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { canonical, sha256 } from './canonical.js';
import { redact } from './redact.js';

const GENESIS = '0'.repeat(64);

/**
 * Append-only, hash-chained JSONL audit ledger.
 * - Every entry is redacted before it is hashed or written.
 * - A torn trailing line (crash mid-write) is detected on open, quarantined, and recorded.
 * - Any mid-chain tampering fails `verifyChain()`.
 */
export class Ledger {
  constructor(path) {
    this.path = path;
    this.entries = [];
    this.recovery = null;
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path)) this.#load();
    else writeFileSync(path, '');
  }

  #load() {
    const raw = readFileSync(this.path, 'utf8');
    const lines = raw.split('\n');
    const complete = raw.endsWith('\n') ? lines.slice(0, -1) : lines.slice(0, -1);
    const torn = raw.endsWith('\n') || raw === '' ? null : lines[lines.length - 1];
    for (const [i, line] of complete.entries()) {
      if (!line) continue;
      try {
        this.entries.push(JSON.parse(line));
      } catch {
        throw new Error(`ledger corrupt at line ${i + 1}: not a torn tail, refusing to continue`);
      }
    }
    const check = this.verifyChain();
    if (!check.ok) throw new Error(`ledger chain invalid at seq ${check.badSeq}: ${check.reason}`);
    if (torn) {
      // Rewrite file without the torn tail, then record the recovery as evidence.
      writeFileSync(this.path, complete.filter(Boolean).map((l) => l + '\n').join(''));
      this.recovery = { tornBytes: torn.length };
      this.append({ type: 'LEDGER_RECOVERED', actor: 'system', data: { tornBytes: torn.length } });
    }
  }

  get head() {
    return this.entries.at(-1)?.hash ?? GENESIS;
  }

  append({ type, actor, data = {} }) {
    if (!type || !actor) throw new Error('ledger entry requires type and actor (attribution is mandatory)');
    const body = {
      seq: this.entries.length,
      ts: new Date().toISOString(),
      prev: this.head,
      type,
      actor,
      data: redact(data),
    };
    const entry = { ...body, hash: sha256(canonical(body)) };
    appendFileSync(this.path, JSON.stringify(entry) + '\n');
    this.entries.push(entry);
    return entry;
  }

  verifyChain() {
    let prev = GENESIS;
    for (const e of this.entries) {
      const { hash, ...body } = e;
      if (e.prev !== prev) return { ok: false, badSeq: e.seq, reason: 'prev link mismatch' };
      if (sha256(canonical(body)) !== hash) return { ok: false, badSeq: e.seq, reason: 'hash mismatch' };
      prev = hash;
    }
    return { ok: true, length: this.entries.length, head: prev };
  }

  forTask(taskId) {
    return this.entries.filter((e) => e.data?.taskId === taskId);
  }

  /** Rebuild current task states purely from the ledger (crash/restart recovery). */
  replayTasks() {
    const tasks = new Map();
    for (const e of this.entries) {
      const id = e.data?.taskId;
      if (!id) continue;
      if (e.type === 'TASK_CREATED') tasks.set(id, { ...e.data.contract, state: e.data.state, history: [e.data.state] });
      if (e.type === 'TRANSITION' && tasks.has(id)) {
        const t = tasks.get(id);
        t.state = e.data.to;
        t.history.push(e.data.to);
        if (e.data.level) t.level = e.data.level;
      }
    }
    return tasks;
  }
}
