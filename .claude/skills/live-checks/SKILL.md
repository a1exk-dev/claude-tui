---
name: live-checks
description: "Run ctui's live checks against the pinned Claude Code and write the report a release pull request attaches."
disable-model-invocation: true
---

# Live checks

49 **checks** over 8 **scenarios**. A scenario is one seeded config dir and one engine boot — the unit that
costs — so every resize, `/theme`, `setopt` and fold happens inside its session. You are the **lead**: run the
gate, spawn one subagent per scenario, merge the rows they return into one report, print its path.

One run spends 8 boots, 15 model turns (a floor, not an estimate) and about 550 MB of
temp churn. The model and effort it runs on, and which pull request runs it, are the operator's call:
`CONTRIBUTING.md` holds both, and the report's version block records what this run used.

[`harness/HARNESS.md`](harness/HARNESS.md) holds the step vocabulary, the geometry at each dock width, and the
theme facts the checks compare against. Every scenario drives the harness through it, and no check restates it.

## 1. The gate

```bash
node scripts/check.ts
```

The gate prints one summary line. Copy that line's verdict, test count and duration into the version block, not a
figure from the output above it: the suite runs several hundred tests, so a count in the tens means you copied
a tail. Run it every time, including when the session that launched you just did, so the block records a result
measured at the commit about to be checked. On a non-zero exit, stop and name what failed: the boots are too
expensive to spend on a checkout that does not pass.

Then collect the version block's facts:

```bash
git describe --tags --match 'v*'
node -p "require('./package.json').devDependencies['@anthropic-ai/claude-code']"
```

`$RUN` is the run dir. Use the one your invocation named (`RUN=<path>`); only when it named none, mint one:

```bash
RUN=$(mktemp -d -t ctui-live-checks-XXXXXX)
```

Each scenario gets `$RUN/<scenario>/` for its fifo, its output file and its scratch repo; the report lands at
`$RUN/report.md`.

## 2. Spawn the eight

Eight subagents in **one message**, so the boots run concurrently. Give each one:

- its scenario number and name, and `$RUN`,
- `read .claude/skills/live-checks/SKILL.md § "Driving a scenario" and § "Scenario <n>", and harness/HARNESS.md`,
- the row contract below, quoted in full.

### The row contract

A subagent returns **only finished rows**, one per check id, and nothing else:

```
| docking/width-42-at-150 | body 42 columns wide at 150 | #262626:108-149, 42 columns | PASS |
```

- The `measured` cell carries the evidence — the cell color, the column range, the glyph, the ms — so a reviewer
  audits a PASS instead of trusting it. A row with no evidence in that cell is not finished.
- A check the session could not reach is a `FAIL` row whose `measured` cell says what the screen showed instead.
- Every check id of the scenario comes back, in the order this file lists them.
- When any row failed, add one last line `kept: <config dir path>` and leave that dir on disk.
- **No row asserts a frame rate.** A moving glyph is sampled for change and a still one for sameness; the
  interval between two samples is the step's, never an expectation the screen has to meet.
- Screen dumps stay with the subagent. One scenario's dumps run 60–120 KB and the lead never needs them: the
  evidence a reader wants is already in the `measured` cell.

## 3. Merge and write the report

Group the rows by the prefix of their check ids — the prefix *is* the report section:

| Prefix | Section | Checks |
|---|---|---|
| `docking/` | Sidebar docking | 6 |
| `layout/` | Sidebar layout and scroll | 5 |
| `mcp/` | MCP | 3 |
| `rewrites/` | Render-site rewrites | 2 |
| `toasts/` | Toasts | 1 |
| `themes/` | Themes | 9 |
| `menu/` | The `/ctui` menu | 5 |
| `skills/` | Skills | 1 |
| `todo/` | Todo | 6 |
| `agents/` | Agents & shells | 4 |
| `cost/` | Cost | 2 |
| `views/` | Views of shells and subagents | 4 |
| `external/` | External Sidebar plugins | 1 |

Write `$RUN/report.md` in this shape and print its path as the last thing you say:

