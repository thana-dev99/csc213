// Static security & integrity checks on the published files.  Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, statSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, html } from './helpers.mjs';

const page = html();
const head = page.slice(0, page.indexOf('</head>'));

test('Content-Security-Policy is the first thing in <head> and is strict', () => {
  const m = head.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(m, 'CSP meta missing');
  assert.ok(head.indexOf(m[0]) < head.indexOf('<script'), 'CSP must come before any script');
  const csp = m[1];
  for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-src 'none'", "connect-src 'self'"]) assert.ok(csp.includes(d), 'missing ' + d);
  const scriptSrc = csp.match(/script-src ([^;]+)/)[1];
  assert.ok(!/unsafe-inline|https?:|\*/.test(scriptSrc), 'script-src must not allow inline code or remote hosts');
});

test('every inline script is covered by a CSP hash (and nothing else is)', () => {
  const csp = head.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const allowed = [...csp.matchAll(/'sha256-([^']+)'/g)].map(m => m[1]).sort();
  const actual = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => createHash('sha256').update(m[1], 'utf8').digest('base64')).sort();
  assert.deepEqual(actual, allowed, 'inline scripts changed — rebuild so the CSP hashes match');
});

test('referrer policy is set', () => {
  assert.match(head, /<meta name="referrer" content="(strict-origin-when-cross-origin|no-referrer|same-origin)">/);
});

test('scripts load only from this site and the files exist', () => {
  for (const m of page.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    assert.ok(!/^(https?:)?\/\//.test(m[1]), 'external script: ' + m[1]);
    assert.ok(existsSync(join(ROOT, m[1])), 'missing script: ' + m[1]);
  }
});

test('every local asset referenced by the page exists', () => {
  const refs = new Set([...page.matchAll(/(?:src|href)="(assets\/[^"#?]+)"/g), ...page.matchAll(/url\("(assets\/[^"]+)"\)/g)].map(m => m[1]));
  assert.ok(refs.size > 50, 'expected many asset references');
  for (const r of refs) assert.ok(existsSync(join(ROOT, r)), 'missing asset: ' + r);
});

test('external links open safely (https, new tab with noopener)', () => {
  for (const m of page.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)) {
    assert.ok(m[1].startsWith('https://'), 'insecure link: ' + m[1]);
    assert.ok(/rel="[^"]*noopener/.test(m[0]), 'missing rel=noopener: ' + m[1]);
  }
});

test('no inline event-handler attributes or javascript: URLs', () => {
  assert.ok(!/\son(click|load|error|mouseover|focus|submit)\s*=/i.test(page));
  assert.ok(!/href="javascript:/i.test(page));
});

test('no secrets or credentials committed in published text files', () => {
  const patterns = [/AKIA[0-9A-Z]{16}/, /ghp_[A-Za-z0-9]{36}/, /github_pat_[A-Za-z0-9_]{40,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /sk-[A-Za-z0-9]{32,}/, /xox[baprs]-[A-Za-z0-9-]{10,}/];
  const files = ['index.html', ...readdirSync(join(ROOT, 'assets', 'js')).map(f => join('assets', 'js', f))];
  for (const f of files) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const p of patterns) assert.ok(!p.test(text), 'possible secret in ' + f + ': ' + p);
  }
});

test('page stays light enough for phones', () => {
  assert.ok(statSync(join(ROOT, 'index.html')).size < 2.5 * 1024 * 1024, 'index.html grew past 2.5 MB');
});
