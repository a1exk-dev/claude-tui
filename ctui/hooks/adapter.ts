import type { JsonValue } from 'claude-code'

import type { Colors } from '../plugins/colors'
import type { DrawnPlugin, SidebarData, SidebarUi } from '../plugins/plugin'
import type { SectionConfig } from './config'
import type { DrawnSection } from './section'

// Temporary, until each section gives plain data (#550): draws a section that
// still draws itself, in the form `drawSection` gives.
export function drawView(
  plugin: DrawnPlugin,
  folded: boolean,
  data: SidebarData,
  ui: SidebarUi,
  cfg: SectionConfig,
  width: number,
  c: Colors,
): DrawnSection {
  const right = (folded ? plugin.summary : plugin.count)?.(data, ui, cfg, width, c) ?? null
  return {
    // A plugin's tree or tally crosses to the surface module as plain data.
    right: right as JsonValue,
    body: folded ? [] : plugin.view(data, ui, cfg, width - 2, c),
  }
}
