import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { storyboard } from '../pitch/storyboard.js';
import * as M from '../pitch/model.js';

describe('pitch module', () => {
  it('every claim cites evidence that exists', () => {
    for (const c of storyboard.claims) {
      assert.ok(c.evidence.length, c.id);
      for (const e of c.evidence) assert.ok(storyboard.evidence[e], `${c.id} -> ${e}`);
    }
  });
  it('answers from verified evidence with presenter attribution', () => {
    const s = M.ask(M.createPitch(storyboard), 'How do you verify agent work?');
    const last = s.log.at(-1);
    assert.equal(last.presenter, 'co_cto');
    assert.equal(last.synthetic, true);
    assert.deepEqual(last.evidence, ['ev_false_success']);
  });
  it('financial questions escalate to the human founder — CFO never invents figures', () => {
    const s = M.ask(M.createPitch(storyboard), 'What is your revenue and how much are you raising?');
    assert.equal(s.floor, 'HUMAN');
    assert.equal(s.log.at(-1).escalated, true);
  });
  it('unsupported questions escalate', () => {
    const s = M.ask(M.createPitch(storyboard), 'Who is your favourite footballer?');
    assert.equal(s.log.at(-1).escalated, true);
  });
  it('pending-evidence claims are withheld during presentation', () => {
    let s = M.createPitch(storyboard);
    s = M.presentScene(M.nextScene(s)); // architecture
    const s26 = s.log.find((l) => l.claimId === 'c_s26');
    assert.equal(s26.withheld, true);
  });
  it('interrupt hands the floor to the human; layouts; evidence open is observable state', () => {
    let s = M.presentScene(M.yieldToPitch(M.createPitch(storyboard)));
    assert.equal(s.layout, 'fullscreen');
    assert.equal(s.concierge, false);
    s = M.interrupt(s);
    assert.equal(s.floor, 'HUMAN');
    for (const l of M.LAYOUTS) assert.equal(M.setLayout(s, l).layout, l);
    assert.throws(() => M.setLayout(s, 'bogus'));
    assert.equal(M.openEvidence(s, 'ev_tests').openEvidence, 'ev_tests');
  });
  it('investor variants share the same factual record hash', async () => {
    const v = M.investorVariant(storyboard, { sceneOrder: ['architecture', 'vision', 'economics'] });
    assert.notDeepEqual(v.scenes, storyboard.scenes);
    assert.equal(await M.recordHash(v), await M.recordHash(storyboard));
    const tampered = { ...storyboard, claims: storyboard.claims.map((c, i) => (i ? c : { ...c, text: c.text + ' 10x revenue!' })) };
    assert.notEqual(await M.recordHash(tampered), await M.recordHash(storyboard));
  });
});
