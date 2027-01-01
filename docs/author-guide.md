# Add a section to the ctui sidebar

Your Claude Code plugin can add its own section to the sidebar of ctui. Your plugin gives the section as plain data. ctui checks the data and draws the section, with the fold, the lists, the marks and the clicks of its own sections.

This guide is for ctui 2.0.0 and later. It describes contract version 1. Your plugin needs a [hooks module](https://code.claude.com/docs/en/plugins/mods/overview), which is a TypeScript or JavaScript file that Claude Code runs.

## Start from the sample plugin

[`examples/acme-weather/`](../examples/acme-weather/) is a small plugin that works. It adds a section with a list, a click and two settings.

1. Copy the folder `examples/acme-weather/` to a place of your own.
2. In the copy, install the types:

   ```bash
   npm install
   ```

3. Start Claude Code with the copy, on a computer where ctui is installed. The sidebar needs fullscreen and a terminal 110 or more columns wide.

   ```bash
   CLAUDE_CODE_NO_FLICKER=1 claude --plugin-dir ./acme-weather
   ```

4. Send a prompt. The section `Weather` is below the sections of ctui. When you do not see it, scroll the sidebar.
5. Change the names in the plugin. Use your own `name` in `.claude-plugin/plugin.json` and in `package.json`. Use your own section id in the 3 places of `hooks/register.ts` that have `acme.weather`.

Claude Code writes its own types into `.claude-plugin/types/` and a `tsconfig.json` when it loads the plugin. Your editor and `tsc` then find an incorrect field before you start a session.

Keep the section in a plugin of its own. Without ctui, Claude Code does not load a hooks module that hooks `ctui.sections`, so all other hooks in that module stop too.

## Install the types in an existing plugin

```bash
npm install --save-dev @a1exk-dev/ctui
```

The package gives types only. Import them with `import type`, so that nothing of the package is necessary when your plugin runs.

## Give a section

ctui calls `$.ctui.sections` each second. Hook the call, and add your section to the answer of `next(e)`:

```ts
import type { CtuiSection } from '@a1exk-dev/ctui/types/contract'
import type { Register } from 'claude-code'

export const register: Register = (on) => {
  const section: CtuiSection = {
    version: 1,
    id: 'acme.weather',
    title: 'Weather',
    count: '2',
    body: [
      {
        type: 'list',
        rows: [
          { id: 'oslo', mark: 'done', name: 'Oslo', detail: '3°C' },
          { id: 'lima', mark: 'done', name: 'Lima', detail: '19°C' },
        ],
      },
    ],
  }

  on('ctui.sections', async (_, e, next) => {
    const below = await next(e)
    if (below.deny !== undefined) return below
    return { value: [...below.value, section] }
  })
}
```

- Always return the sections of `below.value` too. Without them, your plugin hides the sections of the other plugins.
- Return plain data. Claude Code skips a hook that returns a function.
- Answer immediately. While your hook runs, ctui makes no second call and draws your last answer.

| Field | Content |
|---|---|
| `version` | `1` |
| `id` | 2 or more parts with dots, in lowercase letters, digits and hyphens, for example `acme.weather`. The first part cannot be `ctui`. |
| `title` | The text of the title row. |
| `body` | The blocks below the title: texts, lists and closed lists. |
| `count` | Optional. The right side of the title while the section is expanded: a text or a percentage. |
| `summary` | Optional. The right side of the title while the section is folded: a text, a percentage or a tally. |
| `settings` | Optional. The settings that the person changes in `/ctui`. |
| `error` | Optional. An error text that takes the place of the data. |

A new section is on, expanded and below the sections of ctui. The person can fold it, move it and turn it off. Keep the same `id` in each release of your plugin, because ctui saves these choices for the `id`.

## Fill the body

The body has 3 types of blocks:

- `text` is a muted text that wraps.
- `list` shows 4 rows, and `↓ more` shows the others. `limit` changes the number of rows.
- `closed-list` shows one row with your text. A click on that row shows the list.

```ts
import type { CtuiBlock } from '@a1exk-dev/ctui/types/contract'

export const body: CtuiBlock[] = [
  { type: 'text', text: 'Updated at 14:05' },
  {
    type: 'list',
    id: 'today',
    limit: 6,
    rows: [
      { id: 'oslo', mark: 'done', name: 'Oslo', detail: '3°C' },
      { id: 'lima', mark: 'in-progress', name: 'Lima', detail: 'loading' },
      { id: 'rome', mark: { glyph: '!', color: 'warning' }, name: 'Rome', detail: { text: 'storm', color: 'warning' } },
    ],
  },
  { type: 'closed-list', id: 'old', text: '2 without data', rows: [{ id: 'riga', name: 'Riga' }, { id: 'cork', name: 'Cork' }] },
]
```

- Each row needs an `id` that is unique in its list. Each `id` of a list must be unique in the body.
- Give each list an `id`. Without one, the position of the list in the body is its `id`, and a new block above the list changes that position.
- A mark is `done`, `waiting`, `failed`, `off`, `in-progress` or `in-progress-still`, or your own glyph of one character with a color. Only `in-progress` moves.
- A color is a role: `main`, `muted`, `faint`, `accent`, `success`, `warning` or `error`. ctui takes the color from the theme of the person.
- In a narrow sidebar, the name gets shorter and the details stay whole. Keep the details short.

## Fill the title

```ts
import type { CtuiSection } from '@a1exk-dev/ctui/types/contract'

export const title: Pick<CtuiSection, 'count' | 'summary'> = {
  count: { type: 'percentage', value: 62, prefix: 'rain ' },
  summary: {
    type: 'tally',
    items: [{ mark: 'in-progress', count: 1 }, { mark: 'done', count: 4 }, { text: '3°C', color: 'muted' }],
    short: [{ mark: 'done', count: 4 }],
  },
}
```

- ctui adds no space after `prefix`.
- A percentage is green below 50, yellow from 50 and red from 85.
- A mark in a tally with the count 0 does not show.
- `short` takes the place of `items` when the title row is too narrow.

## Load your data

Load the data outside the hook of `ctui.sections`, and keep the last result in a variable. This example loads at the start and then every 10 minutes:

```ts
import type { CtuiSection } from '@a1exk-dev/ctui/types/contract'
import type { EngineInterface, Register } from 'claude-code'

let section: CtuiSection = { version: 1, id: 'acme.weather', title: 'Weather', body: [{ type: 'text', text: 'Loading' }] }

async function load($: EngineInterface) {
  try {
    const { ok, status, text } = await $.http.fetch('https://example.com/oslo.txt')
    if (!ok) throw new Error(`status ${status}`)
    section = { ...section, body: [{ type: 'text', text }], error: undefined }
  } catch (cause) {
    section = { ...section, error: cause instanceof Error ? cause.message : 'No answer' }
  }
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    void load($)
    $.clock.every(600_000, () => void load($))
    return next(e)
  })

  on('ctui.sections', async (_, e, next) => {
    const below = await next(e)
    return below.deny === undefined ? { value: [...below.value, section] } : below
  })
}
```

With `error`, ctui draws `Error: status 503` in the body, or `Error` in the folded title. The other fields stay necessary.

## Receive a click

Give a row an `action`. A click on the row then calls `$.ctui.action` with the `id` of your section and the `action` of the row:

```ts
import type { CtuiRow } from '@a1exk-dev/ctui/types/contract'
import type { Register } from 'claude-code'

export const row: CtuiRow = { id: 'refresh', name: 'Refresh', action: 'refresh' }

export const register: Register = (on) => {
  on('ctui.action', { section: 'acme.weather' }, async ($, e, next) => {
    if (e.action === 'refresh') await $.ui.toast('Weather: refresh started')
    return next(e)
  })
}
```

Always write the matcher `{ section: '<your id>' }`. Without it, your hook also receives the clicks on the sections of other plugins.

The contract gives you the click only. It does not promise that you can open a pane from this hook.

The fold, `↓ more` and the click on a closed list need no code of yours, and ctui does not tell you about them.

## Add settings

The person changes your settings in `/ctui` › **Sidebar plugins** › your section. ctui draws them, saves them and gives you the values in `e.settings`:

```ts
import type { CtuiSection, CtuiSettingValue } from '@a1exk-dev/ctui/types/contract'
import type { Register } from 'claude-code'

const settings: CtuiSection['settings'] = {
  wind: { type: 'toggle', label: 'Wind', help: 'Shows the speed of the wind.', default: false },
  unit: { type: 'choice', label: 'Unit', help: 'The unit of the temperatures.', values: ['C', 'F'], default: 'C' },
  cities: { type: 'row-limit' },
}

const sectionOf = ({ wind = false, unit = 'C', cities = 4 }: Record<string, CtuiSettingValue> = {}): CtuiSection => ({
  version: 1,
  id: 'acme.weather',
  title: 'Weather',
  settings,
  body: [
    {
      type: 'list',
      id: 'cities',
      limit: cities === 'all' ? 'all' : Number(cities),
      rows: [{ id: 'oslo', name: 'Oslo', detail: [unit === 'F' ? '37°F' : '3°C', ...(wind === true ? ['5 m/s'] : [])] }],
    },
  ],
})

export const register: Register = (on) => {
  on('ctui.sections', async (_, e, next) => {
    const below = await next(e)
    return below.deny === undefined ? { value: [...below.value, sectionOf(e.settings['acme.weather'])] } : below
  })
}
```

- The name of a setting has letters and digits, and starts with a lowercase letter. `enabled` and `startState` are reserved, because each section has them.
- Write the defaults in your code too. In the first call after a start, ctui does not know your section, so `e.settings['acme.weather']` is absent. Your defaults can thus show for about 1 second.
- ctui saves the value of a `row-limit`, but does not apply it. Give the value to the `limit` of your list, as the example does.
- For free text, for example a city or an account, use the [`userConfig`](https://code.claude.com/docs/en/plugins-reference#user-configuration) of your own plugin.

## Find a problem

A section that ctui cannot draw does not show. The other sections stay. A toast tells the cause, one time in a session:

| Toast | What to do |
|---|---|
| `"acme.weather" has an incorrect "body".` | Correct the field that the toast names. |
| `"acme.weather" needs a newer ctui. Update ctui.` | The `version` is higher than this ctui knows. Tell the person to update ctui. |
| `"acme.weather" is too old for this ctui. Update its plugin.` | The `version` is lower than this ctui draws. Use a newer version of the contract. |
| `2 sections have the id "acme.weather". The first one shows.` | Give each section its own `id`. |
| `"acme.weather" hides other sections. Update its plugin.` | Add the sections of `below.value` to your answer. |

When you see no section and no toast, look for these causes:

- Your hook throws an error. Claude Code then skips the hook.
- The person turned the section off. Look for its eye in `/ctui` › **Sidebar plugins**.
- ctui is not installed, or is older than 2.0.0.

`claude plugin validate ./acme-weather` also examines the types of your hooks module.

## Which releases support your section

Each 2.x release of ctui draws each contract version that an earlier 2.x release drew. A section that ctui 2.0.0 draws thus needs no change for a later 2.x release.

A 2.x release can add an optional field or a new type of block. Only a major release can remove a part of the contract.
