# Prototype: interactions in a live Claude Code session

Throwaway code for [Which interactions work in a live Claude Code session?](https://github.com/a1exk-dev/claude-tui/issues/523). The answer is in the comment that closed that issue.

- `spike/` is a mod with a pane, 2 moving rows, a gear in 2 forms, a menu, a full-screen pane and a card over the transcript. It adds the namespace `$.spike`.
- `acme/` is the plugin of a different author. It gives one section through `$.spike.sections`.
- `steps/` holds the steps that the live-check harness ran.

This branch also changes the harness: `SPIKE_BIN` selects the Claude Code program, `SPIKE_DIRS` selects the plugins, and `tap` is a fast click.

Run the mod by hand in a terminal of 144 columns or more:

```bash
cd prototypes/live-interactions
SPIKE_LOG=/tmp/spike.log claude \
  --plugin-dir ./spike --plugin-dir ./acme
```

Set `DISABLE_AUTOUPDATER=1` for a session on an older version. Without it, the older version updates the global installation of Claude Code.