```markdown
## ctui live checks — PASS (49/49)

plugin ctui v0.6.0-12-gda270ab
engine @anthropic-ai/claude-code 2.1.300
node scripts/check.ts  PASS  360 tests, 9 s
run 2026-10-15T09:14Z  Sonnet, medium effort
cost —  wall —
run dir /tmp/ctui-live-checks-7Qa1Zx

### Sidebar docking
| check | expected | measured | |
|---|---|---|---|
| docking/width-42-at-150 | body 42 columns wide at 150 | #262626:108-149, 42 columns | PASS |

### Themes
| check | expected | measured | |
|---|---|---|---|
| themes/hover-colors | the title row's background and a main arrow on hover | #d6d3ca on cols 110-147, arrow #100f0f | PASS |
```

Write `cost` and `wall` as `—`: you can measure neither, since the cost lives in the result your caller reads and
the wall clock is the caller's timing. The caller fills them; in an operator's own run the dashes stay and say
nobody measured them. The `run` line's model and effort are the ones your invocation named, else your own
session's. The block carries no turn count: `num_turns` counts only your own turns and no result field carries
the pass's, so write none.

The heading counts the passes. Under the sections, list each kept config dir as `scenario <name>: <path>` so a
FAIL's config, transcript and settings are still readable at a named path. All 49 rows appear in every report,
whatever the run found: one shape, always complete, is what makes it attachable.

## Driving a scenario

Each subagent owns one scenario end to end:

```bash
CFG=$(node .claude/skills/live-checks/harness/harness.ts seed <scenario> [--settings '<json>'])
S=$RUN/<scenario>; mkdir -p $S; rm -f $S/fifo $S/out
echo $CFG > $S/cfg
node .claude/skills/live-checks/harness/harness.ts serve $CFG 150 45 $S/fifo $S/out [options] &
echo $! > $S/pid
printf 'wait 20\ngrep claude cli:\n' | node .claude/skills/live-checks/harness/harness.ts send $S/fifo $S/out 4
```

The `grep` confirms the Sidebar is up before the first check reads it. Then drive the checks in the order below,
a few steps per `send`, reading each batch's output before choosing the next: one boot carries every check of the
scenario. Finish with `printf 'quit\n' | … send $S/fifo $S/out 2`, then tear the scenario down:

```bash
node .claude/skills/live-checks/harness/harness.ts teardown $RUN/<scenario>          # every row passed
node .claude/skills/live-checks/harness/harness.ts teardown $RUN/<scenario> --keep   # a row failed: keeps the config dir
```

A step that throws prints `!! …` and leaves the session up, so a mistyped step costs no boot. `teardown` also
stops a session that will not quit, and only this scenario's: it reads the `cfg` and `pid` files written above,
since a shell variable does not survive from one Bash call to the next.

**The menu key** of a check is these 3 steps, in one `send`: `key \x18`, `wait 0.3`, `key k`. One `key` step with the
two keys never opens or closes the menu.

**Rows below the window.** At 45 rows the sections window has about 26 rows. It ends at Skills in a new session, and
at Todo after 2 replies, when Context and Speed have all their rows. Before a check that reads Skills, MCP or
Agents & shells, fold Context, Speed and Limits: `grep` each title, then `click 113 <that row>`. When the row is still
below the window, send `wheel 120 20 down` until `grep` finds the row. One notch moves the window by one row. `grep`
the title row again after any fold: a fold lifts the rows below it, so the cell that folded a section is not the cell
that unfolds it.

## Scenario 1: `default-150` — 21 checks, 6 model turns

Seed a scratch repo in `$S/repo` first — `git init`, a bare repo as `origin` with an upstream branch, one staged,
one modified and one untracked file, one stash, and a project skill at `$S/repo/.claude/skills/ctuicheck/SKILL.md`
whose body is `Reply with ok and nothing else.` — then seed with `--trust $S/repo --mcp` and boot with
`--cwd $S/repo` at 150×45. That skill is the one the Skills section draws a row for, and its turn is the
cheapest in the run. `--mcp` gives the session the stub server, so the process-tree check reads what the
session does start as well as what it does not. Seed `--settings
'{"permissions":{"allow":["mcp__ctuistub"]},"env":{"CLAUDE_CODE_FORK_SUBAGENT":"false"}}'` too: without the
`allow` the stub's tool waits on a permission prompt and no call ever crosses the wire for `mcp/busy-animates`
to read, and without the `env` every Agent call runs in the background, because the seeded session has no
`web-fetch` agent, and `agents/foreground-end` has no foreground agent to read.

