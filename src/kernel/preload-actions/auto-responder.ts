import { ipcRenderer } from 'electron'
import type { AutoResponderStatus } from '../core/auto-responder'
import type { WorldInfoModifierConfig } from '../core/world-info-modifier'

export function autoResponderGetStatus(): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:status')
}

export function autoResponderStart(): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:start')
}

export function autoResponderStop(): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:stop')
}

export function autoResponderUpdateConfig(
  config: Partial<WorldInfoModifierConfig>,
): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:update-config', config)
}

export function autoResponderIsolate(guid: string): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:isolate', guid)
}

export function autoResponderRefresh(): Promise<AutoResponderStatus> {
  return ipcRenderer.invoke('auto-responder:refresh')
}

export function onAutoResponderStatus(
  callback: (status: AutoResponderStatus) => void,
) {
  const listener = (_: Electron.IpcRendererEvent, status: AutoResponderStatus) => {
    callback(status)
  }
  ipcRenderer.on('auto-responder:status', listener)
  return () => {
    ipcRenderer.removeListener('auto-responder:status', listener)
  }
}