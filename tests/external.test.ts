import { expect, test } from 'claude-code/testing'

import { checkSections, END } from '../hooks/external'
import type { CtuiSection } from '../types/contract'

// The check of the sections that authors' plugins give (#534, part 9).

const section: CtuiSection = { version: 1, id: 'acme.weather', title: 'Weather', body: [] }
const row = { id: 'oslo', name: 'Oslo' }
const list = (...rows: unknown[]) => [{ type: 'list', rows }]
const textsOf = (...answer: unknown[]) => checkSections([END, ...answer]).problems.map(({ text }) => text)

const FULL: CtuiSection = {
  ...section,
  count: { text: '2', color: 'success' },
  summary: { type: 'tally', items: ['a', { mark: 'in-progress', count: 1 }], short: [{ mark: { glyph: '☀', color: 'warning' } }] },
  body: [
    { type: 'text', text: 'Today' },
    { type: 'list', id: 'cities', limit: 'all', rows: [{ ...row, mark: 'done', detail: ['3C', { text: 'rain', color: 'error' }], action: 'open' }] },
    { type: 'closed-list', text: 'more', limit: 6, rows: [row] },
  ],
  settings: {
    wind: { type: 'toggle', label: 'Wind', help: 'Shows the wind.', default: false },
    unit: { type: 'choice', label: 'Unit', help: 'The unit.', values: ['C', 'F', 7], default: 'C' },
    cities: { type: 'row-limit' },
  },
  error: 'No answer',
}
for (const { name, given } of [
  { name: 'the smallest section', given: section },
  { name: 'each field and each part', given: FULL },
  { name: 'a percentage at the right of the title', given: { ...section, count: { type: 'percentage', value: 40, prefix: '~' }, summary: { type: 'percentage', value: 40 } } },
  { name: 'an own glyph of 2 columns', given: { ...section, body: list({ ...row, mark: { glyph: '🌧️', color: 'main' } }) } },
]) {
  test(`a correct section stays as it is: ${name}`, () => {
    expect(checkSections([END, given])).toEqual({ sections: [given], problems: [] })
  })
}

for (const { name, given, field } of [
  { name: 'a title that is a number', given: { title: 3 }, field: 'title' },
  { name: 'an empty title', given: { title: ' ' }, field: 'title' },
  { name: 'a body that is no list', given: { body: 'rain' }, field: 'body' },
  { name: 'no body', given: { body: undefined }, field: 'body' },
  { name: 'an unknown block', given: { body: [{ type: 'table' }] }, field: 'body' },
  { name: 'an internal block', given: { body: [{ type: 'value', glyph: 'x', color: 'main', name: 'a', value: 'b' }] }, field: 'body' },
  { name: 'a text block with no text', given: { body: [{ type: 'text' }] }, field: 'body' },
  { name: 'a list with no rows', given: { body: [{ type: 'list' }] }, field: 'body' },
  { name: 'a row with no id', given: { body: list({ name: 'Oslo' }) }, field: 'body' },
  { name: 'a row with no name', given: { body: list({ id: 'oslo' }) }, field: 'body' },
  { name: '2 rows with one id', given: { body: list(row, row) }, field: 'body' },
  { name: '2 lists with one id', given: { body: [{ type: 'list', id: '1', rows: [] }, { type: 'list', rows: [] }] }, field: 'body' },
  { name: 'an unknown mark', given: { body: list({ ...row, mark: 'busy' }) }, field: 'body' },
  { name: 'an internal mark', given: { body: list({ ...row, mark: { moves: true, color: 'main' } }) }, field: 'body' },
  { name: 'a glyph of 2 characters', given: { body: list({ ...row, mark: { glyph: 'ab', color: 'main' } }) }, field: 'body' },
  { name: 'an unknown color', given: { body: list({ ...row, name: { text: 'Oslo', color: '#ff0000' } }) }, field: 'body' },
  { name: 'a detail that is a number', given: { body: list({ ...row, detail: [3] }) }, field: 'body' },
  { name: 'an action that is a number', given: { body: list({ ...row, action: 3 }) }, field: 'body' },
  { name: 'a limit of 0', given: { body: [{ type: 'list', rows: [row], limit: 0 }] }, field: 'body' },
  { name: 'a closed list with no text', given: { body: [{ type: 'closed-list', rows: [row] }] }, field: 'body' },
  { name: 'a count that is a number', given: { count: 2 }, field: 'count' },
  { name: 'a count of 2 values, which is internal', given: { count: ['1', '2'] }, field: 'count' },
  { name: 'a tally as the count', given: { count: { type: 'tally', items: [] } }, field: 'count' },
  { name: 'a percentage with no value', given: { count: { type: 'percentage' } }, field: 'count' },
  { name: 'a percentage that is no number', given: { count: { type: 'percentage', value: Number.NaN } }, field: 'count' },
  { name: 'a tally with no items', given: { summary: { type: 'tally' } }, field: 'summary' },
  { name: 'a tally with a negative count', given: { summary: { type: 'tally', items: [{ mark: 'done', count: -1 }] } }, field: 'summary' },
  { name: 'settings that are a list', given: { settings: [] }, field: 'settings' },
  { name: 'a setting name with a dot', given: { settings: { 'a.b': { type: 'row-limit' } } }, field: 'settings.a.b' },
  { name: 'a reserved setting name', given: { settings: { startState: { type: 'row-limit' } } }, field: 'settings.startState' },
  { name: 'an unknown setting type', given: { settings: { city: { type: 'text' } } }, field: 'settings.city' },
  { name: 'a toggle with no default', given: { settings: { wind: { type: 'toggle', label: 'Wind', help: '' } } }, field: 'settings.wind' },
  { name: 'a choice whose default is not a value', given: { settings: { unit: { type: 'choice', label: 'Unit', help: '', values: ['C'], default: 'K' } } }, field: 'settings.unit' },
  { name: 'a choice with one value 2 times', given: { settings: { unit: { type: 'choice', label: 'Unit', help: '', values: ['C', 'C'], default: 'C' } } }, field: 'settings.unit' },
  { name: 'an error that is an object', given: { error: {} }, field: 'error' },
  { name: 'a version that is a text', given: { version: '1' }, field: 'version' },
]) {
  test(`incorrect data drops the section, and the toast names the field: ${name}`, () => {
    expect(checkSections([END, { ...section, ...given }, { ...section, id: 'acme.ok' }])).toEqual({
      sections: [{ ...section, id: 'acme.ok' }],
      problems: [{ key: `acme.weather ${field}`, text: `"acme.weather" has an incorrect "${field}".` }],
    })
  })
}

