# How another plugin can add a Sidebar plugin to ctui

Research for [issue 508](https://github.com/a1exk-dev/claude-tui/issues/508), 2026-12-30.

## Result

**Use a namespace that ctui adds to `$`, and let the author's plugin hook one of its methods.** ctui adds `$.ctui` in `engine.create`. ctui calls `$.ctui.sections(...)`, and each author's plugin answers `on('ctui.sections', ...)` with its own section as plain data. This document calls that the **pull** channel. It worked with 2 separate plugins on the support floor (2.1.292) and on the pin (2.1.300), in the two load sequences.

Five facts shape the contract:

1. **Only plain data crosses.** ctui must draw the rows. An author cannot give a `create` or `render` function, a `Button`, or a `Client`.
2. **The registry of opencode-status-sidebar cannot be copied.** Each hooks module has its own `globalThis`.
3. **ctui must not call authors while it draws.** One author's hook that never answers held the drawing for 10 s on 2.1.300. On 2.1.358 the drawing failed after 30 s.
4. **ctui must check each section before it draws it.** One incorrect value made the full pane fail.
5. **Without ctui, the author's hooks module does not load at all.** An author must thus keep the section in a plugin of its own.

A live check must still confirm the hot reload, and the directory portal must confirm the new hook. See [Open points](#open-points).

## Sources

- **DTS Ln**: `vendor/claude-code-types/claude-code/index.d.ts` (2.1.300). **FLOOR Ln** is the same file in `vendor/claude-code-types-floor/` (2.1.292).
- **Docs**: pages of code.claude.com and claude.com, read on 2026-12-30. They describe a version newer than the pin.
- **OSS**: [opencode-status-sidebar](https://github.com/a1exk-dev/opencode-status-sidebar) at `263cf7b`.
- **K**: a throwaway mod run with `claude plugin test` on 2.1.292, 2.1.300 and 2.1.358. The other plugins were inline plugins of the test kit.
- **P**: 2 or more throwaway plugin folders loaded with `--plugin-dir` in the real engine, on 2.1.292 and 2.1.300. A mod command printed the result under `claude -p`, with an empty configuration folder and no sign-in, so no model ran.
- **V**: `claude plugin validate` on the throwaway plugins, on 2.1.300 and 2.1.358.

## Channels compared

| Channel | Verdict | What crosses | Main reason |
|---|---|---|---|
| Namespace method that authors hook (**pull**) | **Feasible, best fit** | Plain data | A section exists only while its plugin is loaded (P) |
| Namespace method that authors call (**push**) | Feasible, second choice | Plain data | ctui must find and remove stale sections itself |
| `ui.render` hook on ctui's pane (**wrap**) | Needs a spike | A full tree, with the author's own `Button` and `Client` | The author gets no title row, fold, order or scroll |
| `$.state` | Not available as a registry | JSON data | The plugin name must be a literal in the source of the reader |
| `globalThis` | Not available | Nothing | Each hooks module has its own environment |
| Import, or a surface module of another plugin | Not available | Nothing | Paths cannot leave the plugin's folder |
| File with `$.fs` | Feasible, poor fit | Text | No event, and no link to a session or a load |
| Registered tool | Feasible, poor fit | Tool result | The model sees the tool |
| `$.store`, `$.env` | Not available, poor fit | JSON data, strings | The store is private, and a variable name must be a literal |

### Pull: authors hook a ctui method

- A plugin can add a namespace in `engine.create` ([Create a mod](https://code.claude.com/docs/en/plugins/mods/create.md#add-a-namespace-to-the-mods-api), DTS L4590, FLOOR L4443). Each method of the namespace is also an event that other plugins hook. Their hooks see `{ value }` or `{ deny }` (DTS L6841-6885).
- An author adds its section to the value from `next(e)`. The array order comes from the chain, not from a registration time (K). ctui must thus set the order by id.
- A matcher works on the argument. `on('ctui.action', { section: 'acme.weather' }, ...)` got only the calls for that section (P). ctui can thus send a click or a fold back to the author.
- A hook that throws, or that returns no result object, is skipped. The sections of the other authors stay (K). [React to events](https://code.claude.com/docs/en/plugins/mods/events.md#handle-a-hook-that-fails) gives the same rule.
- An author that does not call `next(e)` hides the sections of the authors below it (K). The engine does not prevent this.

This is the shape that the probes ran, with a different namespace name:

```ts
// ctui
on('engine.create', async ($, e, next) => ({
  ...(await next(e)),
  ctui: { sections: async () => [], action: async () => undefined },
}))

// The author's plugin
on('ctui.sections', async ($, e, next) => {
  const below = await next(e)
  if (!('value' in below)) return below
  const section = { version: 1, id: 'acme.weather', title: 'Weather', rows: [{ name: 'Oslo', detail: '3C' }] }
  return { value: [...below.value, section] }
})
```

### Push: authors call a ctui method

- The call worked in the two load sequences (P). A hook of ctui on its own event reads the caller in `next.origin.plugin`, so ctui can know the owner of an entry (P).
- Without ctui, `$.ctui` is undefined. A `try` around the call keeps the rest of the author's plugin alive (P). `.catch` on the call does not, because the error is synchronous (K).
- No event tells ctui that an author's plugin ended. I found none in `EngineEventOf` (DTS L4042-4592). A stale section thus stays until ctui removes it.
- A module variable of ctui is lost at each reload, and each `/ctui` setting reloads ctui. `$.state` survives a reload, but `/clear`, `/resume` and `/branch` empty it ([Keep state](https://code.claude.com/docs/en/plugins/mods/interface.md#keep-state)). Each author must then call again.

Push is better in one case: an author's plugin that has other functions and must run without ctui.

### Wrap: authors hook the drawing of ctui's pane

- An outer `ui.render` hook got ctui's tree from `next(e)` and put its own `Text`, `Button` and `Client` below it. The `Button` ran its `onPress`, and the `Client` drew from the author's own module (K). This is the only channel that carries functions and surface modules.
- An error or an incorrect tree in that hook left the host's own drawing in place (K).
- ctui sets the height of its tree from `bodyRows` and scrolls the sections itself (`ctui/hooks/register.tsx`). A wrapped part is outside that layout, and it has no title row, fold, or position between the sections.
- The hook must be outside ctui, because ctui answers its pane without `next`. Only a declared dependency puts the author before ctui ([order](https://code.claude.com/docs/en/plugins/mods/events.md#the-order-mods-run-in)).
- The matcher changed in 2.1.323. Newer versions need `{ plugin: 'ctui' }` to reach the pane of another mod ([filter](https://code.claude.com/docs/en/plugins/mods/events.md#hook-other-mods-drawings-and-controls)). The pinned types have no `plugin` field on this event. The test kit did not settle the matcher.

### Channels that do not work

- **`globalThis`:** a hooks module "runs in an environment of its own" (DTS L19). A value that one plugin set was `undefined` in the other, in the kit and in the real engine (K, P).
- **`$.state`:** each plugin can read each value, but only the owner writes it (DTS L3458-3496, FLOOR has the same rule). `plugin` and `key` must be literals. The validator refused a computed plugin name and a write to a value of another plugin (V). ctui thus cannot read an author that it does not know.
- **Import:** the validator refused `@a1exk-dev/ctui` and a path outside the plugin's folder (V). A `Client` module path outside the plugin is refused at load (DTS L1543-1549). `import()` is refused ([rules](https://code.claude.com/docs/en/plugins/mods/create.md#check-what-claude-code-reads-from-your-mod)).
- **`$.store` and `$.env`:** the store is a file of the plugin itself (DTS L3427-3434). A variable name must be a literal, and a set variable reaches each program that Claude Code starts after it (DTS L3671-3693).
- **File:** `$.fs` runs with the permissions of the user ([API](https://code.claude.com/docs/en/plugins/mods/api.md#reach-files-processes-and-the-network)). A write is not atomic ([reference](https://code.claude.com/docs/en/plugins/mods/reference.md#file-writes)). ctui must then poll a folder and disclose the read.
- **Tool:** `$.tool.register` declares a tool that the model can call (DTS L3119-3134), and a call goes through the permission check (DTS L3096-3107).

## What crosses

| Value in a section | Result (K, on the 3 versions) |
|---|---|
| Strings, numbers, lists, objects | They cross. |
| A function as a field of a hook's answer | The field arrives as `undefined`, with no error. |
| A function in the argument of a method call | The call rejects: `not plain data`. |
| A `Text` or `Box` tree | It crosses, and ctui can draw it. |
| A `Button` with `onPress` | The author's hook is skipped: `not plain data`. |
| A `Button` with no `onPress`, or a `Client` of the author | ctui's own `ui.render` hook is skipped, and the pane loses its drawing. |
| A `Text` with an unknown prop | The engine refuses ctui's full tree. |

A tree is thus possible, but one wrong tree removes the full Sidebar. Rows as data are safer. ctui then checks strings and enum values, and draws the marks, colors and `Client`s with its own code.

## Load and reload

| Case | Pull |
|---|---|
| ctui loads before or after the author | The two sequences gave the same result, with and without `dependencies` (P). |
| ctui is absent, or too old to have the namespace | The author's hooks module does not load: `registered ctui.sections, but no loaded plugin provides $.ctui` (K, P, with the names of the probe). |
| A different plugin already added `$.ctui` | ctui's `engine.create` fails (K). The types say that ctui then unloads (DTS L4582-4588). |
| The author's plugin is off or did not load | Its section is not in the answer. ctui needs no cleanup. |
| A reload of the author's plugin | The next call uses the hooks that are loaded at that time. **Not checked live.** |
| A reload of ctui, for example after a `/ctui` setting | The types say that `engine.create` runs again for "this plugin alone" (DTS L4011-4019). **Not checked live.** |
| `/clear` or `/resume` | ctui's `$.state` becomes empty. The next call fills it again, with no work for the author. |

## Failure isolation

- **An error or a wrong result object:** the engine skips that hook only (K).
- **A correct result object with wrong data:** ctui must check it. A string in place of the list made ctui's hook fail (K).
- **A hook that never answers:** it blocks all authors, because they are one chain. In a drawing it blocks the Sidebar too. The limit for a hook is 10 s before 2.1.339 and 40 s from it, and `ui.render` waits 30 s at most ([limits](https://code.claude.com/docs/en/plugins/mods/reference.md#limits)).
- **A time limit in ctui works.** `Promise.race` with `$.clock.sleep(300)` returned after about 300 ms while the author's hook still waited (P).
- **A loop with no `await`:** it stopped the hooks of ctui too (P). Installed mods share one worker, and the engine unloads the mod that it finds at fault ([troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md#it-crashed-the-hooks-worker)). ctui cannot prevent this.

Thus, call `$.ctui.sections` from ctui's 1 s tick with a time limit, not from `ui.render`. Start no new call while one waits. Keep the last correct answer in ctui's `$.state`, which draws the pane again after a write.

A call inside `ui.render` has one advantage: a write to the author's own `$.state` then draws ctui's pane again (K). The wait of a slow author costs more than the 1 s delay of the tick.

## Validation and directory rules

- **Local validation:** it accepted the two sides of pull and push, on 2.1.300 and 2.1.358 (V). For the author it prints `gating hook without .catch`, which is not an error.
- **Types:** a plugin that adds a namespace declares it in its types file, with exported names that start with the PascalCase name of the namespace (DTS L91-99). ctui's current exports, for example `GitRepo`, do not. Validation did not report such names (V).
- **Missing types for authors:** the engine gives an author the types of ctui only when the author lists ctui under `dependencies` (DTS L80-85). Otherwise the author copies them.
- **Directory:** the local check states that it applies none of the directory's rules for hooks modules (V, 2.1.358). I found no rule about a namespace in the [pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist.md). Only the portal can confirm it, as `MEMORY.md` "Confirm a directory fix in the portal on `develop` before releasing it" says.
- **Author's own listing:** the directory refuses a plugin with a hook from an organization that is not Verified ([Publish](https://code.claude.com/docs/en/plugins/publish.md#submit-to-anthropics-directory)). Most authors will thus use their own marketplace.

### `dependencies` or not

Declare no dependency as the default advice to authors:

- By default, a dependency from a different marketplace does not install by itself ([cross-marketplace](https://code.claude.com/docs/en/plugins/dependencies.md#depend-on-a-plugin-from-another-marketplace)).
- `ctui@synced`, the copy from the claude.ai directory, does not meet a marketplace dependency of a plugin that a marketplace installed ([errors](https://code.claude.com/docs/en/plugins/troubleshooting.md#dependency-errors)). The author's plugin then stays off, although ctui runs.
- A version range looks for a tag `ctui--v<version>` ([tags](https://code.claude.com/docs/en/plugins/dependencies.md#how-a-constraint-resolves-against-tags)). This repo uses `v<version>`.

Pull needs no dependency for the load sequence (P). The cost is the copied types, and a message of the engine in place of a clear "install ctui" error.

## Comparison with opencode-status-sidebar

| Contract of opencode-status-sidebar | In ctui with pull |
|---|---|
| Registry on `globalThis` with a fixed outer form (OSS ADR 0001) | The method names `sections` and `action`, and the members `version` and `id`, take the role of the fixed form. |
| Each entry holds its contract version (OSS ADR 0001, `src/external/registry.ts`) | Possible. Keep `version` in each section, and give the versions that ctui supports in the argument. |
| The author's build copies `/sdk` (OSS ADR 0002) | Also necessary: no import crosses. The copy can hold types and pure helpers that make row data, not components. |
| Old contract versions stay in a major version (OSS ADR 0003) | Possible. It is a decision, not an engine limit. |
| `create` gives `render`, `count` and `summary` | Not possible as functions. The author gives `rows`, `count` and `summary` as data. |
| Shared parts: `ListRow`, `LongList`, `Tally`, `ClickItem` | ctui draws them from data. A click becomes an action id, which ctui sends with `$.ctui.action`. |
| Settings of an author in the settings view | The author can use the `userConfig` of its own plugin. A setting that ctui shows must be plain data. |
| On, fold and sequence for each id | Possible, but not with an `<id>_enable` key: ctui's `userConfig` is fixed in `plugin.json`, and a `$.config.set` key must be fixed text (`MEMORY.md`, `/ctui` entry). Use a list setting or `$.store`. `sectionOrder` now drops an unknown id (`ctui/hooks/config.ts`). |
| Same id 2 times: the newest shows | There is no arrival time. ctui needs a different rule, for example the first one in the answer plus one toast. |
| The entry goes away with its Plugin | The same, with no cleanup code. |
| An error shows in the body of that section | ctui can show an error for incorrect data. It cannot see which author's hook threw, because the engine skips that hook. |
| A toast after 30 s without the Sidebar | Not possible: the author's module does not load. The engine reports the cause instead. |

## Open points

1. **Hot reload, live check:** load ctui and one author's plugin with `--plugin-dir` in an interactive session. Change a `/ctui` setting, then edit the author's module, then make a syntax error in it, then turn the plugin off and run `/reload-plugins`. Read the Sidebar after each step. Expected: the section comes back within 2 s, or goes away when its plugin is off.
2. **Marketplace install, live check:** install the author's plugin without ctui. Read what the user sees. The probes used `--plugin-dir`, where the engine prints the load error. For an installed plugin the message can go to a different place ([where to look](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md#find-out-why-a-mod-does-nothing)).
3. **Directory portal:** validate a branch of ctui that has the `engine.create` hook, before the build depends on it.
4. **Wrap, spike:** only if authors must draw their own `Client`. Check the matcher on the floor, the pin and a version from 2.1.323, with the author's plugin declaring ctui as a dependency.
