# Changelog

## [2.0.0] - 2026-12-31

_This release needs Claude Code 2.1.346 or later: update Claude Code before you update ctui._

### Changed

- **Breaking:** Raise the lowest supported version of Claude Code from 2.1.292 to 2.1.346 ([`f5043d5`](https://github.com/a1exk-dev/claude-tui/commit/f5043d5)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- **Breaking:** Support only the Claude Code CLI: `/ctui` opens no menu in VS Code and the mobile apps, and tells you to use the CLI ([`183131b`](https://github.com/a1exk-dev/claude-tui/commit/183131b)) ([#575](https://github.com/a1exk-dev/claude-tui/pull/575)) (Aliaksandr Katkou)
- Rebuild the `/ctui` menu with 4 levels, mouse control, a start state and a row limit for sections, a reset for one or all settings, and a switch for the sidebar ([`624b3f6`](https://github.com/a1exk-dev/claude-tui/commit/624b3f6)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Apply each change in `/ctui` at once, with no reload of ctui, and keep the folded sections after a restart ([`ab1f1f5`](https://github.com/a1exk-dev/claude-tui/commit/ab1f1f5)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Keep the header at the top of the sidebar, and show a scroll bar, a footer button for `/ctui`, a sign for a linked worktree, and `detached` for a detached HEAD ([`b4422e3`](https://github.com/a1exk-dev/claude-tui/commit/b4422e3)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Use new marks and icons in all sections, and move the mark in a folded title while work runs ([`6a13534`](https://github.com/a1exk-dev/claude-tui/commit/6a13534)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Show in Context how much of the window the cache, the new input and the last reply fill, and use the same percent colors in Context and Limits ([`47901d1`](https://github.com/a1exk-dev/claude-tui/commit/47901d1)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Show in Todo a progress strip and the items around the current work, and open the full list with a click ([`6c288a4`](https://github.com/a1exk-dev/claude-tui/commit/6c288a4)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Show in Skills the source and description of each used skill, the skills that failed to load, and the available skills ([`6ac64f5`](https://github.com/a1exk-dev/claude-tui/commit/6ac64f5)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Show in MCP the state of each server, the calls and failed calls of each tool, and the servers that Claude did not use ([`cfb5a00`](https://github.com/a1exk-dev/claude-tui/commit/cfb5a00)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Group subagents, shells and Workflow runs in Agents & shells, and keep the ended subagents with the reason of each failure ([`dcfbfd6`](https://github.com/a1exk-dev/claude-tui/commit/dcfbfd6)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Merge equal toasts that wait, show failures first, and use new toast texts ([`82f3bde`](https://github.com/a1exk-dev/claude-tui/commit/82f3bde)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)

### Added

- Add the Speed section with the time to the first token, the prompt speed, the write speed, and a chart of up to 30 turns ([`792ea52`](https://github.com/a1exk-dev/claude-tui/commit/792ea52)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Add full-screen views for the live output of a shell and the transcript of a subagent, which open with a click on the row ([`1713230`](https://github.com/a1exk-dev/claude-tui/commit/1713230)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Add the key `ctrl+x` then `k`, which opens and closes the `/ctui` menu ([`624b3f6`](https://github.com/a1exk-dev/claude-tui/commit/624b3f6)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Add `$.ctui.sections` and `$.ctui.action`, with which another plugin adds its own section to the sidebar ([`186f5e4`](https://github.com/a1exk-dev/claude-tui/commit/186f5e4)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Add a guide, public types and a sample plugin for authors of sidebar sections ([`1c30f29`](https://github.com/a1exk-dev/claude-tui/commit/1c30f29)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)

### Fixed

- Show the sidebar after the first prompt in a terminal of 110 to 143 columns on Claude Code 2.1.358 ([`5116d73`](https://github.com/a1exk-dev/claude-tui/commit/5116d73)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Keep an error in one section from stopping the full sidebar ([`b4422e3`](https://github.com/a1exk-dev/claude-tui/commit/b4422e3)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Keep an ended shell from coming back as a row that runs forever ([`dcfbfd6`](https://github.com/a1exk-dev/claude-tui/commit/dcfbfd6)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- End the row of a shell at once when the shell ends during a foreground command ([`1de20e1`](https://github.com/a1exk-dev/claude-tui/commit/1de20e1)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Show the full text of names with wide characters, for example Chinese characters or emoji ([`fc6994b`](https://github.com/a1exk-dev/claude-tui/commit/fc6994b)) ([#553](https://github.com/a1exk-dev/claude-tui/pull/553)) (Aliaksandr Katkou)
- Remove the background of the old `/theme` from the sidebar when the `/theme` changes around a reload of ctui ([`ff5ccf5`](https://github.com/a1exk-dev/claude-tui/commit/ff5ccf5)) ([#572](https://github.com/a1exk-dev/claude-tui/pull/572)) (Aliaksandr Katkou)
- Show the work from the time when Agents & shells and its toasts were off, after you turn the section on ([`d3e6996`](https://github.com/a1exk-dev/claude-tui/commit/d3e6996)) ([#573](https://github.com/a1exk-dev/claude-tui/pull/573)) (Aliaksandr Katkou)
- Give the tab of the sidebar the name `Main session` while the `/ctui` menu or a full-screen view is open ([`479ef8f`](https://github.com/a1exk-dev/claude-tui/commit/479ef8f)) ([#577](https://github.com/a1exk-dev/claude-tui/pull/577)) (Aliaksandr Katkou)
- Change the width of the open `/ctui` menu when the width of the terminal changes ([`2a9e804`](https://github.com/a1exk-dev/claude-tui/commit/2a9e804)) ([#579](https://github.com/a1exk-dev/claude-tui/pull/579)) (Aliaksandr Katkou)
- Show the Limits cost row up to 0.8 s sooner when ctui reads many transcripts for the first time ([`ec7319e`](https://github.com/a1exk-dev/claude-tui/commit/ec7319e)) ([#578](https://github.com/a1exk-dev/claude-tui/pull/578)) (Aliaksandr Katkou)
- Show the full month total in the Limits cost row after a session stops while ctui stores the totals ([`ec7319e`](https://github.com/a1exk-dev/claude-tui/commit/ec7319e)) ([#578](https://github.com/a1exk-dev/claude-tui/pull/578)) (Aliaksandr Katkou)

## [1.0.5] - 2026-12-23

### Fixed

- Remove the old agent rows, with the shells under them, that stay running in 1.0.4 after an update from 1.0.3 ([`dea06e4`](https://github.com/a1exk-dev/claude-tui/commit/dea06e4)) ([#498](https://github.com/a1exk-dev/claude-tui/pull/498)) (Aliaksandr Katkou)

## [1.0.4] - 2026-12-22

### Fixed

- End each agent row in Agents & shells when its agent ends, and show an interrupted agent as `interrupted` ([`6eb2a14`](https://github.com/a1exk-dev/claude-tui/commit/6eb2a14)) ([#491](https://github.com/a1exk-dev/claude-tui/pull/491)) (Aliaksandr Katkou)
- Remove the rows of agents that no longer exist after `/clear` and `/resume` ([`6eb2a14`](https://github.com/a1exk-dev/claude-tui/commit/6eb2a14)) ([#491](https://github.com/a1exk-dev/claude-tui/pull/491)) (Aliaksandr Katkou)
- Show a refused background agent as `refused`, not as completed ([`8fd7b06`](https://github.com/a1exk-dev/claude-tui/commit/8fd7b06)) ([#492](https://github.com/a1exk-dev/claude-tui/pull/492)) (Aliaksandr Katkou)

## 1.0.3 (2026-10-24)

### Features

- make the cost row's transcript scan opt-in

### Bug Fixes

- bound the prompt panel's bar by wrapped rows, not characters
- name the monthly cost default once and tie the manifest to it
- run a task tool once when its activeForm write is refused
- hold an un-awaited call to end in its handler
- drop the comment on the Esc gate's bare save
- toast every refused /ctui registration and test the refusals nothing repairs
- give the task hooks' todo reload the fixed handler, and check every un-awaited call
- make the /ctui menu's gates decide before any refusable read
- keep session start going when its menu read is refused
- give every un-awaited engine call outside the task hooks the fixed handler
- answer /ctui with a line when ctui's settings can't be read
- read an unset cost choice as off in showsCost
- build the sweep Client on an exhaustive branch
- build every Sidebar Client in the render hook's own body
- save a waiting order on /ctui, and not on /clear or /resume
- write each setting in its own hook, on that hook's $
- write each Client in the render hook's own tree
- build menu row keys without a template substitution

### Documentation

- record when a release ships with an upstream-blocked directory finding
- record ctui's three rules for a refused engine call
- remove a forbidden research source from the repo
- record that a rejected timer callback is a debug-log line
- read what the engine prescribes for a failed engine call
- record that the test kit fails a file on an unhandled rejection
- record that managed policy stops the whole mod or nothing
- retitle the Limits cost entry and name the one list of reads
- match the per-hook list to the hooks and read each fact once
- add the directory policy's README sections and a per-hook list

### Miscellaneous Chores

- read each README once

### Code Refactoring

- name the bar's wrap factor and rename the monthly default module
- name the /ctui toast's state for any refused registration
- lift the boot usage load and the tick's agent refresh into single-call helpers
- name the Client stand-in a Client placeholder

### Tests

- refuse only the gate's menu read, and hold Esc's close answer
- leave the unset cost comment to readConfig

## 1.0.2 (2026-10-20)

### Features

- write plugin.json's version from the release branch
- write git commands as fixed text and disclose what ctui runs and sets
- move tests/ and evals/ out of the plugin folder and stage them for each run
- generate ctui's listing icon from a cell bitmap in scripts/icon.ts

### Bug Fixes

- draw the Sidebar's Clients and write settings in shapes the directory reads

### Documentation

- record the footer's version, the 1.0.1 bootstrap and one disclosure list
- name ctui's version, not its install commit, in the versions footer
- turn on direct publishing for npm's trusted publisher

### Code Refactoring

- share the release checks and name the manifest assert assertManifestVersion
- share the repo root and claude path from stage.ts and trim the staging memory

## 1.0.1 (2026-10-20)

### Documentation

- describe ctui as a mod and show the sidebar and /ctui menu on npm

### Continuous Integration

- publish to npm from a job in release.yml, with one trusted publisher

## 1.0.0 (2026-10-19)

### Features

- write each release's changelog entry on its release branch
- take the version from the branch name; the footer shows the install commit

### Bug Fixes

- show a model-hidden skill's real source in the skills Sidebar

### Documentation

- disclose the month scan, every-session hook reads and managed Claude Code
- record the footer's install commit and the unversioned package.json
- record how ctui discloses what the directory scan flags
- record agent-context's release strategy for ctui
- record npm as a published copy, not an install path

### Continuous Integration

- apply the release-automation review fixes
- publish each release to npm through publish.yml
- tag, release and back-merge each merge into main

## 0.6.0 (2026-10-17)

### Features

- state the support floor, Claude Code 2.1.292
- list a job of 2 or more outcomes, not a one-line fix
- sweep a busy server's row while a call is in flight
- draw Agents on the shared circle vocabulary
- lead Skills rows with the rest ring
- draw MCP's connection states on the circle vocabulary
- draw Todo on the shared circle vocabulary

### Bug Fixes

- write the rows through one queue so a release is never overwritten

### Documentation

- write the root README
- retire docs/spec into ADRs and docs/configuration.md
- add the Agent skills section to AGENTS.md
- drop the invented re-drive cap from the scenario 6 hold check
- fix live-check review findings
- retire the engine underline from MEMORY.md
- start a live-check pass from a subshell in CONTRIBUTING.md
- drive the live-checks pass the way three measured passes forced
- spec the subshell pass as Part 2 of the live-checks spec
- add the foreground-sleep refusal to the engine-pinned class
- mark the engine-pinned expectations measured on 2.1.300
- redraw the Sidebar renders on the circle vocabulary
- spec the Sidebar's in-progress motion
- spec one rounded icon set for the Sidebar
- record the no-Python rule and Haiku's task tools in MEMORY.md
- record the engine's hover underline and tmux's blank-cell blind spot

### Miscellaneous Chores

- release 0.6.0
- install the /pr skill and fold its sections into the pull-request template
- bump Claude Code to 2.1.300

### Code Refactoring

- share the sweep's row shape and name it honestly

### Tests

- correct the new checks' drive against a run on the pin
- hold the no-fold-line-motion rule to three live checks
- read a section row's glyph at its own content column

### Build System

- spell-check with a pinned cspell devDependency

## 0.5.0 (2026-10-14)

### Features

- seed the stub MCP server so the process-tree check reads both halves
- add a task-list section to Claude's prompt under Task tools
- keep TaskCreate, TaskUpdate and TodoWrite in Claude's prompt under Task tools
- hide Claude Code's own task list while the Sidebar is docked
- cap Todo at 8 rows and show `no tasks yet` for an empty list

### Bug Fixes

- grade the big eval case against the write it cannot avoid
- the gutter ceiling is column 104, and the docked view has no gutter row
- make the frame and gutter checks assert what ctui controls
- hold the task list back from one-piece work
- drop the live checks' assumption that the operator runs Omarchy
- generate the cold-cache cost live check's transcripts with a script
- build the filter's cursor from the placeholder string
- draw the Sidebar glass as a grey under 256-color tmux
- draw /ctui field labels in the Sidebar's colors
- skip workflow agent spawns in Agents & shells
- skip teammate spawns in Agents & shells
- refill the Sidebar's usage and versions on its next draw after /clear
- move the ring through Cost after a refused Monthly cost
- keep a background agent's row while the agent list says waiting
- put the ring on the Themes filter when Themes opens
- put the /ctui ring back on the row Esc returns to
- draw the Todo icons with Nerd Font Material circles
- animate the Todo task in progress with a spinner

### Documentation

- one home each for the model, the duration and the node-pty approval
- record the big eval case's grader gap in the case file
- correct four statements the live-checks build disproved
- cut the live checks to an operator page
- record the no-Python rule and the spell check's two runners
- own the engine-pinned expectations and tie them to the pin
- spec the live-checks build slice
- draw the /ctui menu's four screens as design renders
- expect /theme colors on the /ctui menu's engine parts
- run live checks only in the release pass
- record that capture-pane -e carries SGR across lines
- merge release bugfixes into any release branch

### Miscellaneous Chores

- write the live-check skill's scenarios, checks and report
- port the live-check harness to TypeScript
- install the skills this repo uses at project level
- release 0.5.0

### Code Refactoring

- one coalescer, one splitter, and no unused harness options

### Tests

- name the converted rows by what they assert
- let typos read the streamed mid-word chunk
- convert the reachable live-check gaps to scenario tests
- measure the task-list nudge with a plugin eval suite

### Build System

- install node-pty's binding from npm ci
- confine the Node types to the live-check harness

## 0.4.0 (2026-10-09)

### Features

- /ctui plugin settings screens
- /ctui Plugins screen with on/off and reorder
- Skills section
- MCP rows show their source
- /ctui menu with the Themes screen
- order setting, and a fixed header and footer
- footer names the Theme and wraps to two rows
- MCP rows sort A–Z, and plugin servers and /cd read correctly
- bars turn warning from 50%

### Bug Fixes

- part the Plugins rows' eye from the title by one visible space
- draw the /ctui Settings menu in the Sidebar's look
- list the Skills section and /ctui menu in the plugin description

### Documentation

- renders and README for ctui 0.4.0
- live check reads the 50% bar level
- note how Claude Code reads saved userConfig values after a type change
- merge release/0.3.0 pull requests once checks pass

### Miscellaneous Chores

- release 0.4.0

## 0.3.0 (2026-10-08)

### Features

- Limits cost row adds up every session this month
- Limits cost row against a monthly limit
- space Sidebar sections 1/3 row under titles and 1.5 rows apart
- move the session cost from Context to a Limits cost row
- fold a Sidebar section from anywhere on its title row
- draw Sidebar fold controls in the Theme's muted role
- keep transcript rows 2 columns off the docked Sidebar
- paint the glass under inherit from the active /theme file
- paint the Sidebar body with the Theme's glass
- pick a bundled Theme in /ctui:theme
- generate the 22 bundled Themes from Omarchy 4.0.4 palettes
- draw the Sidebar through its 7 color roles

### Bug Fixes

- keep one space between a bar and its percent
- put the Limits cost row above the 5h window
- Devicons glyphs on the git header rows
- double rule under the git header
- rule between sections, 1 blank row on each side
- hover title rows in accent, add a colon, enlarge the fold arrow
- space sections in whole rows, 1 under titles and 2 apart

### Documentation

- live check for the Sidebar rules' width and colour
- send a bugfix for an open release into its release branch
- close an issue and drop ready-for-agent once its PR merges
- redraw the Sidebar renders from an HTML source
- add tmux and Ghostty setup to the ctui README
- run the full live checklist only for release and main pull requests
- record how the bundled Omarchy Themes ship

### Miscellaneous Chores

- release 0.3.0
- let typos read PNGs as a word
- release 0.2.0
- bump Claude Code to 2.1.292

## 0.1.0 (2026-10-07)

### Features

- label the line under the prompt and the turn footer
- rewrite assistant text, prompts and Read/Edit/Write/Bash rows
- answer /ctui:theme and /ctui:plugins:enable|disable with picker panes
- show the agents Sidebar plugin and raise agent and shell toasts
- show the todo Sidebar plugin and turn on task tools
- show the mcp Sidebar plugin
- show the context and limits Sidebar plugins
- dock the Sidebar with the git header and versions footer
- scaffold the ctui plugin layout

### Bug Fixes

- end an agent's row on its failed notification
- keep Sidebar values whole, refill the footer, prefix every turn footer

### Documentation

- add the configuration docs and finish the plugin README
- write the ctui v0.1 build spec
- record the test strategy decision
- record the toast queue decision
- record the turn footer decision
- record the line under the prompt decision
- record the tool rows decision
- record the todo task tools decision
- record the prompt box and background decision
- record the UserMessage rewrite decision
- record the no-update-icon decision
- record the Workflow run and teammate decisions
- record the background task end and /clear carry-over decisions
- record the MCP Sidebar plugin status decisions
- record the /ctui:* command behavior decisions
- record the no-shipped-Theme decision
- record the no-dock Sidebar decisions
- record the docked Sidebar layout decisions
- update memory with the research ticket answers

### Miscellaneous Chores

- release 0.1.0
- set up agent tooling, CI, and research notes

### Build System

- run ctui checks and tests against pinned Claude Code 2.1.288

### Continuous Integration

- auto-merge the owner's pull requests into develop

[2.0.0]: https://github.com/a1exk-dev/claude-tui/releases/tag/v2.0.0
[1.0.5]: https://github.com/a1exk-dev/claude-tui/releases/tag/v1.0.5
[1.0.4]: https://github.com/a1exk-dev/claude-tui/releases/tag/v1.0.4
