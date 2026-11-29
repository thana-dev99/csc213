// Loads the review-hub app logic from index.html into a sandbox, with fake browser APIs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const html = () => readFileSync(join(ROOT, 'index.html'), 'utf8');

export function appScript(src = html()) {
  const start = src.indexOf('<script type="text/x-dc"');
  if (start < 0) throw new Error('x-dc script not found');
  const open = src.indexOf('>', start) + 1;
  const end = src.indexOf('</script>', open);
  return src.slice(open, end);
}

/** Create a fresh app instance. `store` pre-fills localStorage (values are raw strings). */
export function makeApp(store = {}) {
  const data = { ...store };
  const toasts = [];
  const localStorage = {
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null,
    get length() { return Object.keys(data).length; }
  };
  const el = () => ({ style: {}, classList: { add() {} }, appendChild() {}, remove() {}, setAttribute() {}, children: [], firstChild: null });
  const document = {
    documentElement: { dataset: {} }, body: { appendChild() {}, insertBefore() {}, firstChild: null },
    getElementById: () => null, createElement: el, addEventListener() {}, removeEventListener() {}
  };
  const window = { scrollTo() {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 1200, innerHeight: 800 };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Set, Map, Number, String, Boolean, RegExp, Error, Promise, Symbol, Intl,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, escape, unescape,
    btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
    localStorage, document, window, location: { reload() {} }, navigator: {},
    performance: { now: () => 0 }, requestAnimationFrame: () => 0,
    setTimeout: f => { f(); return 0; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {}
  });
  vm.runInContext('class DCLogic { constructor(p) { this.props = p || {}; } }\n' + appScript() + '\n;this.Component = Component;', ctx);
  const app = new ctx.Component({ passScore: 70, shuffleQuiz: true, showFlashcards: true });
  app.setState = function (p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); };
  app.toast = m => toasts.push(m);
  app.confetti = () => {};
  app.sound = () => {};
  return { app, data, toasts };
}

export function allTabs(app) {
  const tabs = ['home', 'arcade', 'qbank', 'glossary', 'review', 'final'];
  for (const w of app.WEEKS) for (const it of w.items) tabs.push(it[0]);
  return tabs;
}
