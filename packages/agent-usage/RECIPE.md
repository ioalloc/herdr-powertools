# Agent Usage

See whether Claude Code, Codex and Antigravity will make it to their next reset. The sidebar shows their limits at a glance. The larger view shows which projects spent the tokens and which are spending them now.

![Weekly limits and the projects using them](preview.png)

## What you see

Put an 80 px widget above Spaces, a row for each agent. In the dialog, lead with a forecast for each weekly limit with a reading. Give each a left border in its risk color. Place the forecasts side by side from 900 px (two), 1150 px (three) or 1500 px (four), and stack them below that width. Give each limit a ruler with colored project segments, a pace marker and a hatched projection. Antigravity has a weekly and a five-hour limit for each group of models, Gemini and Claude/GPT: give each group its own ruler, chart and forecast, named by the group, once its window has started. Place the weekly charts side by side from the same widths and switch between them below them. Follow them with project, session, model and machine breakdowns and a year of daily cells.

## How it behaves

On either weekly chart, add a second dashed line when recent limit readings project that usage will reach 100% within eight hours and before the reset.

Hover either widget row to show its forecast in the shared bottom line. On pointer exit, restore the most urgent forecast or the joint “both will last” (“all will last”) summary. Keep the working-agent count and refresh button at the right end of that line. In the collapsed sidebar, show every agent’s icon and percentage with its forecast on hover. Click the widget's readings or press Cmd+Shift+U to open the dialog. Click the widget's refresh icon to check every agent immediately. Keys 1 through 4 select the last day, week, month or all history. Click a project to filter, press R to refresh and H to disguise names. Escape clears the filter before closing. Refresh the open dialog every five minutes while Herdr is active, or every two minutes while an agent works. Apply each completed collection to the widget immediately.

## Built from

Install `mods/agent-usage/` and merge the package keys. Put `{"mod":"agent-usage","props":{"role":"side"}}` in the sidebar block. The dialog also opens from the palette. Run the Node 18+ collector through Herdr on each machine. Read Claude transcripts and costs, Codex sessions, Antigravity's conversation databases (with node:sqlite, Node 22.13 or later) and the optional Claude and Antigravity statusline usage caches. Count dev containers under their projects via Docker unless shared `agent-usage.collectDevcontainers` is false. When disabled, skip Docker entirely and leave saved container history out of the figures without deleting it. Keep daily totals and weekly readings in `~/.local/state/herdr-usage/` on each machine.

## Watch out

The small widget reads limit figures directly. Keep the full collector out of its refresh loop. Keep readings monotonic within one reset window. Claude's and Antigravity's limits need their statusline caches: `mods/agent-usage/statusline/claude.mjs` and `agy.mjs` are the agents' status line commands that keep them, run by each agent, never by Herdr. Their token history works independently. Antigravity's usage has no dollars: weigh its limits by tokens, each group of models on its own limit. Mark estimated Codex costs with ≈ and leave unknown prices unpriced. Keep the word "pace" for the even line and say the projection as "heading for N%": the projection counts at least one usable day as elapsed, so on a week's first day it can sit far under 100% while usage is past the even line, and the forecast's second line says so.

## Done when

Opening the widget shows the same run-out time as the sidebar. Selecting a project changes the totals and breakdowns. A machine without Node can be unavailable while readings from the other machines stay visible. A Docker failure leaves host stats intact and shows a warning per machine. When Power Tools Settings is installed, one link below the warnings opens its Agent Usage section.
