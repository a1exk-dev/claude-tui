# System design

- Treat evidence-led KISS and YAGNI as equal primary system design heuristics.
- Consider SOLID for every system design decision, and prefer composition over inheritance.
- Design functionality and tests around standard usage and feasible failures reachable through production inputs, dependencies, or execution paths. Failures possible only through test-only construction are outside scope.

# Knowledge

- Before exploring or changing the repo, read `CONTEXT.md` for canonical concepts and `MEMORY.md` for applicable durable guidance.
- Decisions: before changing a Sidebar mark's colour role, which Sidebar rows move or how many, or the `skills` section's motion, read [`docs/adr/`](docs/adr/), the human's record of why each was chosen.
- Prototypes: `prototypes/` holds throwaway work. Take facts and decisions from the rest of the repo, and open `prototypes/` only when the human's current prompt asks for it.
- Before defining or editing `AGENTS.md`, `CONTEXT.md`, `MEMORY.md`, or an ADR in `docs/adr/`, and at task completion, follow [`docs/agents/domain.md`](docs/agents/domain.md).

# Workflow

- Release fixes: While a `release/<semver>` pull request is open, cut a `bugfix/<name>` for anything that release ships from `release/<semver>`, not from the `semver` skill's `develop`, and open its pull request into that branch, which merges back into `develop`. Merge it yourself with `gh pr merge --merge` once every check passes.
- Issues: Once a pull request merges into `develop` or a `release/<semver>`, close each issue it refs with a comment linking the pull request, and remove the issue's `ready-for-agent` label.
- Checks: Before each commit, run `node scripts/check.ts`. Done when it exits 0; fix every error it reports.

# Agent skills

## Issue tracker

GitHub Issues on a1exk-dev/claude-tui, tracked in the private "claude-tui" project. See `docs/agents/issue-tracker.md`.

## Triage labels

Default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

## Domain docs

Single-context: `CONTEXT.md` and `MEMORY.md` at the repo root. See `docs/agents/domain.md`.
