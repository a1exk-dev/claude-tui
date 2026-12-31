# Prototype: data values in a live Claude Code session

Throwaway code for [Which data values are correct in a live Claude Code session?](https://github.com/a1exk-dev/claude-tui/issues/524). The answer is in the comment that closed that issue.

- `probe/` is a mod that writes one JSON line for each fact: the stream chunks, the tool results, the session events, the kept values and the token counts.
- `mcp.ts` is an MCP server with one tool for each way a call can end.
- `main.sh`, `skills.sh`, `agents.sh`, `extra.sh` and `think.sh` each run one session on version `358` or `346`.
- `show.sh` prints a log in short form.

The scripts read `~/.cache/ctui-live-524/env.sh`, which is not in Git. It sets:

| Name | Value |
|---|---|
| `W` | The work folder, `~/.cache/ctui-live-524` |
| `P` | This folder |
| `H` | The path of `harness.ts` in this branch |
| `B358`, `B346` | The two Claude Code programs |
| `SPIKE_DIRS` | The path of `probe/` |
| `TMPDIR` | `$W/tmp` |
| `DISABLE_AUTOUPDATER` | `1` |

Each script starts a paid session. All prompts use Haiku, and only `think.sh` uses Opus.
