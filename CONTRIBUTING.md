# Contributing

## Setup

Use Node 22.18 or newer, which runs `.ts` files without a flag. Run `npm ci`. It installs the Claude Code version ctui is tested against (the exact `@anthropic-ai/claude-code` devDependency), TypeScript and [cspell](https://cspell.org/) for the spell check.

`npm ci` also builds node-pty's native binding, because `package.json`'s `allowScripts` allows its build script: the live-check harness loads that binding and nothing else in the repo does. A checkout that only runs `node scripts/check.ts` carries it unused, the gate never starting the harness.

## Checks

Run `node scripts/check.ts` before each commit. It runs `tsc` (against the pin's types and, for ctui's production code, the support floor's), `claude plugin validate ctui` and `validate .` (failing on any error or warning), `claude plugin test` on a scratch copy of `ctui/` with `tests/` inside, the consistency checks (`ctui/`'s tracked files against `ctui/package.json`'s `files`; Sidebar plugin folders, registry imports and `<id>_enable` keys; themes; both READMEs, `ctui/hooks/floor.ts`, `plugin.json`'s `engines` and the floor types against the pin and the floor; the root README's `/plugin` lines against `ctui/README.md`'s; `ctui/README.md`'s Examples, Support, Privacy and data and Troubleshooting sections and its security link), the Theme generator's tests in `scripts/themes.test.ts`, the cost live check's fixture generator's tests in `scripts/cost-fixture.test.ts`, the release version's tests in `scripts/release-version.test.ts`, the release tags' tests in `scripts/release.test.ts`, the changelog's tests in `scripts/changelog.test.ts`, `plugin.json`'s version tests in `scripts/plugin-version.test.ts`, the back-merge's tests in `scripts/back-merge.test.ts`, the author guide's code examples and the sample plugin against the exported types in `scripts/author-kit.test.ts`, a check that `node scripts/themes.ts` would change no Theme and no `docs/configuration.md` table, and `cspell`. A word it flags that is spelled right, such as a new name, goes in `cspell.json`'s `words`. It exits 1 when `node_modules/.bin/claude` or `cspell` is missing. CI runs the same command. The whole run stays under the 2-minute ceiling in the `MEMORY.md` entry "Tests cover real usage"; nothing asserts it, so watch it as the suite grows.

## Tests

`tests/*.test.ts(x)` hold unit tests per module, and scenario tests that drive the hooks through real usage with the `claude-code/testing` drivers. They live outside `ctui/`, because Anthropic's plugin directory scans that whole folder, and `claude plugin test` runs only tests under the plugin's folder: `node scripts/check.ts` copies `ctui/` into a scratch folder in the OS temp dir with `tests/` and `examples/` inside, runs them there and removes the copy. A test imports from `../hooks/…` and `../plugins/…` as if it sat in `ctui/tests/`, and the root `tsconfig.json`'s `rootDirs` resolves those for the type check and editors.

## Live checks

Docking, engine chrome, toast drawing, the Themes' paint and the fullscreen and main-screen looks need a signed-in terminal, so an agent drives them against the pinned Claude Code instead of a mock. To run them: switch the session to an inexpensive model — **Sonnet at medium effort**, which is enough because the checks read colors and column ranges off a cell grid and take no judgement — invoke the `live-checks` skill from the repo root, and read the report it prints the path of. [`docs/testing/live-checks.md`](docs/testing/live-checks.md) is the operator's page for starting a run and reading what comes back, including how long one takes.

A session that stays on its own model starts the same pass in a subshell instead, which runs on Sonnet at medium effort without switching the starting session's model, so an operator or an agent session on any model launches a whole pass. From the repo root:

```bash
RUN=$(mktemp -d -t ctui-live-checks-XXXXXX)
npx claude -p "/live-checks The run dir is already made for you: RUN=$RUN" \
  --model sonnet --effort medium \
  --allowed-tools "Bash Read Write" --strict-mcp-config \
  --output-format json
```

Launch it in the background, so the starting session keeps working through the ~20 minutes. `-p "/live-checks …"` is a user invocation of the skill, so its `disable-model-invocation: true` does not block it. `--model` and `--effort` reach all seven scenario subagents, so the subshell's model is the whole pass's model. `--allowed-tools "Bash Read Write"` is the grant the harness needs: every seeded config dir, `$RUN` and scratch repo lives under `$TMPDIR`, outside the working directory, and `Agent` needs no entry. `--strict-mcp-config` drops the operator's own MCP servers, which nothing in a pass calls. `--output-format json` is the only place the dollar cost and `permission_denials` exist. `RUN=` is minted by the caller, so the report path is known before anything launches. `--allowed-tools` is variadic: a prompt placed immediately after it is swallowed as a tool name and the run dies with `Input must be provided either through stdin or as a prompt argument when using --print`. Keep another flag between them, or send the prompt on stdin.

Both cheaper axes were measured on 2.1.300 and rejected, so nobody has to run them again. **haiku at medium effort** misses the bar: `FAIL 35/38` at $0.39, with `themes/dock-tint` and `menu/dock-pane-colors` flipped to a wrong drive (the second read `/theme`'s New custom theme form in place of the `/ctui` menu's field row, confidently). It reads a cell grid accurately and fails at driving a scenario into the state a row asks about. **Sonnet at low effort** flips no row, `FAIL 37/38` at $2.20, and still loses on self-report: its lead recorded the gate as `PASS 10 tests` where `node scripts/check.ts` runs 360, and returned two PASS rows with no evidence in the `measured` cell. Medium effort, `FAIL 37/38` at $2.82, is the baseline. A pass that cannot run on Sonnet at medium effort does not run.

The starting session then does these steps, in order, when the subshell returns:

1. Look for a denied call first, before a single row, in two places, because `permission_denials` holds only the lead's and foreground subagents' denials and a scenario subagent can run in the background:
   - `permission_denials` in the result JSON.
   - The subagent transcripts, with the result JSON's `session_id`. Exit 1 means no denial. Exit 2 means the scan found no transcript, so it proves nothing: correct the path and scan again.

     ```bash
     grep -H '"toolDenialKind"' ~/.claude/projects/*/<session_id>/subagents/*.jsonl
     ```

   A hit in either one means the pass is **void**, not a pass with FAIL rows in it, because a denial stops a step rather than measuring a cell. Name the denied tool and its full input, and start over: the grant or the harness moved. Scan for the field, not the message, whose text differs between foreground and background. The field is engine text, read on 2.1.300 and 2.1.356: recheck it on a version bump.
2. The exit status proves nothing: a denied pass still exits `subtype: "success"`, `is_error: false`.
3. Read `.result` for the lead's last line (the verdict, the tally and the path) as a cross-check that the lead wrote where it was told.
4. Fill the version block's two holes in `$RUN/report.md`: `cost` from the result JSON's `total_cost_usd`, and `wall` from your own timing. The lead can measure neither and writes both as `—`.
5. Never write a turn count. `num_turns` counts the lead's own turns, not the pass's, and no result-JSON field is the pass's turn count.
6. Name each `FAIL` with its measured cell, so the human reads what the screen showed rather than a tally.
7. Ask before writing anything into a pull request. On the operator's word and not before, paste the whole report, with the version block filled, into the release pull request's `## Reports` › `### Live checks` section, the one into `main`.

## Evals

`evals/` measures whether the task-list nudge's text works, which no test can assert. One run, from the repo root:

    node scripts/evals.ts --ablation with-without --scaffold --trust-plugin --no-publish --allow-tools Edit Write 'Bash(node:*)'

`scripts/evals.ts` copies `ctui/` into a scratch folder in the OS temp dir with `evals/` inside, since `claude plugin eval` reads cases only from below the plugin, runs `claude plugin eval` on that copy with the flags given, writes the results and the HTML report under the gitignored `evals/results/<timestamp>/`, and removes the copy. That is 18 cheap sessions on `claude-haiku-5-5` — 2 arms × 3 cases × 3 runs — with no judge turn, so the scoring itself costs nothing; the 2026-10-13 run spent $4.47 in about 5 minutes. Without `--trust-plugin` the run stops at the trust prompt, which every run reaches because each copy is a new folder; `--no-publish` keeps the report out of claude.ai.

The command exits non-zero whenever a case scores under the threshold, which defaults to 1.0 because the suite passes no `--threshold`. That exit is not the result: the result is the per-case delta between the arms, which the report carries and the pull request pastes. `node scripts/check.ts` never runs it.

## Reports

A release's pull request into `main` pastes both reports whole, a live-check run and an eval run, and a human merges it. An outside contributor's pull request into `develop` pastes both too; the maintainer re-runs either one on doubt. The owner's own pull requests into `develop` are asked for neither — auto-merge waits on `node scripts/check.ts` alone — and answer `N/A`. The template takes a whole report or `N/A`, never a tick per section: a report is atomic, so there is no partial run to claim.

## Releasing

On the `release/X.Y.Z` or `hotfix/<name>` branch, do these steps and commit the result:

1. Run `node scripts/prepare-release.ts`. It takes the version from the branch name and writes it into `ctui/.claude-plugin/plugin.json`.
2. Write the release's entry on top of [`ctui/CHANGELOG.md`](ctui/CHANGELOG.md) with the `common-changelog` skill, which [`docs/agents/changelog-policy.md`](docs/agents/changelog-policy.md) configures. On a `hotfix/<name>` branch, give the skill the version that step 1 printed. The entry lists only the changes that a user of ctui sees. Entries up to 1.0.3 keep their older form.

Review the entry in the pull request into `main`. Its required check fails unless the top entry names the branch's version and `plugin.json`'s `version` equals it, and on the merge `release.yml` makes the tags `v<version>` and `ctui--v<version>` on the merge commit, and uses that entry, without its heading, as the GitHub Release body.

### Install check

`engines` in `plugin.json` keeps people on Claude Code 2.1.323 up to the support floor on the newest ctui that works for them. Check this on Claude Code 2.1.340 two times: before the merge, from a scratch copy of the repository that has the release commit on its default branch and the two tags `ctui--v1.0.5` and `ctui--v<version>`, and after the release, from `a1exk-dev/claude-tui`. It needs no sign-in and no model turn:

```bash
DIR=$(mktemp -d)
npm install --prefix "$DIR" @anthropic-ai/claude-code@2.1.340
export CLAUDE_CONFIG_DIR="$DIR/config"
"$DIR/node_modules/.bin/claude" plugin marketplace add <owner/repo or git URL>
"$DIR/node_modules/.bin/claude" plugin install ctui@claude-tui
```

It passes when the last command prints `Installed 1.0.5, the newest that works on your version`. Add the scratch copy from a git URL that starts with `http`, not as a local folder: Claude Code installs the newest ctui from a folder on every version.

## Pull requests and pin bumps

[`docs/agents/semver-policy.md`](docs/agents/semver-policy.md) sets the Git Flow branches and [`docs/agents/commit-policy.md`](docs/agents/commit-policy.md) the commit format; `AGENTS.md` adds how a fix joins an open release. The `MEMORY.md` entry "Support floor, no ceiling; the pin is the tested version only" lists the steps for moving the pin or the floor.
