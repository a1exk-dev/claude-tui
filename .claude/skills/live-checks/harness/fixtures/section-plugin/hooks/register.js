// The author's side of `external/section-docks`: a section with a list of 5
// rows and a row with an action, which answers a click with a toast.
export const register = (on) => {
  on('ctui.sections', async ($, e, next) => {
    const below = await next(e)
    if (below.deny !== undefined) return below
    const cities = ['Oslo', 'Lima', 'Rome', 'Bonn', 'Kyiv']
    const section = {
      version: 1,
      id: 'stub.weather',
      title: 'Weather',
      count: `${cities.length}`,
      summary: { type: 'tally', items: [{ mark: 'done', count: cities.length }] },
      body: [
        { type: 'list', rows: cities.map((name) => ({ id: name, mark: 'done', name, detail: 'dry' })) },
        { type: 'list', id: 'links', rows: [{ id: 'map', mark: 'waiting', name: 'Open the map', action: 'open-map' }] },
      ],
    }
    return { value: [...below.value, section] }
  })

  on('ctui.action', { section: 'stub.weather' }, async ($, e, next) => {
    await $.ui.toast(`got ${e.action}`)
    return next(e)
  })
}
