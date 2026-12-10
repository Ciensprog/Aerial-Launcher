import type { IpcRendererEvent } from 'electron'
import type { AccountData } from '../../../types/accounts'

import { ipcRenderer } from 'electron'

import { ElectronAPIEventKeys } from '../../../config/constants/main-process'

export function setClientQuestLogin(accounts: Array<AccountData>) {
  ipcRenderer.send(ElectronAPIEventKeys.SetSaveQuests, accounts)
}

export function notificationClientQuestLogin(
  callback: () => Promise<void>
) {
  const customCallback = () => {
    callback().catch(() => {})
  }
  const rendererInstance = ipcRenderer.on(
    ElectronAPIEventKeys.SaveQuestsNotification,
    customCallback
  )

  return {
    removeListener: () =>
      rendererInstance.removeListener(
        ElectronAPIEventKeys.SaveQuestsNotification,
        customCallback
      ),
  }
}

export function claimDailyQuests(accounts: Array<AccountData>) {
  ipcRenderer.send(ElectronAPIEventKeys.DailyQuestsClaim, accounts)
}

export function notificationClaimDailyQuests(
  callback: (total: number) => Promise<void>
) {
  const customCallback = (_: IpcRendererEvent, total: number) => {
    callback(total).catch(() => {})
  }
  const rendererInstance = ipcRenderer.on(
    ElectronAPIEventKeys.DailyQuestsClaimNotification,
    customCallback
  )

  return {
    removeListener: () =>
      rendererInstance.removeListener(
        ElectronAPIEventKeys.DailyQuestsClaimNotification,
        customCallback
      ),
  }
}
