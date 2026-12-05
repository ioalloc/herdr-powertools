// The agents Usage reads, and their weekly limits, in the order everything draws them: the
// rulers, the charts, the widget's rows, the model groups, Earlier weeks. Every part of the mod
// loops these tables instead of naming an agent. Nothing in it touches the app, so it runs under
// node too.
//
// An agent:
//   id        the collector's name for it: rows' `agent`, `limits.<id>`, a fold's id in Models
//   name      as drawn ("Claude week", "Claude 5 hours", the Models group)
//   icon      its icon, from the app's home, in full color
//   untitled  a session of it without a title, in Biggest sessions
//   cache     its limits come from a file a statusline writes: the reading can grow old, and
//             says how old it is
//   estimate  its dollars are an estimate (marked "≈")
//   dollars   false: its usage has no dollars at all (Antigravity's), so no model says "no price"
//   herdr     whether a Herdr agent is this one (its program's key, or the app it reports); an
//             agent without it takes every Herdr agent no other one claims
//
// A weekly limit: one ruler, one forecast, one chart with its Burning now, one row of Earlier
// weeks. `agent` is whose rows weigh on it; `group`, when its agent's limits are by group of
// models (Antigravity's: `limits.antigravity.groups.<group>`), which group's reading it is. Its
// `name` is said with its agent's icon; a ruler of a group also says the agent's name, where
// Codex's says its plan.

export const AGENTS = [
  { id: "claude", name: "Claude", icon: "icons/claude.svg", untitled: "Untitled session", cache: true, estimate: false, herdr: null },
  {
    id: "codex", name: "Codex", icon: "icons/codex.svg", untitled: "Codex session", cache: false, estimate: true,
    herdr: (a) => a.program?.key === "codex" || /codex/i.test(a.app ?? ""),
  },
  // The icon is this mod's own, no one's mark: Herdr ships none for Antigravity.
  {
    id: "antigravity", name: "Antigravity", icon: "mods/agent-usage/antigravity.svg", untitled: "Antigravity session", cache: true, estimate: false, dollars: false,
    herdr: (a) => a.program?.key === "agy" || a.program?.key === "antigravity" || /antigravity/i.test(a.app ?? ""),
  },
];

export const LIMITS = [
  { id: "claude", agent: "claude", name: "Claude" },
  { id: "codex", agent: "codex", name: "Codex" },
  { id: "agy-gemini", agent: "antigravity", group: "gemini", name: "Gemini" },
  { id: "agy-3p", agent: "antigravity", group: "3p", name: "Claude/GPT" },
];

const byId = new Map(AGENTS.map((a) => [a.id, a]));
const limitById = new Map(LIMITS.map((l) => [l.id, l]));

// The agent of a collector's name; an unknown or missing one is the first agent's, as the
// collector's rows before it named the agent were Claude's.
export function agentOf(id) { return byId.get(id) ?? AGENTS[0]; }
export function agentId(id) { return agentOf(id).id; }
export function limitOf(id) { return limitById.get(id) ?? LIMITS[0]; }

// A weekly limit's readings, of the agent's freshest limits (`limits`: { <agent>: its limits }):
// its agent's, or its group's with the agent's `at`. { at, week, weeks, fiveHour, ... } or null.
export function limitSource(limits, id) {
  const l = limitOf(id);
  const lim = limits?.[l.agent] ?? null;
  if (!lim || !l.group) return lim;
  const g = lim.groups?.[l.group];
  return g ? { at: lim.at ?? null, ...g } : null;
}

// The agent a Herdr agent is: the first whose `herdr` claims it, else the one without a test.
export function herdrAgent(a) {
  for (const x of AGENTS) if (x.herdr && x.herdr(a)) return x.id;
  return (AGENTS.find((x) => !x.herdr) ?? AGENTS[0]).id;
}
