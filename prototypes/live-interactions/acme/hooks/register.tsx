export const register = (on) => {
  on('spike.sections', async ($, e, next) => {
    const below = await next(e)
    if (!('value' in below)) return below
    return { value: [...below.value, { id: 'acme.weather', title: 'Weather', text: 'Oslo-v1' }] }
  })
}
