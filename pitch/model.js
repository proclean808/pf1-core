/** Pure pitch model — runs identically in the browser and under node:test. */

export const LAYOUTS = ['cards', 'quadrants', 'floating', 'fullscreen'];

function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

/** Hash of the factual record (claims + evidence). Investor variants must share it. */
export async function recordHash(sb) {
  const bytes = new TextEncoder().encode(canonical({ claims: sb.claims, evidence: sb.evidence }));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** An investor variant may only reorder scenes / emphasize claims — never edit the record. */
export function investorVariant(sb, { sceneOrder }) {
  const scenes = sceneOrder.map((id) => {
    const s = sb.scenes.find((x) => x.id === id);
    if (!s) throw new Error(`unknown scene ${id}`);
    return s;
  });
  return { ...sb, scenes };
}

export function createPitch(sb) {
  return {
    sb,
    sceneIndex: 0,
    layout: 'cards',
    floor: 'AGENTS',
    speaking: null,
    openEvidence: null,
    concierge: true,
    log: [],
  };
}

const say = (state, presenter, text, meta = {}) => ({
  ...state,
  speaking: presenter,
  log: [...state.log, { presenter, label: state.sb.presenters[presenter].label, synthetic: state.sb.presenters[presenter].synthetic, text, ...meta }],
});

const evidenceVerified = (sb, claim) => claim.evidence.length > 0 && claim.evidence.every((id) => sb.evidence[id]?.status === 'verified');

export function presentScene(state) {
  const scene = state.sb.scenes[state.sceneIndex];
  const claims = state.sb.claims.filter((c) => c.scene === scene.id);
  let s = { ...state, floor: 'AGENTS', log: [...state.log, { presenter: 'scene', label: 'Scene', synthetic: false, text: scene.title, divider: true }] };
  for (const c of claims) {
    if (evidenceVerified(s.sb, c)) s = say(s, c.presenter, c.text, { claimId: c.id, evidence: c.evidence });
    else s = say(s, c.presenter, `I can't present "${c.text}" — its evidence is pending. The founder will cover it.`, { claimId: c.id, withheld: true });
  }
  return s;
}

export function nextScene(state) {
  return { ...state, sceneIndex: Math.min(state.sceneIndex + 1, state.sb.scenes.length - 1), openEvidence: null };
}

/** Investor Q&A. Answers only from verified claims; otherwise escalates to the human founder. */
export function ask(state, question) {
  const q = question.toLowerCase();
  const tokens = q.match(/[a-z0-9]+/g) ?? [];
  const hit = (k) => (k.includes(' ')
    ? q.includes(k)
    : tokens.some((t) => t === k || (k.length >= 5 && t.startsWith(k.slice(0, -1)))));
  const scored = state.sb.claims
    .map((c) => ({ c, score: c.keywords.filter(hit).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  let s = { ...state, log: [...state.log, { presenter: 'investor', label: 'Investor', synthetic: false, text: question }] };
  const best = scored[0]?.c;
  if (!best) return escalate(s, question, 'no supporting claim in the record');
  // If ANY equally-relevant claim lacks verified evidence, the human answers — never a partial AI answer.
  const top = scored.filter((x) => x.score === scored[0].score).map((x) => x.c);
  const unverified = top.find((c) => !evidenceVerified(s.sb, c));
  if (unverified) return escalate(s, question, `evidence for "${unverified.id}" is not verified`);
  return say(s, best.presenter, best.text, { claimId: best.id, evidence: best.evidence });
}

export function escalate(state, question, reason) {
  return {
    ...state,
    floor: 'HUMAN',
    speaking: 'founder',
    log: [...state.log, { presenter: 'founder', label: 'Escalated to founder', synthetic: false, text: `Escalated: "${question}" (${reason})`, escalated: true }],
  };
}

export function interrupt(state, by = 'investor') {
  return { ...state, floor: 'HUMAN', speaking: null, log: [...state.log, { presenter: by, label: 'Interrupt', synthetic: false, text: '— interrupted —', interrupt: true }] };
}

export function resume(state) {
  return { ...state, floor: 'AGENTS' };
}

export function setLayout(state, layout) {
  if (!LAYOUTS.includes(layout)) throw new Error(`unknown layout ${layout}`);
  return { ...state, layout };
}

export function openEvidence(state, evidenceId) {
  if (!state.sb.evidence[evidenceId]) throw new Error(`unknown evidence ${evidenceId}`);
  return { ...state, openEvidence: evidenceId };
}

/** Concierge yields screen space to the cinematic pitch. */
export function yieldToPitch(state) {
  return { ...state, concierge: false, layout: 'fullscreen' };
}
