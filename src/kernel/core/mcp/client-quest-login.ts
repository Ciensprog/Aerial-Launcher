import type { AccountData } from '../../../types/accounts'

import { ElectronAPIEventKeys } from '../../../config/constants/main-process'

import { MainWindow } from '../../startup/windows/main'
import { Authentication } from '../authentication'

import { setClientQuestLogin } from '../../../services/endpoints/mcp'

/**
 * ClientQuestLogin: the call the game makes when entering Save the World.
 * It grants the daily quest of the day to the account.
 */
export class MCPClientQuestLogin {
  static async claimAccount(account: AccountData) {
    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        return false
      }

      await setClientQuestLogin({
        accessToken,
        accountId: account.accountId,
      })

      return true

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return false
    }
  }

  /**
   * Save Quests page
   */
  static async save(accounts: Array<AccountData>) {
    await Promise.allSettled(
      accounts.map((account) => MCPClientQuestLogin.claimAccount(account)),
    )

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.SaveQuestsNotification,
    )
  }

  /**
   * Daily Quests page: "Claim Daily Quest"
   */
  static async claim(accounts: Array<AccountData>) {
    const responses = await Promise.allSettled(
      accounts.map((account) => MCPClientQuestLogin.claimAccount(account)),
    )
    const total = responses.filter(
      (response) => response.status === 'fulfilled' && response.value,
    ).length

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.DailyQuestsClaimNotification,
      total,
    )
  }
}
