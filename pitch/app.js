import { storyboard } from './storyboard.js';
import * as M from './model.js';

const $ = (sel) => document.querySelector(sel);
let state = M.createPitch(storyboard);
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;

function speakLatest() {
  if (!synth) return;
  const last = state.log.at(-1);
  if (!last || !last.synthetic || state.floor === 'HUMAN') return;
  const u = new SpeechSynthesisUtterance(`${last.label}. ${last.text}`);
  u.rate = 1.05;
  synth.speak(u);
}

function render() {
  const { sb } = state;
  document.body.dataset.layout = state.layout;
  document.body.dataset.floor = state.floor;
  document.body.dataset.openEvidence = state.openEvidence ?? '';
  $('#concierge').hidden = !state.concierge;
  document.querySelectorAll('[data-set-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setLayout === state.layout)));

  $('#presenters').innerHTML = Object.entries(sb.presenters).map(([id, p]) => `
    <div class="card ${state.speaking === id ? 'speaking' : ''}" data-color="${p.color}" data-presenter="${id}">
      <div class="tag">${p.synthetic ? 'Synthetic AI presenter' : 'Human'}</div>
      <strong>${p.label}</strong>
    </div>`).join('');

  $('#scene-title').textContent = sb.scenes[state.sceneIndex].title;
  $('#log').innerHTML = state.log.map((l) => {
    if (l.divider) return `<li class="divider">${escapeHtml(l.text)}</li>`;
    const color = sb.presenters[l.presenter]?.color ?? '#555';
    const cls = [l.escalated && 'escalated', l.withheld && 'withheld', l.interrupt && 'interrupt'].filter(Boolean).join(' ');
    const ev = (l.evidence ?? []).map((id) => `<button class="ev" data-evidence="${id}">evidence:${id}</button>`).join('');
    return `<li class="${cls}" data-color="${color}"><span class="who">${escapeHtml(l.label)}${l.synthetic ? ' · AI' : ''}</span>${escapeHtml(l.text)}${ev}</li>`;
  }).join('');

  // CSP forbids inline style attributes; apply colors through CSSOM instead.
  document.querySelectorAll('[data-color]').forEach((el) => el.style.setProperty('--c', el.dataset.color));

  const ev = state.openEvidence && sb.evidence[state.openEvidence];
  $('#evidence').hidden = !ev;
  if (ev) {
    $('#evidence-body').innerHTML = Object.entries({ id: state.openEvidence, ...ev })
      .map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(String(v))}</dd>`).join('');
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function update(next, { speak = false } = {}) {
  state = next;
  render();
  if (speak) speakLatest();
}

function doInterrupt() {
  synth?.cancel();
  update(M.interrupt(state));
}

$('#start').addEventListener('click', () => update(M.presentScene(M.yieldToPitch(state)), { speak: true }));
$('#next').addEventListener('click', () => update(M.presentScene(M.nextScene(state)), { speak: true }));
$('#interrupt').addEventListener('click', doInterrupt);
$('#resume').addEventListener('click', () => update(M.resume(state)));
$('#close-evidence').addEventListener('click', () => update({ ...state, openEvidence: null }));
document.querySelectorAll('[data-set-layout]').forEach((b) => b.addEventListener('click', () => update(M.setLayout(state, b.dataset.setLayout))));
$('#log').addEventListener('click', (e) => {
  const id = e.target?.dataset?.evidence;
  if (id) update(M.openEvidence(state, id));
});
$('#ask-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#ask').value.trim();
  if (!q) return;
  synth?.cancel();
  $('#ask').value = '';
  update(M.ask(M.resume(state), q), { speak: true });
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); doInterrupt(); }
  if (e.key === 'Escape' && state.layout === 'fullscreen') update(M.setLayout(state, 'cards'));
});

// Voice question (barge-in): starting the mic cancels any presenter speech first.
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Rec) {
  $('#mic').addEventListener('click', () => {
    doInterrupt();
    const r = new Rec();
    r.lang = 'en-US';
    r.onresult = (ev) => update(M.ask(M.resume(state), ev.results[0][0].transcript), { speak: true });
    r.start();
  });
} else {
  $('#mic').disabled = true;
  $('#mic').title = 'Speech recognition not supported in this browser';
}

$('#venture').textContent = storyboard.venture;
$('#tagline').textContent = storyboard.tagline;
M.recordHash(storyboard).then((h) => { $('#record').textContent = `Factual record sha256: ${h}`; });
render();
