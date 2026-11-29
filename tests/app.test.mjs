// Behaviour tests for the review-hub logic (no browser needed).  Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, allTabs } from './helpers.mjs';

test('every screen renders without throwing', () => {
  const { app } = makeApp();
  for (const t of allTabs(app)) {
    app.setTab(t);
    assert.doesNotThrow(() => app.renderVals(), 'tab ' + t);
  }
});

test('question bank: 60 per week, 20 per level, well-formed and unique', () => {
  const { app } = makeApp();
  assert.equal(app.QB.length, 600);
  const per = {};
  for (const q of app.QB) {
    per[q.wk + q.lvl] = (per[q.wk + q.lvl] || 0) + 1;
    assert.ok(q.prompt && q.expl, 'prompt/explanation: ' + q.id);
    if (q.kind === 'mc' || q.kind === 'tf') {
      assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a < q.opts.length, 'answer index: ' + q.prompt);
      assert.equal(new Set(q.opts).size, q.opts.length, 'duplicate options: ' + q.prompt);
    }
    if (q.kind === 'fill') assert.ok(q.accept.length && q.accept.every(a => a === a.toLowerCase()), 'fill: ' + q.prompt);
    if (q.kind === 'match') assert.ok(q.pairs.length >= 3, 'match: ' + q.prompt);
    if (q.kind === 'order') assert.ok(q.items.length >= 3, 'order: ' + q.prompt);
  }
  for (const w of app.WEEKS) for (const L of ['E', 'M', 'H']) assert.equal(per[w.n + L], 20, 'week ' + w.n + ' level ' + L);
  assert.equal(new Set(app.QB.map(q => q.prompt)).size, app.QB.length, 'duplicate prompts');
});

test('generated calculation questions are always answerable', () => {
  const { app } = makeApp();
  for (const [type] of app.QGEN) for (let seed = 1; seed <= 3000; seed++) {
    const q = app.genQ(type, seed * 7919 + 13);
    assert.ok(q.a >= 0 && q.opts.length === 4 && new Set(q.opts).size === 4, type + ' seed ' + seed);
  }
});

test('practice rotation: four attempts at one week never repeat a question', () => {
  const { app } = makeApp();
  const seen = new Set();
  for (let r = 0; r < 4; r++) {
    app.startQB('07');
    for (const q of app.QBSEL) { assert.ok(!seen.has(q.id), 'repeat ' + q.id); seen.add(q.id); }
  }
  assert.equal(seen.size, 60);
});

test('wrong answers go to Review mistakes and clear when answered correctly', () => {
  const { app, data } = makeApp();
  app.setTab('test12'); app.startQuiz(); app.mark(false);
  const missed = JSON.parse(data['csc213-missed']);
  assert.equal(missed.length, 1);
  app.setTab('review');
  assert.equal(app.renderVals().qCount, 1);
  app.startQuiz(); app.mark(true);
  assert.equal(JSON.parse(data['csc213-missed']).length, 0);
});

test('XP, levels and badges', () => {
  const { app, toasts } = makeApp();
  app.setTab('qbank'); app.startQB('01'); app.mark(true);
  assert.equal(app.gData().xp, 10);
  app.markDone('ch1');
  assert.equal(app.gData().xp, 35);
  assert.ok(app.gData().badges.first);
  assert.ok(toasts.some(t => t.includes('First steps')));
});

test('corrupted browser storage never breaks the page', () => {
  const junk = ['null', '"text"', '42', '[1,2]', '{"xp":"lots","days":"x","badges":[],"st":{"qb":"a"}}', '{not json', '{"__proto__":{"polluted":1}}'];
  const keys = ['csc213-xp', 'csc213-missed', 'csc213-fc-known', 'csc213-arcade', 'csc213-qb', 'csc213-qb-seen', 'csc213-dq', 'csc213-last', 'csc213-theme', 'csc213-sound', 'csc213-tour', 'csc213-news', 'csc213-w1', 'csc213-w10', 'csc213-w12'];
  for (const j of junk) {
    const store = {}; for (const k of keys) store[k] = j;
    const { app } = makeApp(store);
    assert.doesNotThrow(() => { app.componentDidMount(); for (const t of allTabs(app)) { app.setTab(t); app.renderVals(); } }, 'junk ' + j);
    assert.equal(({}).polluted, undefined, 'prototype pollution');
  }
});

