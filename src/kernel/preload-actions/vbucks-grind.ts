import type { VBucksGrindAccount } from '../core/vbucks-grind'

import { ipcRenderer } from 'electron'

export function vbucksGrindCheck(
  accountIds: Array<string>,
): Promise<Array<VBucksGrindAccount>> {
  return ipcRenderer.invoke('vbucks-grind:check', accountIds)
}