for (const id of ['weather', 'ctui.weather', 'acme.', 'Acme.weather', 'acme.my_weather', 'acme/x.weather', 'acme.weather#2']) {
  test(`an incorrect id drops the section: ${id}`, () => {
    expect(checkSections([END, { ...section, id }]).sections).toEqual([])
    expect(textsOf({ ...section, id })).toEqual([`"${id}" has an incorrect "id".`])
  })
}

for (const { name, answer, expected } of [
  { name: 'no id: the title names the section', answer: [{ ...section, id: undefined }], expected: ['"Weather" has an incorrect "id".'] },
  { name: 'no section at all', answer: [null], expected: ['"unknown id" has an incorrect "id".'] },
  // The other fields of a different version can have a different form.
  { name: 'a version that is too new', answer: [{ ...section, version: 2, body: {} }], expected: ['"acme.weather" needs a newer ctui. Update ctui.'] },
  { name: 'a version that is too old', answer: [{ ...section, version: 0 }], expected: ['"acme.weather" is too old for this ctui. Update its plugin.'] },
]) {
  test(`the toast for ${name}`, () => {
    expect(textsOf(...answer)).toEqual(expected)
  })
}

test('of 2 sections with one id the first one shows', () => {
  expect(checkSections([END, section, { ...section, title: 'Copy' }])).toEqual({
    sections: [section],
    problems: [{ key: 'acme.weather same id', text: '2 sections have the id "acme.weather". The first one shows.' }],
  })
})

test('an answer without the end marker names its first section, whose plugin dropped the others', () => {
  const last = { ...section, id: 'acme.last' }
  expect(checkSections([section, last])).toEqual({
    sections: [section, last],
    problems: [{ key: 'acme.weather hides others', text: '"acme.weather" hides other sections. Update its plugin.' }],
  })
})

test('a field that the contract does not have has no effect', () => {
  const given = { ...section, wide: true, body: list({ ...row, text: 'internal', opens: true, rows: [row] }) }
  expect(checkSections([END, given])).toEqual({ sections: [{ ...section, body: list(row) }], problems: [] })
})

test('a control character shows as a space, so an escape sequence never reaches the terminal', () => {
  const { sections } = checkSections([END, { ...section, title: 'My\nweather', body: list({ ...row, name: '\u001b[31mOslo' }) }])
  expect(sections).toEqual([{ ...section, title: 'My weather', body: list({ ...row, name: ' [31mOslo' }) }])
})
