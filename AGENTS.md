# System design

- Treat evidence-led KISS and YAGNI as equal primary system design heuristics.
- Consider SOLID for every system design decision, and prefer composition over inheritance.
- Design functionality and tests around standard usage and feasible failures reachable through production inputs, dependencies, or execution paths. Failures possible only through test-only construction are outside scope.

# Questions

- Ask one question at a time through the question harness tool, and wait for the answer before the next. Provide concrete answer options, with the recommended option first. This sequence replaces any skill's batched-round format.

# Knowledge

- Before exploring or changing the repo, read `CONTEXT.md` for canonical concepts and `MEMORY.md` for applicable durable guidance.
- Decisions: before changing a Sidebar mark's colour role, which Sidebar rows move or how many, or the `skills` section's motion, read [`docs/adr/`](docs/adr/), the human's record of why each was chosen.
- Prototypes: `prototypes/` holds throwaway work. Take facts and decisions from the rest of the repo, and open `prototypes/` only when the human's current prompt asks for it.
- Before defining or editing `AGENTS.md`, `CONTEXT.md`, `MEMORY.md`, or an ADR in `docs/adr/`, and at task completion, follow [`docs/agents/domain.md`](docs/agents/domain.md).

# Workflow

- Branches: Before creating a branch, opening or merging a pull request, or tagging, follow Git Flow strictly. Open pull requests into `main` only from `release/<semver>` or `hotfix/<name>`, and tag each merge into `main` as `v<semver>`. While a `release/<semver>` pull request is open, cut a `bugfix/<name>` for anything that release ships from `release/<semver>` and open its pull request into that branch, which merges back into `develop`. Send every other change, including `feature/<name>` and other `bugfix/<name>`, through a pull request into `develop`. Change `main` and `develop` only through pull requests with merge commits.
- Merging: Pull requests into `develop` opened under the human's account (`a1exk-dev`) merge automatically once every required check passes (`.github/workflows/auto-merge.yml`); do not merge them by hand. Once one merges, close each issue it refs with a comment linking the pull request, and remove the issue's `ready-for-agent` label. Merge each `bugfix/<name>` pull request into the `release/<semver>` it was cut from yourself with `gh pr merge --merge` once every required check passes, then close its issues the same way. Leave pull requests into `main` for the human to merge.
- Commits: Before `git add`, `git commit`, `git merge` or `gh pr merge`, or proposing a commit message, use the `git-commit` skill. Its settings are [`docs/agents/commit-policy.md`](docs/agents/commit-policy.md), which holds only the title and the skill's `- <name>: <value>` lines: the skill stops at any other text.
- Checks: Before each commit, run `node scripts/check.ts`. Done when it exits 0; fix every error it reports.

# Agent skills

## Issue tracker

GitHub Issues on a1exk-dev/claude-tui, tracked in the private "claude-tui" project. See `docs/agents/issue-tracker.md`.

## Triage labels

Default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

## Domain docs

Single-context: `CONTEXT.md` and `MEMORY.md` at the repo root. See `docs/agents/domain.md`.
