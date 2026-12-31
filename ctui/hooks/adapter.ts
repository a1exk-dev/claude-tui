import type { JsonValue } from 'claude-code'

import type { DrawnPlugin, SidebarData } from '../plugins/plugin'
import type { SectionConfig } from './config'
import { longList, type SectionDraw } from './list'
import type { DrawnSection } from './section'

// Temporary, until each section gives plain data (#550): draws a section that
// still draws itself, in the form `drawSection` gives.
export function drawView(plugin: DrawnPlugin, folded: boolean, data: SidebarData, cfg: SectionConfig, draw: SectionDraw): DrawnSection {
  const { ui, width, colors: c } = draw
  const right = (folded ? plugin.summary : plugin.count)?.(data, ui, cfg, width + 2, c) ?? null
  const entries = folded ? [] : plugin.view(data, ui, cfg, width, c).map((node) => [{ node }])
  return {
    // A plugin's tree or tally crosses to the surface module as plain data.
    right: right as JsonValue,
    body: longList(draw, '0', entries, plugin.list ? plugin.cap : 'all'),
  }
}