**MCP and Agents start below the window**: fold and scroll as "Rows below the window" tells, before the first check that
reads either section. Unfold Context, Speed and Limits again for `layout/scroll-bar`.

| Check | Drive | `measured` carries |
|---|---|---|
| `docking/width-42-at-150` | `dumpbg` on a body row | the dock's bg run and its column count (42 at cols 108–149) |
| `docking/width-53-at-170` | `resize 170 45`, `dumpbg` | the run at cols 117–169, 53 columns |
| `docking/close-attempts-ignored` | `resize 150 45`; `grep ✕` for the glyph's cell, `click` it; `key \x18x`; `key \x18\t` then `key \e`; `grep claude cli:` after each | the footer row still present after all three presses |
| `layout/git-glyph-columns` | `grep` the branch row, then `cells <row> 110 114` on the three git rows | each glyph's codepoint at content column 0, its text at column 2, and the `fg` of each |
| `mcp/busy-animates` | one prompt asking Claude to call the `ctuistub_tool_1` tool; `watch 30 ctuistub_tool_1`, then `anim 2 0.3 ctuistub` while the stub holds the call | the row that the call gives the `ctuistub` server, and its glyph in each of the two samples, ~300 ms apart. The stub answers a call after 10 s (HARNESS.md), so the row is busy for both; the check asserts the glyph differs, never which frame |
| `mcp/fold-line-animates` | `grep MCP:` for the title row in an earlier send; then, in the same send as `mcp/busy-animates` and while the stub still holds the call, `click 113 <that row>` to fold, `anim 2 0.3 MCP:`, then `grep MCP:` again and click that row to unfold | the folded `MCP:` row's busy term, the first of the tally, in each of its two samples, which **differ**, with its `fg` in `warning`. A call that ended before the second folded sample is a FAIL naming what the row showed |
| `mcp/glyph-columns` | after the call of `mcp/busy-animates` has ended, because a connected server has a row only once a call ran: `grep ctuistub` for its row, then `cells <row> 112 118` over that row | the `check_circle_outline` codepoint at content column 0, its `fg`, the two gap cells, and the label's first text cell at content column 3, with `×1` and `+` at the row's right |
| `agents/glyph-columns` | one prompt asking Claude to start a background Explore agent that lists the folder; `watch 30 Agents`, `grep subagents` for the group's row and `grep` the agent's own row in the same send, then `cells <row> 112 118` over each | on the group's row the icon U+F06A9 at content column 0, its `fg` in `inactive`, and `subagents` at content column 3; on the agent's row the `circle_slice` codepoint at content column 0, its `fg` in `warning`, the two gap cells, and the agent's name at content column 3. If the agent ended first, click the `1 ended` row and read its row there, with `checkbox_marked_circle` in `success` |
| `agents/foreground-end` | one prompt asking Claude to start one `general-purpose` agent in the foreground, described as `foreground probe`, that runs `timeout 10 tail -f /dev/null` with Bash and then replies ok; `watch 30 general-p…` for its row, `grep general-p…` and `cells <row> 112 118` over it; then `watch 60 General-purpose done` for the toast, `grep ended`, `click 113 <that row>` when the row ends with `+`, and `grep general-p…` | the row's glyph while the agent runs, one of `circle_slice_1..8`; then the count of the `ended` row one higher than before, and `checkbox_marked_circle` on the agent's row below it, with `general-p… · <time>` at the right. Why the row ends: MEMORY.md, "Task ends come from notifications and the agent list; running tasks carry across `/clear` and `/resume`". The ended row stays. A row still running once the Agent call has returned is a FAIL |
| `agents/fold-line-animates` | one prompt asking Claude to run `sleep 600` with Bash in the background and not wait; `watch 60 1 running`, `grep shells:` for the title row and `grep sleep 600` for the row itself, then `anim 2 0.3 sleep 600`, `click 113 <the title row>` to fold, `anim 2 0.3 shells:`, then `grep shells:` again and click that row to unfold | the folded `Agents & shells:` row's in-progress term in each of its two samples, which **differ**, as the shell row's own glyph does in its two. A background shell, not the Explore agent above: that agent ends in about 3 s and moves to the ended list, with a still mark, while a shell holds the section in progress for as long as its command runs. The shell is the same state, not a stand-in for one: a running row moves whatever its kind (MEMORY.md, "Agent and shell events go to toasts, the live list goes to the sidebar"). A row that ended before the second folded sample is a FAIL naming what the row showed |
| `agents/row-hover` | after the check above, with `sleep 600` still running: `grep ended` and `click 113 <that row>`, because the fold closed that list; then `move` onto the middle of the `sleep 600` row, `wait 0.6`, `cells <row> 112 147`; the same on the `foreground probe` row; `move 20 20` | one background, `#3d3d3d`, and `i=0` on each cell of cols 112–147 of the two rows, with the mark in `warning` on the first and in `success` on the second, and the time in `inactive` |
| `layout/frame-and-footer` | `grep claude cli:`, `runs` the footer rows and the `│` column, at 53 and again at 42 | one footer row at 53 and two at 42, the gear U+F013 at the right edge of the last one (col 167 at 53, col 147 at 42) in `inactive`, the `│` on every body row at the dock's left edge with the colours its cells carry, no update icon |
| `layout/gear-hover` | at 150×45, `grep ctui: ` for the footer's last row; `move 147 <that row>`, `wait 0.6`, `cells <row> 145 149`; `move 20 20`, `wait 0.6`, the same cells; then `click 148 <that row>`, `wait 2`, `grep Settings`, `key \e` | the background `#3d3d3d` on cols 146–148 alone, with the gear at col 147 in `text` and `i=0` on each cell; then the dock color, with the gear in `inactive`; then the menu after a click beside the icon |
| `layout/scroll-bar` | at 150×45 with each section unfolded, `wheel 120 20 up` until the window is at the top; `cells <row> 147 149` on the window's first and last rows; three `wheel 120 20 down`, the same cells again; `wheel` to the end; then fold every section, `dump` | the bar at col 149 only, `┃` in `inactive` and `│` in `subtle`, its thumb at the top, then lower, then at the last row; the path on its own row at each step; no `↑ more` or `↓ more`; no bar once the rows fit |
| `menu/gear-opens-at-120` | `resize 120 45`, `grep claude cli:`; `click` the gear at col 117 on the footer's last row, `wait 2`, `dump`, `key \e`; then `key \x18\t`, `key \t` until `runs` shows the gear with `i=1`, `key \r`, `wait 2`, `dump`, `key \e`; `resize 150 45` | the tabs `Settings` and `Main session` with the first row of the menu after the click and after Enter, each time without a prompt first |
| `menu/key-opens-at-120` | `resize 120 45`, `grep claude cli:`; the menu key, `wait 2`, `dump`; `key \x1b[B`, `runs` the `Sequence` row; `move` onto the `Themes` row, `runs` it; the menu key, `wait 2`, `dump`; then `key \x18\t` to give the Sidebar the keyboard, the menu key, `wait 2`, `dump`, the menu key; `resize 150 45` | the menu with `Sidebar plugins` as its first row after the key; the row background on `Sequence` after the arrow, then on `Themes` after the move; the Sidebar's footer after the second key; the menu, not the Sidebar, in front after the key with the Sidebar in focus |
| `menu/follows-width` | `resize 170 45`; the menu key, `key \x1b[B` two times, `enter`, `type tok`, `dump`; `resize 150 45`, `dump`, `type yo`, `dump`; `resize 170 45`, `dump`; `key \e`, `wait 1`, `runs` the `Themes` row, the menu key; `resize 150 45` | the frame rule at col 116, then 107, then 116, so a body of 53, 42 and 53 columns; `Settings › Themes` at each step, with `tok` and then `tokyo` in the filter; after `esc`, the top level with the row background on `Themes` |
| `layout/no-child-processes` | `sh for i in $(seq 10); do pstree -a -p $(pgrep -n -f 'claude --plugin-dir'); sleep 1; done \| sort -u` | the distinct child commands seen over the 10 s: the seeded `ctuistub` server and short `git` runs, and no `claude -p` or `claude mcp list` |
| `rewrites/rule-gutter` | one prompt: a wrapped several-line ask for a reply that ends with a 200-character unbroken token, plus a long `Bash` run; then `dump` | the rightmost text column the prompt panel, the reply and the `$ Bash` row each reach, none of them at 105 or right of it, with the reply's forced token wrapping at 104 and cols 105–106 blank; and, as the control, the rightmost column the prompt box's own border rule reaches, which ctui does not pad |
| `skills/glyph-columns` | `type /ctuicheck`, `enter`, `wait 10`; `grep ctuicheck` for its Skills row, then `cells <row> 112 118` over that row | the project icon U+F0256 at content column 0, with `project` at the row's right, its `fg` in `inactive`, the two gap cells, and the skill name's first text cell at content column 3 |
| `rewrites/ctrl-o-transcript` | `key \x0f`, `dump`, `key \x0f`, `dump` | the rows both views show, and each call carrying its full result under it |

