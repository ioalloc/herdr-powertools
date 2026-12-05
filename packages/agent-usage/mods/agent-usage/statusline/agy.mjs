#!/usr/bin/env node
// Antigravity CLI (agy) status line: the model quota, one line under agy's own. In
// ~/.gemini/antigravity-cli/settings.json:
//
//   "statusLine": { "command": "node <this file>", "stack_with_default": true }
//
// It also keeps ~/.gemini/antigravity-cli/statusline/.usage-cache.json, the file Agent Usage reads
// Antigravity's limits from (collect.mjs `agyLimits()`, limits.js `agyFromCache()`): it asks the
// network nothing, and agy has fetched the quota already.
//
// agy passes `quota` on stdin once it has fetched it: { <bucket id>: { remaining_fraction,
// reset_time, reset_in_seconds } }, for the buckets `gemini-weekly`, `gemini-5h`, `3p-weekly` and
// `3p-5h` (3p: the Claude and GPT models). reset_in_seconds is worked out at each draw, so it says
// nothing of when the quota was fetched. A window not started has remaining_fraction 1 and a
// reset time of 1970, or one 5 hours from now that moves at each fetch.
//
// Every agy session runs this with the quota it fetched last, and a session redrawn later (a
// resize) puts an older, lower reading back. So the file keeps each session's last reading
// (`seen`, by the agy process): a reading that didn't move is an idle session's and changes
// nothing; one that moved is fresh, and a fresh one RESET_POINTS or more under the believed
// reading is a reset of the limit.
//
// The file (v 1):
//   at        when it was written (ms)
//   buckets   { <bucket id>: { window: "weekly" | "5h" | null, pct: % used, resets: ms or null
//             (not started), samples: [[ms, %]] of the last 3 hours, seen: { <agy pid>: [%, ms it
//             moved there] } } }
//
// agy turns a custom status line off after a few failures in a row: this never exits with an
// error. Imported, it runs nothing: its rules are exported for statusline.test.mjs.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = () => path.join(os.homedir(), '.gemini', 'antigravity-cli', 'statusline');
const CACHE = () => path.join(DIR(), '.usage-cache.json');
export const V = 1;
export const RESET_POINTS = 5; // a fresh reading this far under the believed one is a reset
const SAME_WINDOW_MS = 3600_000; // resets this close are one window
const SAMPLE_KEEP_MS = 3 * 3600_000;
const SEEN_MOST = 200;
const SHELLS = /^-?(sh|bash|zsh|dash|ksh|fish)$/;

// ---------------------------------------------------------------- the readings

// agy's `quota` → [{ id, pct, resets }].
export function quota(q) {
  if (!q || typeof q !== 'object') return [];
  const out = [];
  for (const [id, b] of Object.entries(q)) {
    if (!b || typeof b !== 'object' || !Number.isFinite(b.remaining_fraction)) continue;
    const pct = Math.round(Math.min(Math.max(1 - b.remaining_fraction, 0), 1) * 10000) / 100;
    const t = Date.parse(b.reset_time);
    // Nothing used: the window has not started, whatever reset time it says.
    const resets = pct > 0 && Number.isFinite(t) && t > 86400_000 ? t : null;
    out.push({ id, pct, resets });
  }
  return out;
}

const windowOf = (id) => (/-weekly$/.test(id) ? 'weekly' : /-5h$/.test(id) ? '5h' : null);

// The agy process this runs for: agy starts it through `sh -c`.
function session(input) {
  let pid = process.ppid;
  for (let i = 0; i < 3 && pid > 1; i++) {
    const p = proc(pid);
    if (!p) break;
    if (!SHELLS.test(p.comm)) return String(pid);
    pid = p.ppid;
  }
  return String(input.session_id || pid || 'unknown');
}

function proc(pid) {
  try {
    const m = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').match(/^\d+ \((.*)\) \S+ (\d+)/);
    if (m) return { comm: m[1], ppid: Number(m[2]) };
  } catch {}
  try {
    const r = spawnSync('ps', ['-o', 'ppid=,comm=', '-p', String(pid)], { encoding: 'utf8', timeout: 500 });
    const m = (r.stdout || '').trim().match(/^(\d+)\s+(.+)$/);
    if (m) return { comm: path.basename(m[2]), ppid: Number(m[1]) };
  } catch {}
  return null;
}

