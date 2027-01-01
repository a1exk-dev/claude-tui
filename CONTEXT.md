# Context

## Sidebar

The docked pane the mod draws beside the transcript, specified by the renders in `docs/design/`. It is a mod `Pane`, not a native Claude Code panel: the Sidebar is the pane's body, and the frame around it (rule, `✕`, background) is Claude Code's. It shows the enabled **Sidebar plugins** in the order that the `order` setting gives. It exists only docked: where Claude Code would seat it inline above the prompt, the Sidebar is hidden.

## Sidebar plugin

A pure module in `ctui/plugins/<id>/` for one block of the **Sidebar**: `git` (header), `context`, `speed`, `limits`, `todo`, `skills`, `mcp`, `agents` ("Agents & shells"), or `versions` (footer). The `git` header and `versions` footer are always on, never move, never fold, and draw themselves. A section between them folds, and gives plain data that one renderer draws. It is enabled by the `<id>_enable` setting or in the `/ctui` menu's Plugins screen. Its folded state is separate from enablement. It is not a Claude Code plugin: "the plugin" alone means `ctui`, the Claude Code plugin this repo ships.

## External Sidebar plugin

A section of the **Sidebar** that another author's Claude Code plugin gives to ctui, for example `acme.weather`. It obeys the same contract as a section of ctui: it is plain data that ctui checks and draws, never the author's own elements. Its id has two or more parts with dots, and the id of a section of ctui has none. The person can fold, move and hide it like each other section. It is not the author's plugin: that plugin sends the section, and the section goes away with it. `ctui/types/contract.d.ts` holds the contract, `docs/author-guide.md` explains it to an author, and `examples/acme-weather/` is the sample plugin. The sections of ctui also use **internal parts**, such as bars, strips, charts and nested rows, that the contract does not have.

## Start state

The fold from which a section of the **Sidebar** starts: `last`, `folded` or `expanded`. `last` is the default and means the **saved fold state**, one per section, which all sessions share and which each click then changes. With `folded` or `expanded`, a click holds only until Claude Code stops and changes no saved fold state. The start state is a setting; the saved fold state is not, so a reset of the settings keeps it.

## In progress

The one state that the **Sidebar** draws motion for. A row is in progress in 4 cases:

- A `todo` item is in progress when the task list gives it the status `in_progress`. Its mark moves only while the main turn runs.
- An `agents` task is in progress when its status is `running`.
- An `mcp` server is in progress when it has one or more calls in flight.
- A `skills` row is in progress when Claude loads that skill through the `Skill` tool. The load includes the time that the skill waits for approval. After the load, the row only tells that the session used the skill.

An `mcp` server that connects is not in progress, because it waits. Do not call the state "working" or "busy": busy names only the `mcp` case. Before you change a mark or its motion, read `docs/adr/0005-sidebar-marks-follow-opencode.md` for the cause of each choice.

## Long list

A list in a **Sidebar plugin** that shows some of its rows and hides the rest: its first rows, or in `todo` the last done item, the items in progress and the next 2 waiting items. `↓ more` at the right edge opens it, and `↑ less` closes it. The two texts name only this list, never hidden scroll rows. Compare **Closed list**, which shows no item until a click.

## Closed list

A second list in a **Sidebar plugin** for the items of less interest, for example ended subagents. It starts with no item visible: one row with a text such as `2 ended`, and `+` at the right edge. A click shows the items and changes the sign to `−`. An open Closed list can itself be a **Long list**. In the code, `skills`, `mcp` and `agents` have one.

## View

The pane of **ctui** that shows one background shell or one subagent over the whole window: the live output of the shell, or the messages of the subagent. A click on a row of Agents & shells opens it, and `esc` closes it. Its tab `Main session` goes back to the transcript and the **Sidebar**, and keeps the View open. It only reads, so it never stops the shell or the subagent. It is not Claude Code's own view of a subagent (`$.ui.view`), where `esc` stops a running subagent. It is also not the `view` function of a **Sidebar plugin** that draws itself.

## Theme

A `ctui/themes/<slug>.json` file in Claude Code's theme format, selected in the `/ctui` menu's Themes screen, that recolors the **Sidebar** and paints its background. ctui bundles one per built-in Omarchy theme, generated from that theme's palette. Claude Code also lists each file in `/theme`, where it recolors all of Claude Code and the Sidebar's dock. `inherit`, the default, means no file: the Sidebar uses the user's current Claude Code theme and paints no background.

## ctui

The Claude Code plugin this repo ships (`name` and `displayName` both `ctui`), installed from the `claude-tui` marketplace. It is a mod (Claude Code's docs title: "Mods overview") that restyles Claude Code's TUI: the **Sidebar**, the lines under the prompt input, and other render sites. It is not limited to the Sidebar.

## Live check

A check an **agent** drives against a real, signed-in Claude Code through the pty harness in `.claude/skills/live-checks/`, asserting what no mock reaches: the engine's docking and chrome, toast drawing, the paint a **Theme** puts on a cell. It is not a check a person runs by hand — the operator picks the model, starts the run and reads the report. Each one has a named id whose prefix is its section in that report (`themes/glass-flat`), and the ids, the scenarios they run in and the report's shape belong to the skill; `docs/testing/live-checks.md` is the operator's page for running one. Behaviour a test can reach is not a live check: `MEMORY.md`, "Tests cover real usage", holds the rule that places a check.

## Engine-pinned expectation

A behaviour of the pinned Claude Code version that belongs to the engine rather than to **ctui**: ctui neither asks for it nor can suppress it, so no ctui change can regress it and no test can reach it. It is true of one engine version, so each one is recorded in `MEMORY.md` under "Engine-pinned expectations hold only on the pinned Claude Code version" with the pin it was measured on, and `node scripts/check.ts` fails when the pin moves and that entry does not. Whether a **live check** can see it is a separate matter: most members were found by a live run, and one a live check can never reach is still recorded here, since the pin is what makes it expire. Everything else a live check finds is ctui's own expectation, which a test asserts wherever one can reach it.

## Support floor

The lowest Claude Code version **ctui** runs on, with no upper limit: `FLOOR` in `ctui/hooks/floor.ts`. It is distinct from the pin, the one version the checks test against, which says what was tested and nothing about what is supported. The floor holds by type check against that version's vendored types, not by a live run; below it ctui shows one toast per session where it can still load. `MEMORY.md` holds how the checks keep it accurate.