## Scenario 2: `fresh-110` — 3 checks, 1 model turn, two launches

Seed fresh (no `pluginPanes` entry) and boot at 110×45.

| Check | Drive | `measured` carries |
|---|---|---|
| `docking/fresh-110-prompt-docks` | `dump` at rest, then `type hi`, `enter`, `wait 8`, `grep claude cli:` | no Sidebar row before the prompt, the footer row after it |
| `docking/fresh-110-next-session-docks` | `quit`; `sh jq .pluginPanes "$CFG/.claude.json"`; boot the **same** `CFG` again at 110×45 and `grep claude cli:` before any prompt | the persisted `asked` entry, and the footer row at start of the second launch |
| `menu/reset-after-restart` | before the `quit` above: the menu key, `wait 2`, `enter`, open `MCP` with `key \x1b[B` and `enter`, select `Row limit`, `key \x1b[C` two times, `dump`, the menu key. In the second launch, go to the same row, `dump`, `key r`, `wait 1`, `dump` | `• ‹ 6 ›` in the first launch, and again in the second launch with `• changed, reset: 4 (default)`; after `r`, `‹ 4 ›` with no `•` and no text in the second help row |

## Scenario 3: `dock-columns` — 2 checks

The engine writes a dragged or keyed dock width into `.claude.json`. Read the key's exact path from the
operator's own file (`jq '.pluginPanes' ~/.claude.json`) and seed it with `--claude-json` at a width that is
neither 42 nor 53 (70). When that file has no such key, boot without it, key the dock wider inside the session,
and read back what the engine wrote into `$CFG/.claude.json`.