// One bucket's believed reading, from session `sid`'s reading `r` at `now`.
export function step(win, r, sid, now) {
  const fresh = () => ({ window: windowOf(r.id), pct: r.pct, resets: r.resets, samples: [[now, r.pct]], seen: { [sid]: [r.pct, now] } });
  if (!win || !win.seen || typeof win.pct !== 'number') return fresh();
  if (win.resets !== null && win.resets <= now) return fresh(); // the window ended
  if (r.resets !== null && win.resets !== null) {
    if (r.resets > win.resets + SAME_WINDOW_MS) return fresh();
    if (r.resets < win.resets - SAME_WINDOW_MS) return win; // an older window's reading
  }
  const prev = win.seen[sid];
  const moved = !prev || prev[0] !== r.pct;
  win.seen[sid] = [r.pct, moved ? now : prev[1]];
  if (!moved) return win;
  if (prev && r.pct <= win.pct - RESET_POINTS) {
    win.pct = r.pct;
    win.resets = r.resets;
    win.samples = [];
  } else if (r.pct > win.pct) {
    win.pct = r.pct;
  }
  if (win.resets === null && r.resets !== null) win.resets = r.resets; // the window started
  const s = (win.samples || []).filter((x) => now - x[0] <= SAMPLE_KEEP_MS);
  const last = s[s.length - 1];
  if (last && Math.floor(last[0] / 60000) === Math.floor(now / 60000)) s.pop();
  s.push([now, win.pct]);
  win.samples = s;
  const ids = Object.keys(win.seen);
  if (ids.length > SEEN_MOST) {
    ids.sort((a, b) => win.seen[a][1] - win.seen[b][1]);
    for (const id of ids.slice(0, ids.length - SEEN_MOST)) delete win.seen[id];
  }
  return win;
}

// The file as written after session `sid`'s readings at `now`, from the file `c`.
export function next(c, readings, sid, now) {
  const buckets = c.v === V && c.buckets && typeof c.buckets === 'object' ? c.buckets : {};
  for (const r of readings) buckets[r.id] = step(buckets[r.id], r, sid, now);
  return { v: V, at: now, buckets };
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
const GROUPS = { gemini: 'Gemini', '3p': 'Claude/GPT' };
const two = (n) => String(n).padStart(2, '0');

export function line(state, now) {
  const when = (ms) => {
    const d = new Date(ms);
    const hm = `${two(d.getHours())}:${two(d.getMinutes())}`;
    return ms - now < 20 * 3600_000 ? hm : `${DAYS[d.getDay()]} ${hm}`;
  };
  const limit = (label, b) => {
    // A window that has reset since says nothing: 0% until a session reads it again.
    const pct = b.resets !== null && b.resets <= now ? 0 : b.pct;
    const color = pct >= 90 ? C.red : pct >= 70 ? C.yellow : C.green;
    const at = pct > 0 && b.resets !== null ? ` ${C.dim}↻${when(b.resets)}${C.off}` : '';
    return `${label} ${color}${Math.round(pct)}%${C.off}${at}`;
  };
  const buckets = state && state.v === V && state.buckets && typeof state.buckets === 'object' ? state.buckets : {};
  const groups = new Map();
  for (const [id, b] of Object.entries(buckets)) {
    if (!b || typeof b.pct !== 'number') continue;
    const g = id.replace(/-(weekly|5h)$/, '');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([b.window === '5h' ? 0 : b.window === 'weekly' ? 1 : 2, b.window === '5h' ? '5h' : b.window === 'weekly' ? '7d' : id, b]);
  }
  const parts = [];
  const order = Object.keys(GROUPS);
  const rank = (g) => (order.includes(g) ? order.indexOf(g) : order.length);
  for (const [g, list] of [...groups].sort((a, b) => rank(a[0]) - rank(b[0]))) {
    list.sort((a, b) => a[0] - b[0]);
    parts.push(`${GROUPS[g] || g} ${list.map(([, label, b]) => limit(label, b)).join(` ${C.dim}·${C.off} `)}`);
  }
  return parts.join(`  ${C.dim}│${C.off}  `);
}

function main() {
  const now = Date.now();
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch {}
  const readings = quota(input.quota);
  let state = null;
  if (readings.length) {
    try {
      fs.mkdirSync(DIR(), { recursive: true });
      state = locked(now, () => {
        const out = next(readCache(), readings, session(input), now);
        const tmp = `${CACHE()}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(out));
        fs.renameSync(tmp, CACHE());
        return out;
      });
    } catch {}
  }
  if (!state) state = readCache(); // before agy has the quota, or while the file is busy
  process.stdout.write(line(state, now));
}

const started = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (started()) {
  try { main(); } catch {}
  process.exitCode = 0;
}
