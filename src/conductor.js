/**
 * Voice-first conductor: floor control with mandatory attribution and human barge-in.
 * This is the transport-agnostic core; a real ECHO adapter (STT/TTS) calls these methods.
 */
export class Conductor {
  constructor({ ledger, clock = () => performance.now() } = {}) {
    this.ledger = ledger;
    this.clock = clock;
    this.queue = [];
    this.current = null; // { speaker, text, startedAt, cancel }
    this.floor = 'AGENTS';
    this.transcript = [];
  }

  enqueue({ speaker, role, text }) {
    if (!speaker || !role) throw new Error('every utterance must be attributed (speaker + role)');
    this.queue.push({ speaker, role, text });
  }

  /** Start the next utterance. `onCancel` is the adapter hook that stops TTS playback. */
  next(onCancel = () => {}) {
    if (this.floor === 'HUMAN') return null;
    const u = this.queue.shift();
    if (!u) return null;
    this.current = { ...u, startedAt: this.clock(), cancel: onCancel };
    this.transcript.push({ ...u, status: 'speaking' });
    this.ledger?.append({ type: 'UTTERANCE_START', actor: u.speaker, data: { role: u.role, text: u.text } });
    return this.current;
  }

  finish() {
    if (!this.current) return;
    this.transcript.at(-1).status = 'completed';
    this.ledger?.append({ type: 'UTTERANCE_END', actor: this.current.speaker, data: {} });
    this.current = null;
  }

  /** Human interrupts: stop the agent immediately, hold the floor, measure latency. */
  humanInterrupt(humanId = 'founder') {
    const t0 = this.clock();
    let interrupted = null;
    if (this.current) {
      this.current.cancel();
      interrupted = this.current.speaker;
      this.transcript.at(-1).status = 'interrupted';
      this.current = null;
    }
    this.floor = 'HUMAN';
    const latencyMs = this.clock() - t0;
    this.ledger?.append({ type: 'HUMAN_INTERRUPT', actor: humanId, data: { interrupted, latencyMs } });
    return { interrupted, latencyMs };
  }

  yieldFloor(humanId = 'founder') {
    this.floor = 'AGENTS';
    this.ledger?.append({ type: 'FLOOR_YIELDED', actor: humanId, data: {} });
  }
}
