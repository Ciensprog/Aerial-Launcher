import type { AccountData } from '../../types/accounts'
import type { DailyQuestsAutomationConfig } from '../../types/daily-quests'

import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { MCPClientQuestLogin } from '../core/mcp/client-quest-login'
import { MCPDailyQuests } from '../core/mcp/daily-quests'
import { AccountsManager } from './accounts'
import { DataDirectory } from './data-directory'
import { MainWindow } from './windows/main'

/**
 * Daily Quests automation: on every daily reset (00:00 UTC) it claims the
 * daily quest and/or replaces the unwanted ones, for the accounts selected
 * in the Daily Quests page.
 */
export class DailyQuestsAutomation {
  private static running = false

  static async load() {
    const config = await DataDirectory.getDailyQuestsFile()

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.DailyQuestsAutomationLoadResponse,
      config,
    )
  }

  static async update(partial: Partial<DailyQuestsAutomationConfig>) {
    const current = await DataDirectory.getDailyQuestsFile()
    const next: DailyQuestsAutomationConfig = {
      ...current,
      ...partial,
    }

    await DataDirectory.updateDailyQuestsFile(next)
  }

  /**
   * Pins (in game) the daily quests that are not set to be replaced
   */
  static async pin(accounts: Array<AccountData>) {
    try {
      const config = await DataDirectory.getDailyQuestsFile()
      const unwanted = new Set(
        config.replaceQuests.map((key) => key.toLowerCase()),
      )

      for (const account of accounts) {
        await MCPDailyQuests.pinWanted(account, unwanted)
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  static async run() {
    if (DailyQuestsAutomation.running) {
      return
    }

    DailyQuestsAutomation.running = true

    try {
      const config = await DataDirectory.getDailyQuestsFile()
      const unwanted = new Set(
        config.replaceQuests.map((key) => key.toLowerCase()),
      )
      const shouldReplace = config.autoReplace && unwanted.size > 0

      if (!config.autoClaim && !shouldReplace) {
        return
      }

      const allAccounts = AccountsManager.getAccounts()
      const accounts = [...new Set(config.accountIds)]
        .map((accountId) => allAccounts.get(accountId))
        .filter((account) => account !== undefined)

      for (const account of accounts) {
        if (config.autoClaim) {
          await MCPClientQuestLogin.claimAccount(account)
        }

        if (shouldReplace) {
          const replaced = await MCPDailyQuests.replaceUnwanted(
            account,
            unwanted,
          )

          if (replaced > 0) {
            console.log(
              `[DailyQuests] ${account.displayName}: replaced ${replaced} daily quest(s).`,
            )
          }
        }

        await MCPDailyQuests.pinWanted(account, unwanted)
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    } finally {
      DailyQuestsAutomation.running = false
    }
  }
}