Boot this scenario with the sample plugin of the author guide as a second plugin: put `-- --plugin-dir <checkout>/examples/acme-weather` at the end of the `serve` command, with the absolute path of the checkout. It gives ctui the section `acme.weather`, titled `Weather`, below Agents & shells.

| Check | Drive | `measured` carries |
|---|---|---|
| `docking/dock-columns-override` | boot at 150×45, `dumpbg` a body row | the dock's column range under the override, against the 42 the Sidebar asks for at that width |
| `external/section-docks` | send `wheel 120 20 down` until `grep Open the map` finds its row, `dump`; click `↓ more` of Weather, `dump`; click the `Open the map` row, `watch 5 Clicked open-map`; `grep Weather:` and click that title row, `dump`. A click column lies inside the dock's range of the check above | `Weather:` with `5` at the right, below Agents & shells, its rows `Oslo` to `Bonn` with a temperature at the right (`3°C` for Oslo), and `↓ more`; then `Kyiv` and `↑ less`; the ms of the toast `Clicked open-map`, which the sample plugin shows; then the folded title with the `checkbox_marked_circle` and `5` |

## Scenario 4: `themes` — 10 checks

Seed default (`theme: dark`) and boot at 150×45. `setopt theme=<slug>` picks a ctui Theme, `/theme` picks the
engine's. The seed writes `$CFG/themes/fixture.json` from `harness/fixtures/theme.json`, which `/theme` lists as
`Live Check Fixture` and ctui reads as `custom:fixture`. **Never read a theme out of the operator's home and
never run `omarchy theme set`** — nothing here assumes the operator's desktop, and the harness leaves it alone.

