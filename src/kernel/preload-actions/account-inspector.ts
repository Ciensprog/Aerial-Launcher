import type { AccountInspectorResult } from '../core/account-inspector'
import type { HelperStatusInfo, SoloExitResult } from '../startup/helper'

import { ipcRenderer } from 'electron'

import { ElectronAPIEventKeys } from '../../config/constants/main-process'

export function inspectAccount(
  accountId: string,
): Promise<AccountInspectorResult> {
  return ipcRenderer.invoke(
    ElectronAPIEventKeys.AccountInspectorInspect,
    accountId,
  )
}

export function getHelperStatus(): Promise<HelperStatusInfo> {
  return ipcRenderer.invoke(ElectronAPIEventKeys.HelperGetStatus)
}

export function restartHelper(): Promise<HelperStatusInfo> {
  return ipcRenderer.invoke(ElectronAPIEventKeys.HelperRestart)
}

export function testHelperSoloExit(
  accountId: string,
): Promise<SoloExitResult> {
  return ipcRenderer.invoke(ElectronAPIEventKeys.HelperTestSoloExit, accountId)
}
