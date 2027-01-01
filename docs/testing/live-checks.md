# Live checks

Checks that mocks can't reach: docking, engine chrome, toast drawing, the Themes' paint, the Todo spinner and a busy MCP row's sweep, a folded section's title moving its mark while work runs, the column a Sidebar row's text lands in once the terminal has drawn its Nerd Font glyph two cells wide, the full-screen view of a shell or a subagent, a section that another plugin gives, and the fullscreen and main-screen looks. An agent drives them against a real, signed-in Claude Code on the pinned version (`@anthropic-ai/claude-code` in the root `package.json`) through the pty harness in `.claude/skills/live-checks/`, which is where the scenarios, the checks and the report's shape live. `CONTEXT.md` defines the term; this page is the operator's, for starting a run and reading what comes back. `CONTRIBUTING.md` says which pull request runs one.

## Running them

A run boots the engine once per scenario, spends a few model turns and takes 20–40 minutes, so it runs once, on the pull request a human merges.

1. Switch the session to an inexpensive model. `CONTRIBUTING.md`'s `Live checks` names the model and effort, and why they are enough.
2. From the repo root, invoke the `live-checks` skill.
3. It runs `node scripts/check.ts` first and stops on a non-zero exit: the boots are too expensive to spend on a checkout that doesn't pass. Then it boots the scenarios concurrently, one subagent each, and merges their rows.
4. It prints the path of the report it wrote. Paste that report whole into the pull request.

Nothing signed-in is ever written into the repo: each scenario seeds its own `CLAUDE_CONFIG_DIR` under `$TMPDIR` and deletes it on a pass.

## Reading the report

One Markdown file, always the same shape: a heading counting the passes against the total, a version block, then a table per section with one row per check.

- Every check comes back in every report, whatever the run found. A report missing rows is a broken run, not a partial one.
- The version block names the plugin version and commit as one `git describe --tags --match 'v*'` string (the nearest `v*` tag, the commits since it and the commit, such as `v0.6.0-12-gda270ab`), the engine pin, the `node scripts/check.ts` result, and the model and effort the run used. A pin that isn't `package.json`'s pin measured a different engine, so the report doesn't apply to this one.
- Each row's `measured` cell carries the evidence — the cell color, the column range, the glyph, the milliseconds — so a PASS states what it saw and you can audit it instead of trusting it. An empty `measured` cell means the row is unfinished.
- A FAIL's `measured` cell says what the screen showed instead, and its scenario's config dir is listed under the sections at a named path, left on disk with its transcript and settings.

## What ctui promises

Over a cost store of 800 transcripts and 381 MiB with every file's page cache dropped, the Limits `cost` row arrives **within 2 s** of the session start. That is the number ctui promises a user, and it is the one to read the report against: `cost/cold-cache-arrival` gates at 3 s and reports the milliseconds it measured either way, so a passing 2.6 s is the promise slipping. The 2026-12-31 baseline on 2.1.358 is 1.6 s, the average of 4 runs (1.5 s to 1.7 s) on a disk:

| Part | Time |
|---|---|
| Claude Code starts, until it loads ctui | 1.07 s |
| ctui reads its settings and the usage | 0.09 s |
| ctui reads its store and lists the transcripts | 0.14 s |
| `grep` reads the transcripts | 0.27 s |
| The row draws | 0.03 s |

ctui stores the totals after the row draws, which takes 0.7 s more. When `$TMPDIR` is in memory, as `/tmp` often is, the files stay in memory, so the cache drop does nothing there. The `grep` then takes 0.1 s, and the row arrives about 0.1 s sooner.