| Check | Drive | `measured` carries |
|---|---|---|
| `themes/glass-flat` | `setopt theme="everforest"`; `dumpbg`; `wheel` a body row, fold a section, `resize 170 45`, `resize 150 45`, rewrite `$CFG/themes/fixture.json` with `sh`; `dumpbg` after each | one flat `#363d41` over every body cell of rows 1–39, including the padding, at each step, with no second run in the body columns. Rows 0 and 40, the `✕` row and the row below the body, are Claude Code's frame: on `dark` they stay `#262626`, which is a PASS |
| `themes/glass-frame` | the same session on `dark`: `cells` the rule column, the `✕` row and the row below; then pick `Everforest` in `/theme` and read them again | the dock color on all three while a frame shows, then `#363d41` on all three |
| `themes/latte-body` | `setopt theme="catppuccin-latte"` on `dark`, then `/theme` → `Catppuccin Latte`; `dumpbg` and the frame cells each time | `#e5e7ed` on the body both times, the frame differing then matching |
| `themes/inherit-no-paint` | `setopt theme="inherit"` with `/theme` on `dark`; `dumpbg` the body and the frame | the same color on body and frame |
| `themes/omarchy-mix` | `/theme` → `Live Check Fixture` under `inherit`; `dumpbg` | the body's flat color against the fixture's `inverseText` `#2d353b` mixed 6% toward its `text` `#d3c6aa`, which is `#373e42`. The id keeps its name because the rule exists for Omarchy's template, which writes a theme's background to `inverseText` |
| `themes/hover-colors` | `setopt theme="flexoki-light"`; `move` onto a title row's blank middle, `runs` that row; `move` off the Sidebar, `runs` again | one background run from the arrow to the count (cols 110–147), 12% of `text` in the glass, with the arrow in `text` on the row; the glass alone, with the arrow in `inactive`, off it. The title stays bold `text`. HARNESS.md holds the hexes |
| `themes/focus-arrows` | `key \x18\t`, `runs` an arrow row; `key \t`; `key \r`; `key \e`, `runs` again | the arrows in the `/theme`'s grey while focused, the first with `i=1` after Tab, its section folded after Enter, `#706e69` after Esc |
| `themes/theme-list-from-ctui` | `type /theme`, `wait 2`, `dump` (scroll the list) | the 22 ctui Themes A–Z from `Catppuccin` to `White`, each tagged `from ctui`. The seeded `Live Check Fixture` is a custom theme, not one of the 22 |
| `themes/dock-tint` | start with the ctui Theme `inherit` on a custom `/theme`: `/theme` → `Live Check Fixture`, then `setopt theme="inherit"`. Pick `Everforest`, then `Catppuccin Latte` in `/theme`; `dumpbg` the whole screen each time | the transcript and dock recolored in one step, the dock one flat `#363d41` then `#e5e7ed` |
| `menu/dock-pane-colors` | `type /ctui`, `enter`; `runs` the breadcrumb, the selected row, a different row with its value, the help and the keys, then a field row, at 53 and again at 42 | ctui's own text in the Sidebar's colors, one flat row background over the selected row from its first to its last column, except the engine's `›` with `i=1`, and the engine's `›`, placeholder, typed text and `⏎ submit` in the `/theme`'s |

## Scenario 5: `main-screen` — 2 checks, 1 model turn

Boot at 200×45 with `-- --settings '{"tui":"default"}'`.

| Check | Drive | `measured` carries |
|---|---|---|
| `toasts/main-screen-prefix` | one prompt asking Claude to start a background Explore agent that lists the folder; `watch 30 ctui:`, `runs` that row | the toast text as `ctui: Explore started: …` and its start column against the line under the prompt |
| `menu/frame-fits-content` | `resize 120 45`; `type /ctui`, `enter`; open each screen with `key` and `dump` | the body's column span against the frame, and under each level's last row: a blank row, the 2 help rows, a blank row, the `─` rule, a blank row and the keys, with no row cut |

## Scenario 6: `todo` — 6 checks, 3 model turns

