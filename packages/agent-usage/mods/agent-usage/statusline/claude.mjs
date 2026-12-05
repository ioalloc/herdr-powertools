#!/usr/bin/env node
// Claude Code status line: the model, the folder and the subscription limits (5 hours, 7 days).
// In ~/.claude/settings.json:
//
//   "statusLine": { "type": "command", "command": "node <this file>" }
//
// It also keeps ~/.claude/statusline/.usage-cache.json, the file Agent Usage reads Claude's limits
// from (collect.mjs `claudeLimits()`, limits.js `fromCache()`): it asks the network nothing, and
// Claude Code has the limits already.
//
// Every Claude Code session runs this with the reading of its own last reply, so an idle session
// redrawn later puts an older, lower reading back. So the file keeps each session's last reading
// (`seen`): a reading that didn't move is an idle session's and changes nothing; one that moved is
// fresh, and a fresh one RESET_POINTS or more under the believed reading is a reset of the limit.
//
// The file:
//   sevenDay, sevenDayResets   the believed 7-day reading (%) and its reset (ms)
//   fiveHour, fiveHourResets   the same for the 5-hour window, while it lasts
//   week   { resets, peak, samples: [[ms, %]], seen: { session id: [%, ms it moved there] } }
//   five   { resets, peak, seen }: the 5-hour window's state, read by nothing else
//   at     when it was written (ms)
//
// Claude Code gives `rate_limits` only to claude.ai subscribers, and only after the session's
// first reply. Without it nothing is written and the line shows no limits.
//
// Imported, it runs nothing: its rules are exported for statusline.test.mjs.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = () => path.join(os.homedir(), '.claude', 'statusline');
const CACHE = () => path.join(DIR(), '.usage-cache.json');
export const RESET_POINTS = 5; // a fresh reading this far under the believed one is a reset
const SAME_WINDOW_MS = 3600_000; // resets this close are one window
const SAMPLE_KEEP_MS = 3 * 3600_000; // Agent Usage's burst looks back 90 minutes
const SEEN_MOST = 500;

const toMs = (x) => (typeof x === 'number' ? x * 1000 : typeof x === 'string' ? Date.parse(x) : NaN);
// A window of Claude Code's `rate_limits`: { pct, resets } or null.
export function reading(w) {
  if (!w || typeof w !== 'object' || !Number.isFinite(w.used_percentage)) return null;
  const resets = toMs(w.resets_at);
  return Number.isFinite(resets) ? { pct: w.used_percentage, resets } : null;
}

// One window's believed reading, from session `sid`'s reading `r` at `now`; with `samples`, the
// readings of the last SAMPLE_KEEP_MS, one a minute.
export function step(win, r, sid, now, samples) {
  if (!win || !win.seen || r.resets > win.resets + SAME_WINDOW_MS) {
    win = { resets: r.resets, peak: r.pct, seen: {} };
    if (samples) win.samples = [];
  } else if (r.resets < win.resets - SAME_WINDOW_MS) {
    return win; // an older window's reading
  }
  const prev = win.seen[sid];
  const moved = !prev || prev[0] !== r.pct;
  win.seen[sid] = [r.pct, moved ? now : prev[1]];
  if (!moved) return win;
  if (prev && r.pct <= win.peak - RESET_POINTS) {
    win.peak = r.pct;
    if (samples) win.samples = [];
  } else if (r.pct > win.peak) {
    win.peak = r.pct;
  }
  if (samples) {
    const s = (win.samples || []).filter((x) => now - x[0] <= SAMPLE_KEEP_MS);
    const last = s[s.length - 1];
    if (last && Math.floor(last[0] / 60000) === Math.floor(now / 60000)) s.pop();
    s.push([now, win.peak]);
    win.samples = s;
  }
  const ids = Object.keys(win.seen);
  if (ids.length > SEEN_MOST) {
    ids.sort((a, b) => win.seen[a][1] - win.seen[b][1]);
    for (const id of ids.slice(0, ids.length - SEEN_MOST)) delete win.seen[id];
  }
  return win;
}

// The file as written after session `sid`'s readings `r7`, `r5` at `now`, from the file `c`.
export function next(c, r7, r5, sid, now) {
  let week = c.week && typeof c.week === 'object' ? c.week : null;
  let five = c.five && typeof c.five === 'object' ? c.five : null;
  if (r7) week = step(week, r7, sid, now, true);
  if (r5) five = step(five, r5, sid, now, false);
  const out = { at: now };
  if (week) Object.assign(out, { sevenDay: week.peak, sevenDayResets: week.resets });
  if (five && five.resets > now) Object.assign(out, { fiveHour: five.peak, fiveHourResets: five.resets });
  if (week) out.week = week;
  if (five) out.five = five;
  return out;
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

// Sessions draw at the same time: one at a time reads and writes the file.
function locked(now, fn) {
  const lock = CACHE() + '.lock';
  const until = now + 400;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') return null;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 5000) { fs.rmdirSync(lock); continue; } } catch {}
      if (Date.now() > until) return null; // the next draw writes
      sleep(15);
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch {} }
}

function readCache() {
  try { const c = JSON.parse(fs.readFileSync(CACHE(), 'utf8')); return c && typeof c === 'object' ? c : {}; } catch { return {}; }
}

// ---------------------------------------------------------------- the line

const C = { dim: '\x1b[2m', green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', off: '\x1b[0m' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const two = (n) => String(n).padStart(2, '0');

export function line(input, state, now) {
  const when = (ms) => {
    const d = new Date(ms);
    const hm = `${two(d.getHours())}:${two(d.getMinutes())}`;
    return ms - now < 20 * 3600_000 ? hm : `${DAYS[d.getDay()]} ${hm}`;
  };
  const limit = (label, pct, resets) => {
    if (!Number.isFinite(pct) || !(resets > now)) return null; // a window that has reset says nothing
    const color = pct >= 90 ? C.red : pct >= 70 ? C.yellow : C.green;
    return `${label} ${color}${Math.round(pct)}%${C.off} ${C.dim}↻${when(resets)}${C.off}`;
  };
  const parts = [];
  const model = input.model && (input.model.display_name || input.model.id);
  if (model) parts.push(model);
  const cwd = (input.workspace && input.workspace.current_dir) || input.cwd;
  if (cwd) parts.push(path.basename(cwd));
  if (state) {
    const five = limit('5h', state.fiveHour, state.fiveHourResets);
    const week = limit('7d', state.sevenDay, state.sevenDayResets);
    if (five) parts.push(five);
    if (week) parts.push(week);
  }
  return parts.join(` ${C.dim}·${C.off} `);
}

function main() {
  const now = Date.now();
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch {}
  const rl = input.rate_limits && typeof input.rate_limits === 'object' ? input.rate_limits : {};
  const r7 = reading(rl.seven_day), r5 = reading(rl.five_hour);
  const sid = String(input.session_id || 'unknown');
  let state = null;
  if (r7 || r5) {
    try {
      fs.mkdirSync(DIR(), { recursive: true });
      state = locked(now, () => {
        const out = next(readCache(), r7, r5, sid, now);
        const tmp = `${CACHE()}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(out));
        fs.renameSync(tmp, CACHE());
        return out;
      });
    } catch {}
  }
  // Before this session's first reply, or when the file was busy: what the file believes.
  if (!state) state = readCache();
  process.stdout.write(line(input, state, now));
}

const started = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (started()) { try { main(); } catch {} }
