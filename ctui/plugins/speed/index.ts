import { shortNumber } from '../../hooks/format'
import { speedValues } from '../../hooks/speed'
import type { DataPlugin } from '../plugin'

const NO_VALUE = '–'
// One bar has nothing to compare with.
const MIN_BARS = 2

const seconds = (ms: number | undefined) => (ms === undefined ? NO_VALUE : `${(ms / 1000).toFixed(1)}s`)
const rate = (tokens: number | undefined, prefix = '') => (tokens === undefined ? NO_VALUE : `${prefix}${shortNumber(Math.round(tokens))} t/s`)

const plugin: DataPlugin = {
  id: 'speed',
  title: 'Speed',
  slot: 'section',
  needs: ['speed', 'speedLive'],
  section: ({ speed, speedLive }) => {
    const { ttft, pp, tg, isRunning, speeds, hasLastTurn } = speedValues(speed, speedLive)
    const writes = rate(tg, isRunning ? '~' : '')
    return {
      body: [
        {
          type: 'columns',
          columns: [
            { value: seconds(ttft), label: 'TTFT' },
            { value: rate(pp), label: 'PP' },
            { value: writes, label: 'TG' },
          ],
        },
        ...(speeds.length >= MIN_BARS ? [{ type: 'chart' as const, values: speeds, accentLast: hasLastTurn }] : []),
      ],
      summary: writes,
    }
  },
}

export default plugin
