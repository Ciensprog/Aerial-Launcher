import type { IpcRendererEvent } from 'electron'
import type {
  CustomStatusBackend,
  CustomStatusOnlineType,
  CustomStatusPlatform,
  CustomStatusSnapshot,
  CustomStatusUpdatePatch,
} from '../../types/custom-status'

import { ipcRenderer } from 'electron'

export function customStatusGetState(): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:get-state')
}

export function customStatusAddAccount(
  accountId: string,
  statusText = '',
  onlineType: CustomStatusOnlineType = 'online',
  platform: CustomStatusPlatform = 'WIN',
  autoOverwrite = true,
  backend: CustomStatusBackend = 'xmpp',
): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke(
    'custom-status:add',
    accountId,
    statusText,
    onlineType,
    platform,
    autoOverwrite,
    backend,
  )
}

export function customStatusRemoveAccount(
  accountId: string,
): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:remove', accountId)
}

export function customStatusRemoveAll(): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:remove-all')
}

export function customStatusReload(
  accountIds: Array<string>,
): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:reload', accountIds)
}

export function customStatusKillOtherSessions(
  accountId: string,
): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:kill-other-sessions', accountId)
}

export function customStatusUpdateConfig(
  accountId: string,
  patch: CustomStatusUpdatePatch,
): Promise<CustomStatusSnapshot> {
  return ipcRenderer.invoke('custom-status:update-config', accountId, patch)
}

export function onCustomStatusUpdated(
  callback: (snapshot: CustomStatusSnapshot) => void,
) {
  const listener = (
    _: IpcRendererEvent,
    snapshot: CustomStatusSnapshot,
  ) => {
    callback(snapshot)
  }
  ipcRenderer.on('custom-status:updated', listener)

  return () => {
    ipcRenderer.removeListener('custom-status:updated', listener)
  }
}