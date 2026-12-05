# Agent Usage

How much of the AI agents' limits is used, whether each will last the week, and where the usage went: for Claude Code, Codex and Antigravity (`agy`), on this Mac and every connected machine. Cmd+Shift+U opens it (or "Usage" in the command palette), and a widget above Spaces shows the same readings at a glance.

![The Usage dialog: a forecast and ruler for each agent, two weekly charts, then projects, models, sessions and a year calendar](images/usage-whole.webp)

*The Usage dialog. Every project, session and figure in the picture is made up.*

Tokens are the unit everywhere: input, output, cache write and cache read together. Dollars are a side figure: Claude Code's own cost for Claude, and an estimate from OpenAI's API prices for Codex, marked with "≈". Antigravity's usage has no dollars.

## Will it last

- **Weekly forecasts.** Each weekly limit with a reading gets a note with a colored left border showing how close the limit is to running out. It gives the expected usage at reset, when the limit will run dry, or when a dry limit resets. The second line gives the daily budget or a recent surge in usage. In the week's first usable day, what was used so far counts as a whole day's use, and the second line says so: early in the week the forecast can be far from 100% while the ruler is already past its even-pace line. Two forecasts sit side by side from 900 px, three from 1150 px and four from 1500 px, and stack on narrower panels. Each weekly run-out time is rounded to the same half hour on the ruler, chart and sidebar.
- **A ruler for each limit:** the weekly limits (Claude, Codex, then Antigravity's), then shorter windows such as five hours when there is a reading. Antigravity has a weekly and a five-hour limit for each group of models: **Gemini**, and **Claude/GPT** (the Claude and GPT models in Antigravity), each with Antigravity's icon and its name beside the limit's. A group shows once its window has started. Its length is the limit: the colored segments are what each project used, the hatch is what this pace will still burn, the line is where an even pace would be now, and the ticks are the midnights (the hours, in a short window).
- **The weekly charts:** one for each weekly limit with a reading, side by side from the same widths as the forecasts and taking turns below them. Each chart shows the recorded usage, an even pace and the projection at the week's average pace. When recent readings show a rise of at least two percentage points over at least 20 minutes, a second dashed line shows when that pace would hit 100%. It appears when the limit would run out within eight hours of the latest reading and before the weekly reset. The weekly average counts usable time from 08:00 to midnight. Nights are shaded.
- **Burning now:** under each chart, the projects that used that agent in the last hour, with their tokens and their share of the limit an hour, sessions outside Herdr included. Its heading says what 1% of that week costs. Each of Antigravity's groups counts only its own models: Gemini's the Gemini models, Claude/GPT's the others. Without dollars, Antigravity's shares are by tokens, and its heading has no "1% ≈".

## Where it went

- **Range:** 24 hours, 7 days, 30 days or everything on record (`1` to `4`), with the range's tokens, their split, the dollars, and the change against the period before.
- **Projects:** tokens, cost and share, with a sparkline. Click a row to filter the page to that project; click the name of a project that is open to go to its space. A project keeps one color on the whole page.
- **Bars and biggest sessions:** the range by day (or hour, or week), stacked by project, and the sessions at or over the range's average.
- **Models and machines:** tokens and cost by model, in a group for each agent that folds, and by machine. A machine's dev containers are listed under it.

## The year

A calendar of the last twelve months, the busiest day, the active days and the longest streak, and the highest recorded usage in each earlier week of each weekly limit. The bars are green, amber from 85%, and red at 100%. If Codex briefly reports a later reset date and then returns to the original window, that temporary window is left out.

## The sidebar widget

Above Spaces, each agent gets a row for its most urgent limit (Antigravity's is named by its group, such as "Gemini 5h"). The shared note below the bars shows the most urgent forecast, or “both will last” (“all will last”, with three) when every one has room and none shows a recent surge. Hover a row to preview that agent’s note. Moving the pointer away restores the summary. In the collapsed sidebar, hover either logo and percentage for its reading. Click the readings to open the dialog. The widget updates whenever the dialog finishes collecting. It also checks Claude's and Antigravity's limits every minute and Codex's every five while Herdr is active. Click the refresh icon next to the working-agent count at the right end of the bottom row to check them all immediately. Antigravity's statusline may run on another machine: its readings then reach the widget when the dialog collects.

## Keys

`1` to `4` choose the range, `r` reads again, `h` [hides names](hide-names.md), and Escape clears the project filter, then closes. `cmd-shift-u` is in `keys.json` under `global` (`mod.open:agent-usage`). More commands can be bound: `agent-usage.refresh`, `agent-usage.day`, `agent-usage.week`, `agent-usage.month`, `agent-usage.all`, `agent-usage.names`, and `agent-usage.claude`, `agent-usage.codex`, `agent-usage.agy-gemini` and `agent-usage.agy-3p` to show that weekly limit when the charts take turns.

## Claude's and Antigravity's limits

Claude Code and `agy` hand their limits only to a status line command, so Agent Usage brings one for each, in its own folder: once it is installed, `~/.config/herdr-app/mods/agent-usage/statusline/` (in the Herdr home). Each keeps the file Agent Usage reads, and shows the limits under the agent's prompt. Codex needs none: its limits are in its own session files.

- **Claude Code**, in `~/.claude/settings.json`:

  ```json
  "statusLine": { "type": "command", "command": "node ~/.config/herdr-app/mods/agent-usage/statusline/claude.mjs" }
  ```

  It shows the model, the folder, and the five-hour and weekly limits with when they reset, and replaces a status line you already have. Claude Code gives the limits only to claude.ai subscribers, after a session's first reply.
- **Antigravity**, in `~/.gemini/antigravity-cli/settings.json`:

  ```json
  "statusLine": { "command": "node ~/.config/herdr-app/mods/agent-usage/statusline/agy.mjs", "stack_with_default": true }
  ```

  It adds one line under `agy`'s own: each group of models (Gemini, and Claude/GPT) with its five-hour and weekly quota. A window that hasn't started shows 0% with no reset.

On a connected machine, copy the script there and point that machine's agent at it: Herdr runs the collector there, but the agent runs its own status line. Both ask the network nothing, write only their file, and never exit with an error (`agy` turns off a status line that fails a few times): without a reading, they show what the file last said.

## Where the figures come from

It only reads, and it asks the network nothing.

- **Usage:** Claude Code's transcripts and cost records (`~/.claude/projects`), Codex's sessions (`~/.codex/sessions`) and Antigravity's conversations (`~/.gemini/antigravity-cli/conversations`), read by one Node script, `packages/agent-usage/mods/agent-usage/collect.mjs`. It needs `node` 18 or later, and uses ripgrep when there is one. Antigravity keeps each conversation in a SQLite file: reading it needs `node` 22.13 or later, and only its token counts, models, folder and title are taken from it.
- **Limits:** Codex's come from its own session files, leaving out a sub-agent's copy of its parent's history (old readings, stamped anew) and a model's own limit such as Spark's; a reading 3 points or more lower is believed, as a reset, once another 10 minutes later is as low. Claude's come from the file its status line writes (above), `~/.claude/statusline/.usage-cache.json`: without one there is no Claude limit, and the usage still shows. Every Claude Code session writes that file with the reading of its own last reply, so a session left idle puts an older, lower one back. A reset of the limit inside the week shows as soon as the statusline sees it, when the file keeps each session's last reading (`week.seen`); without that, a lower reading is believed once the file has said it twice, at least ten minutes apart, with nothing higher in between. Antigravity's come from `~/.gemini/antigravity-cli/statusline/.usage-cache.json`, which its status line (above) writes from the quota `agy` hands it: without that file there is no Antigravity limit. That statusline keeps each `agy` session's last reading and believes only one that moved, so a reset of the limit shows at once. No dollars are shown for Antigravity.
- **Other machines:** the same script runs there through Herdr, with nothing installed. A machine that fails, or has no `node`, is shown as unreachable.
- **Dev containers:** collected by default through Docker and counted under their projects. If Docker cannot answer, **Machines** shows the error for that machine. If you only run agents on the host, turn off **Collect devcontainer usage** in [Power Tools Settings](powertools-settings.md) → **Agent Usage**. The warning’s **Open settings** link jumps there when the settings mod is installed. On the next refresh, Docker is skipped on this computer and connected machines, and only host usage is shown. Previously collected container history is kept for when you turn collection back on.
- **History:** Claude Code keeps its transcripts for 30 days, so the day totals are kept in `~/.local/state/herdr-usage/` on each machine, with each weekly window's readings.
- **Codex prices:** the table `CODEX_PRICES` in `collect.mjs`, with the day it was fetched. A model not in it shows "no price".

The dialog reads again every 5 minutes while it is open and Herdr is the active app, every 2 while an agent works.

---

[Back to the README](../README.md)