Task tools are on by default and the default model stays. These three turns always run: no skip flag, so every
report is the same shape. Ask the first explicitly — `plan three steps with your task tools and work through them`
— and drive the four docked checks while it is still working.

The three motion checks need an item **held** in progress, and that first turn does not give them one: it
marks a step done and the next one in progress in separate calls, so the list reads all-pending between
steps and runs 0/3 to 3/3 in seconds. Spend a turn of its own on the hold — `create three new tasks, mark
the second one in progress, then run "timeout 60 tail -f /dev/null" with Bash in the foreground and wait for
it` — which parks one sweeping row for 60 s, longer than any hold the scenario takes (the longest sample pair
is ~36 s in). The engine refuses a standalone foreground `sleep`, so the hold is never a bare `sleep`. Check the
hold took before sampling: look at the `timeout 60 tail -f /dev/null` Bash row, which reads `interrupted` and
ends the turn in seconds when the hold was refused, instead of parking a sweeping row. On seeing that, re-drive
the same turn. Drive `todo/spinner-animates`, `todo/fold-line-animates` and `todo/spinner-focused` inside that window.

| Check | Drive | `measured` carries |
|---|---|---|
| `todo/own-list-hidden` | boot at 150×45, turn 1, then `grep ctrl+t`, `dump`; `key \x14`, `dump` | no list under the spinner, the footer reading `ctrl+t to show tasks`, and Claude Code's own list after ctrl+t |
| `todo/spinner-animates` | `anim 2 0.3 <the first words of the in-progress task's name>` | the in-progress cell's glyph in each of the two samples, ~300 ms apart |
| `todo/fold-line-animates` | `grep Todo:` for the title row, then, inside the hold above, `click 113 <that row>` to fold, `anim 2 0.3 Todo:`. Then `click <the column of the moving mark> <that row>` to unfold, and `grep Todo:` | the folded `Todo:` row's in-progress term in each of its two samples, which **differ**, and the arrow `▼` after the click on the moving mark's own cell. A turn that finished its list before the second folded sample is a FAIL naming what the row showed |
| `todo/spinner-focused` | `key \x18\t`, then `anim 2 0.3 <the same text>` | the glyph differing across the samples while the Sidebar holds the engine-granted focus |
| `todo/glyph-columns` | after turn 1, `grep all done` for its row (with a task still open, the text of the last completed one), then `cells <row> 112 118` over that row | the `checkbox_marked_circle` codepoint at content column 0, its `fg`, the two gap cells, and the first text cell at content column 3 |
| `todo/no-dock-100-cols` | wait until no turn runs (`grep esc to interrupt` finds no row), then `resize 100 45`. Then send the third turn, `mark one task completed and the next one in progress, then run "timeout 30 tail -f /dev/null" with Bash in the foreground and wait for it`. While it runs, `grep ctrl+t`, `dump`. A resize during a turn leaves the list hidden, because the turn's task calls ran while docked: that reading is not a FAIL, so send the third turn and read again | Claude Code's list drawn under the spinner and the footer reading `ctrl+t to hide tasks` |

## Scenario 7: `cost-cold-cache` — 2 checks

The arrival is timed from the session's own start, so this scenario is the one that drives `once` rather than a
fifo: its steps are known before the boot. Seed `limits_cost: "on"`, generate the fixture, drop its page cache,
then run the steps file — and send no prompt, so the live session adds 0 to the total.

```bash
CFG=$(node .claude/skills/live-checks/harness/harness.ts seed cost-cold-cache \
  --settings '{"pluginConfigs":{"ctui@inline":{"options":{"limits_cost":"on"}}}}')
S=$RUN/cost-cold-cache; mkdir -p $S; echo $CFG > $S/cfg
node scripts/cost-fixture.ts "$CFG/projects/fixture"          # prints the expected month total
for f in "$CFG"/projects/fixture/*; do dd if="$f" iflag=nocache count=0; done   # no root
printf 'watch 10 $ of\ngrep $ of\nquit\n' > $S/steps
node .claude/skills/live-checks/harness/harness.ts once $CFG 150 45 $S/steps
```

Watch for `$ of`, not `cost`. The path of the config dir contains `cost`, and Claude Code can show that path before the row arrives.

