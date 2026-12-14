import type { XpTrackerAccount } from '../core/xp-tracker'

import { ipcRenderer } from 'electron'

export function xpTrackerCheck(
  accountIds: Array<string>,
): Promise<Array<XpTrackerAccount>> {
  return ipcRenderer.invoke('xp-tracker:check', accountIds)
}
