import type { DeviceAuthCheckResult } from '../core/device-auth-check'

import { ipcRenderer } from 'electron'

export function checkAccountsDeviceAuth(): Promise<
  Array<DeviceAuthCheckResult>
> {
  return ipcRenderer.invoke('accounts:check-device-auth')
}