test('restore accepts a real backup and rejects tampered or foreign data', () => {
  const { app } = makeApp({ 'csc213-xp': JSON.stringify({ xp: 120, days: [], badges: {}, st: {} }), 'other-site-key': '"x"' });
  const code = app.backupCode();
  const parsed = app.restoreParse(code);
  assert.ok(parsed['csc213-xp']);
  assert.equal(parsed['other-site-key'], undefined, 'backup must only carry csc213 keys');
  const evil = Buffer.from(JSON.stringify({ 'csc213-xp': '{"xp":5}', 'csc213-evil': '"x"', '__proto__': '{}', 'token': 'abc', 'csc213-last': '<script>' }), 'binary').toString('base64');
  const r = app.restoreParse(evil);
  assert.deepEqual(Object.keys(r).sort(), ['csc213-xp'], 'only known keys with valid JSON values survive');
  assert.throws(() => app.restoreParse('not base64 at all'));
  assert.throws(() => app.restoreParse(Buffer.from('[1,2,3]').toString('base64')));
});

test('restore needs a second confirmation click before overwriting', () => {
  const { app, data } = makeApp();
  const code = Buffer.from(JSON.stringify({ 'csc213-xp': '{"xp":999}' }), 'binary').toString('base64');
  app.setState({ restoreText: code });
  app.doRestore();
  assert.equal(data['csc213-xp'], undefined, 'first click only arms the restore');
  app.doRestore();
  assert.equal(JSON.parse(data['csc213-xp']).xp, 999);
});

test('What’s new changelog is newest-first with valid dates', () => {
  const { app } = makeApp();
  const log = app.changelog();
  for (let i = 0; i < log.length; i++) {
    assert.match(log[i][0], /^\d{4}-\d{2}-\d{2}$/);
    if (i) assert.ok(log[i - 1][0] >= log[i][0], 'order at ' + i);
  }
});

test('glossary search finds terms and filters by week', () => {
  const { app } = makeApp();
  app.setTab('glossary'); app.setState({ glQ: 'gateway', glWk: 'all' });
  const v = app.renderVals();
  assert.ok(v.gItems.length >= 3 && v.gItems.every(t => (t.term + t.def).toLowerCase().includes('gateway')));
  app.setState({ glQ: '', glWk: '12' });
  assert.ok(app.renderVals().gItems.every(t => t.wk === 'W12'));
});

test('final-exam countdown: correct target, phases and daily plan', () => {
  const { app } = makeApp();
  const E = app.examAt();
  assert.equal(new Date(E).toISOString(), '2026-12-03T02:00:00.000Z', 'Thu 3 Dec 09:00 Bangkok time = 02:00 UTC');
  assert.deepEqual(JSON.parse(JSON.stringify(app.cdParts(E - (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000))), { ms: (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000, d: 2, h: 3, m: 4, s: 5 });
  assert.equal(app.cdPhase(E - 2 * 86400000), 'before');
  assert.equal(app.cdPhase(E - 3600000), 'last');
  assert.equal(app.cdPhase(E + 3600000), 'during');
  assert.equal(app.cdPhase(E + 4 * 3600000), 'after');
  assert.equal(app.cdParts(E + 1000).d + app.cdParts(E + 1000).s, 0, 'never negative');
  // the plan follows Bangkok calendar days: 23:30 on 2 Dec is still "1 day left", 00:30 on 3 Dec is exam day
  assert.equal(app.cdPlan(Date.UTC(2026, 11, 2, 16, 30))[3], 1);
  assert.equal(app.cdPlan(Date.UTC(2026, 11, 2, 17, 30))[3], 0);
  assert.equal(app.cdPhase(E + 2.9 * 3600000), 'during', 'exam lasts 3 hours');
});

test('final exam: scope practice, readiness score and checklist', () => {
  const { app, data } = makeApp();
  app.startQB('final');
  assert.equal(app.QBSEL.length, 30);
  assert.ok(app.QBSEL.every(q => q.wk === '10' || q.wk === '12' || (q.wk === '08' && /\bC4\b/.test(q.prompt + q.expl))), 'only Lecture 9 (C4) onwards');
  assert.equal(app.readiness().pct, 0, 'drawing questions alone must not count as practice');
  app.mark(true);
  assert.equal(app.readiness().pracFrac, 1 / 60, 'answering one final-scope question counts');
  for (const k of app.finalSections()) app.markDone(k);
  app.setState({ best10: 80, best12: 75 });
  assert.equal(app.readiness().pct, 70 + Math.round(30 * app.readiness().pracFrac), 'sections 40% + tests 30% + practice');
  app.setTab('final');
  const v = app.renderVals();
  assert.ok(v.isFinal && v.finalChecks.length === 7);
  v.finalChecks[0].onClick();
  assert.equal(JSON.parse(data['csc213-final-check']).notes, true);
});
