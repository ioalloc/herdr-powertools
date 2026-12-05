// The statuslines in statusline/: their rules, their files as Agent Usage reads them, and each
// run as the agents run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as claude from './statusline/claude.mjs';
import * as agy from './statusline/agy.mjs';
import { fromCache, agyFromCache } from './limits.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const NOW = Date.UTC(2026, 11, 5, 12);
const plain = (s) => s.replace(/\x1b\[\d+m/g, '');
const CLOCK = '\\d\\d:\\d\\d', DAY = '(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \\d\\d:\\d\\d';

// ---------------------------------------------------------------- Claude Code

test('Claude: a window of rate_limits is a reading, its reset in seconds or as a date', () => {
  assert.deepEqual(claude.reading({ used_percentage: 42, resets_at: 1_800_000_000 }), { pct: 42, resets: 1_800_000_000_000 });
  assert.deepEqual(claude.reading({ used_percentage: 7.5, resets_at: '2026-12-08T12:00:00Z' }), { pct: 7.5, resets: Date.UTC(2026, 11, 8, 12) });
  assert.equal(claude.reading({ resets_at: 1_800_000_000 }), null);
  assert.equal(claude.reading({ used_percentage: 3, resets_at: 'soon' }), null);
  assert.equal(claude.reading(null), null);
});

test('Claude: an idle session puts nothing back, a fresh fall of 5 points is a reset, a new window starts over', () => {
  const resets = NOW + 3 * D;
  const r = (pct, at = resets) => ({ pct, resets: at });
  let c = claude.next({}, r(42), null, 'a', NOW);
  assert.equal(c.sevenDay, 42);
  assert.deepEqual(c.week.samples, [[NOW, 42]]);
  c = claude.next(c, r(42), null, 'a', NOW + 5 * MIN); // redrawn, not moved
  assert.deepEqual(c.week.samples, [[NOW, 42]]);
  assert.deepEqual(c.week.seen.a, [42, NOW]);
  c = claude.next(c, r(39), null, 'b', NOW + 10 * MIN); // a session first seen, its reading older
  assert.equal(c.sevenDay, 42);
  c = claude.next(c, r(45), null, 'a', NOW + 20 * MIN);
  c = claude.next(c, r(41), null, 'b', NOW + 21 * MIN); // moved, but under 5 points below
  assert.equal(c.sevenDay, 45);
  assert.deepEqual(c.week.samples.map((s) => s[1]), [42, 42, 45, 45]); // each fresh reading samples the believed one
  c = claude.next(c, r(12), null, 'a', NOW + 30 * MIN); // a's own reading fell: a reset
  assert.equal(c.sevenDay, 12);
  assert.deepEqual(c.week.samples, [[NOW + 30 * MIN, 12]]);
  assert.equal(claude.next(structuredClone(c), r(60, resets - 2 * D), null, 'c', NOW + 31 * MIN).sevenDay, 12, 'an older window');
  const fresh = claude.next(structuredClone(c), r(3, resets + 7 * D), null, 'a', NOW + 40 * MIN);
  assert.deepEqual([fresh.sevenDay, fresh.sevenDayResets, Object.keys(fresh.week.seen)], [3, resets + 7 * D, ['a']]);
});

test('Claude: the five-hour window shows while it lasts; the file reads as the widget reads it', () => {
  const resets = NOW + 3 * D, five = NOW + 2 * H;
  const c = claude.next({}, { pct: 42, resets }, { pct: 12, resets: five }, 'a', NOW);
  assert.deepEqual([c.fiveHour, c.fiveHourResets, c.five.samples], [12, five, undefined]);
  assert.deepEqual(fromCache(JSON.stringify(c)), { pct: 42, resets, samples: [[NOW, 42]], fiveHour: { pct: 12, resets: five } });
  const later = claude.next(c, { pct: 43, resets }, null, 'a', five + MIN);
  assert.equal(later.fiveHour, undefined);
  assert.equal(later.five.peak, 12);
});

test('Claude: the line', () => {
  const state = { sevenDay: 42, sevenDayResets: NOW + 3 * D, fiveHour: 91.6, fiveHourResets: NOW + 2 * H };
  const input = { model: { display_name: 'Fable 5.2' }, workspace: { current_dir: '/p/demo' } };
  assert.match(plain(claude.line(input, state, NOW)), new RegExp(`^Fable 5\\.2 · demo · 5h 92% ↻${CLOCK} · 7d 42% ↻${DAY}$`));
  assert.ok(claude.line(input, state, NOW).includes('\x1b[31m92%'), 'red from 90%');
  assert.equal(plain(claude.line({ model: { id: 'claude-x' }, cwd: '/p/demo' }, { ...state, fiveHourResets: NOW - 1 }, NOW)).replace(/↻.*/, ''), 'claude-x · demo · 7d 42% ');
  assert.equal(claude.line({}, {}, NOW), '');
});

// ---------------------------------------------------------------- Antigravity

test('Antigravity: the quota as readings; a window not started has no reset', () => {
  const at = new Date(NOW + 4 * D).toISOString();
  assert.deepEqual(agy.quota({
    'gemini-weekly': { remaining_fraction: 0.9761, reset_time: at },
    'gemini-5h': { remaining_fraction: 1, reset_time: new Date(NOW + 5 * H).toISOString() },
    '3p-weekly': { remaining_fraction: 1, reset_time: '1970-01-01T00:00:00Z' },
    '3p-5h': { remaining_fraction: -0.2, reset_time: at },
    odd: { remaining_fraction: 'x' },
    none: null,
  }), [
    { id: 'gemini-weekly', pct: 2.39, resets: NOW + 4 * D },
    { id: 'gemini-5h', pct: 0, resets: null },
    { id: '3p-weekly', pct: 0, resets: null },
    { id: '3p-5h', pct: 100, resets: NOW + 4 * D },
  ]);
  assert.deepEqual(agy.quota(undefined), []);
});

test('Antigravity: a window starts, an idle session puts nothing back, a fresh fall of 5 points is a reset', () => {
  const resets = NOW + 4 * D;
  const rd = (id, pct, r = resets) => ({ id, pct, resets: r });
  let c = agy.next({}, [rd('gemini-weekly', 30), rd('3p-weekly', 0, null)], 'p1', NOW);
  assert.deepEqual(c.buckets['3p-weekly'], { window: 'weekly', pct: 0, resets: null, samples: [[NOW, 0]], seen: { p1: [0, NOW] } });
  c = agy.next(c, [rd('3p-weekly', 4, NOW + 6 * D)], 'p1', NOW + MIN);
  assert.deepEqual([c.buckets['3p-weekly'].pct, c.buckets['3p-weekly'].resets], [4, NOW + 6 * D], 'the window started');
  c = agy.next(c, [rd('gemini-weekly', 27)], 'p2', NOW + 2 * MIN); // a session first seen, its reading older
  c = agy.next(c, [rd('gemini-weekly', 30)], 'p1', NOW + 3 * MIN); // redrawn, not moved
  assert.equal(c.buckets['gemini-weekly'].pct, 30);
  assert.deepEqual(c.buckets['gemini-weekly'].samples, [[NOW, 30], [NOW + 2 * MIN, 30]]);
  c = agy.next(c, [rd('gemini-weekly', 24, resets + 5 * MIN)], 'p1', NOW + 4 * MIN);
  assert.deepEqual(c.buckets['gemini-weekly'], { window: 'weekly', pct: 24, resets: resets + 5 * MIN, samples: [[NOW + 4 * MIN, 24]], seen: { p1: [24, NOW + 4 * MIN], p2: [27, NOW + 2 * MIN] } });
  const ended = agy.next(structuredClone(c), [rd('gemini-weekly', 1, resets + 7 * D)], 'p2', resets + 6 * MIN);
  assert.deepEqual(ended.buckets['gemini-weekly'].seen, { p2: [1, resets + 6 * MIN] });
  assert.deepEqual(Object.keys(agy.next({ v: 0, buckets: { x: {} } }, [], 'p1', NOW).buckets), [], 'another version starts over');
});

test('Antigravity: the file reads as the widget reads it', () => {
  const c = agy.next({}, [{ id: 'gemini-weekly', pct: 30, resets: NOW + 4 * D }, { id: 'gemini-5h', pct: 10, resets: NOW + 3 * H }, { id: '3p-weekly', pct: 0, resets: null }], 'p1', NOW);
  assert.deepEqual(agyFromCache(JSON.stringify(c)), { at: NOW, groups: {
    gemini: { week: { pct: 30, resets: NOW + 4 * D, samples: [[NOW, 30]], at: NOW }, fiveHour: { pct: 10, resets: NOW + 3 * H } },
    '3p': { week: { pct: 0, resets: null, samples: [[NOW, 0]], at: NOW }, fiveHour: null },
  } });
});

test('Antigravity: the line, by group, a window since reset at 0%', () => {
  const b = (window, pct, resets) => ({ window, pct, resets, samples: [], seen: {} });
  const state = { v: 1, buckets: {
    '3p-weekly': b('weekly', 0, null), 'gemini-weekly': b('weekly', 30, NOW + 4 * D), 'gemini-5h': b('5h', 72, NOW - MIN), 'gemini-other': b(null, 5, null), '3p-5h': b('5h', 0, null),
  } };
  assert.match(plain(agy.line(state, NOW)), new RegExp(`^Gemini 5h 0% · 7d 30% ↻${DAY}  │  Claude/GPT 5h 0% · 7d 0%  │  gemini-other gemini-other 5%$`));
  assert.equal(agy.line({ v: 2, buckets: state.buckets }, NOW), '');
});

// ---------------------------------------------------------------- as programs

function home() { return fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-')); }
const run = (file, h, input, args = []) => spawnSync(process.execPath, [...args, file], { input, env: { ...process.env, HOME: h }, encoding: 'utf8' });
const CLAUDE = path.join(DIR, 'statusline', 'claude.mjs'), AGY = path.join(DIR, 'statusline', 'agy.mjs');
const CLAUDE_FILE = '.claude/statusline/.usage-cache.json', AGY_FILE = '.gemini/antigravity-cli/statusline/.usage-cache.json';

test('as programs: they write their files and print the line, through a link too, and never fail', () => {
  const h = home();
  try {
    const t = Date.now();
    const link = path.join(h, 'claude-line.mjs');
    fs.symlinkSync(CLAUDE, link);
    const r = run(link, h, JSON.stringify({ session_id: 's', model: { display_name: 'Fable' }, cwd: '/p/demo',
      rate_limits: { seven_day: { used_percentage: 42, resets_at: Math.round((t + 3 * D) / 1000) } } }));
    assert.equal(r.status, 0);
    assert.match(plain(r.stdout), /^Fable · demo · 7d 42% ↻/);
    assert.equal(fromCache(fs.readFileSync(path.join(h, CLAUDE_FILE), 'utf8')).pct, 42);
    assert.equal(fs.existsSync(path.join(h, CLAUDE_FILE + '.lock')), false);

    const a = run(AGY, h, JSON.stringify({ quota: { 'gemini-weekly': { remaining_fraction: 0.75, reset_time: new Date(t + 4 * D).toISOString() } } }));
    assert.equal(a.status, 0);
    assert.match(plain(a.stdout), /^Gemini 7d 25% ↻/);
    assert.equal(agyFromCache(fs.readFileSync(path.join(h, AGY_FILE), 'utf8')).groups.gemini.week.pct, 25);
    for (const f of [CLAUDE, AGY]) {
      const bad = run(f, h, '{');
      assert.deepEqual([bad.status, bad.stderr], [0, '']);
    }
    assert.match(plain(run(AGY, h, '{').stdout), /^Gemini 7d 25%/, 'without a quota: what the file believes');
  } finally { fs.rmSync(h, { recursive: true, force: true }); }
});

test('as programs: imported, they run nothing', () => {
  const h = home();
  try {
    for (const f of [CLAUDE, AGY]) {
      const input = JSON.stringify({ rate_limits: { seven_day: { used_percentage: 1, resets_at: 4_000_000_000 } }, quota: { 'gemini-5h': { remaining_fraction: 0.5, reset_time: '2099-01-01T00:00:00Z' } } });
      const r = run(`await import(${JSON.stringify(f)})`, h, input, ['--input-type=module', '-e']);
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
    }
    assert.deepEqual(fs.readdirSync(h), []);
  } finally { fs.rmSync(h, { recursive: true, force: true }); }
});