The fixture is 800 transcripts and 381 MiB, so keep ~400 MB free and run `teardown` as soon as the rows are read.

| Check | Drive | `measured` carries |
|---|---|---|
| `cost/cold-cache-total` | the `grep` above, against the generator's printed total | the `cost` bar with its percent (`█`, `░`), the total on the row below it, and the printed one |
| `cost/cold-cache-arrival` | the `watch` above, which finds the row below the bar | the ms it reports, passing under 3 s and reported whichever way it goes. The 2026-10-12 baseline on this pin was 1.5 s, of which the grep was 0.4 s |

## Scenario 8: `views` — 4 checks, 4 model turns

Boot at 150×45. Send one prompt for each check, and wait for its row before the click. At 150 columns the rows of
the Sidebar have their name from content column 3, col 113 on. Click there, not on the mark. Agents & shells starts below the window: fold and scroll as "Rows below the window" tells. After each view, `key \e`
and `grep claude cli:` show that the Sidebar is back.

| Check | Drive | `measured` carries |
|---|---|---|
| `views/shell-output-live` | one prompt asking Claude to run `for i in $(seq 40); do echo tick $i; sleep 1; done; exit 3` with Bash in the background, then `sleep 600` with Bash in the background, then `timeout 45 tail -f /dev/null` in the foreground, and then to stop the `sleep 600` shell with TaskStop. `watch 60 2 running`, `grep for i in` and click that row, `wait 2`, `dump`, `wait 3`, `dump`, `watch 60 Exited`, `dump`, `key \e`. When the `sleep 600` row still runs, click it, `dump`, `watch 60 Killed`, `key \e` | the tabs `Shell output` and `Main session` on row 0; the title `Shell output` and the command, with `Running` at the right; the last `tick` number in the first two dumps, the second one higher; then `Exited · code 3` with `tick 40` as the last row and no `[exited with code 3]`; then `Running` and `Killed` for the second shell. If the turn ended before the second click, repeat the stop with a prompt of its own. `Timed out` has no row here, because an interactive session has no time limit for a background shell |
| `views/shell-scrolled-up-stays` | one prompt asking Claude to run `for i in $(seq 700); do printf 'row %05d %090d\n' $i 0; done; sleep 40; for i in $(seq 701 2000); do printf 'row %05d %090d\n' $i 0; done; sleep 30; exit 3` with Bash in the background. `watch 60 1 running`, `grep for i in` and click that row, `wait 2`, `wheel 60 20 up` three times, `dump`, `wait 45`, `dump`, `watch 60 Exited`, `dump`, `key \x1b[F`, `wait 2`, `dump`, `key \e` | the first and the last `row` number of the screen, the same in the first three dumps, with a higher `↓ N more` in the second one; `Exited · code 3` in the third; no `more characters, not drawn`; then `row 02000` as the last row after `End` |
| `views/subagent-esc-keeps-running` | one prompt asking Claude to start a background `general-purpose` agent, described as `view probe`, that runs `timeout 40 tail -f /dev/null` with Bash in the foreground and then replies ok. `watch 60 view probe`, `wait 5`, click that row, `wait 2`, `dump`, `key \e`, `wait 2`, `grep view probe`, `watch 60 General-purpose done` | the tabs `Subagent` and `Main session` on row 0; the title `Subagent`, the prompt of the agent and its `$ Bash` row in the view; after `esc`, the running row with a higher time, and then the toast. `interrupted` or `stopped` anywhere is a FAIL |
| `views/opens-over-focused-sidebar` | `resize 120 45`; one prompt asking Claude to run `sleep 500` with Bash in the background; `watch 60 sleep 500`; `key \x18\t`, then `key \t` until `runs` shows the Button of that row with the focus, `key \r`, `wait 2`, `dump`, `key \e`, `wait 2`, `dump`. Then `type hello` with no Enter, click the `sleep 500` row, `wait 2`, `dump`, `resize 170 45`, `dump`, `resize 150 45`, `dump` | the view over the whole window after Enter, and the Sidebar beside the transcript after `esc`; then, with text in the prompt, the view in the dock and `hello` still in the prompt, also after each resize, with a body of 53 and then 42 columns |
