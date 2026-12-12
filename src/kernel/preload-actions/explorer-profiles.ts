import type {
  BrowserId,
  ExplorerBrowser,
  ExplorerProfile,
  ExplorerProfilesConfig,
  OpenProfilesResult,
} from '../core/explorer-profiles'

import { ipcRenderer } from 'electron'

export function explorerProfilesList(): Promise<{
  browsers: Array<ExplorerBrowser>
  profiles: Array<ExplorerProfile>
  config: ExplorerProfilesConfig
}> {
  return ipcRenderer.invoke('explorer-profiles:list')
}

export function explorerProfilesSaveConfig(
  patch: Partial<
    Pick<ExplorerProfilesConfig, 'url' | 'appMode' | 'tile' | 'links'>
  >,
): Promise<ExplorerProfilesConfig> {
  return ipcRenderer.invoke('explorer-profiles:save-config', patch)
}

export function explorerProfilesCreate(
  name: string,
  browser: BrowserId,
): Promise<{ ok: boolean; error: string | null }> {
  return ipcRenderer.invoke('explorer-profiles:create', name, browser)
}

export function explorerProfilesDelete(
  id: string,
): Promise<{ ok: boolean; error: string | null }> {
  return ipcRenderer.invoke('explorer-profiles:delete', id)
}

export function explorerProfilesOpen(
  keys: Array<string>,
): Promise<OpenProfilesResult> {
  return ipcRenderer.invoke('explorer-profiles:open', keys)
}
