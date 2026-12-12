import type { AccountData } from '../../../types/accounts'
import type {
  DailyQuest,
  DailyQuestRerollResponse,
  DailyQuestsAccountData,
} from '../../../types/daily-quests'
import type { MCPQueryProfileChanges } from '../../../types/services/mcp'

import { ElectronAPIEventKeys } from '../../../config/constants/main-process'

import { MainWindow } from '../../startup/windows/main'
import { Authentication } from '../authentication'

import {
  getQueryProfile,
  setFortRerollDailyQuest,
  setSetPinnedQuests,
} from '../../../services/endpoints/mcp'

import { isMCPQueryProfileChangesQuest } from '../../../lib/check-objects'

const dailyQuestPrefix = 'quest:daily_'

export class MCPDailyQuests {
  static async request(accounts: Array<AccountData>) {
    try {
      const responses = await Promise.allSettled(
        accounts.map(async (account) => {
          return MCPDailyQuests.requestAccount(account)
        }),
      )

      const data = responses
        .filter((response) => response.status === 'fulfilled')
        .map((response) => response.value)

      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.DailyQuestsNotification,
        data,
      )

      return

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.DailyQuestsNotification,
      [],
    )
  }

  static async reroll(account: AccountData, questId: string) {
    const response: DailyQuestRerollResponse = {
      accountId: account.accountId,
      success: false,
      errorMessage: 'Unknown Error',
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        MainWindow.instance.webContents.send(
          ElectronAPIEventKeys.DailyQuestRerollNotification,
          response,
        )

        return
      }

      await setFortRerollDailyQuest({
        accessToken,
        accountId: account.accountId,
        questId,
      })

      const profileResponse = await getQueryProfile({
        accessToken,
        accountId: account.accountId,
      })
      const profile =
        profileResponse.data.profileChanges?.[0]?.profile ?? null

      if (!profile) {
        MainWindow.instance.webContents.send(
          ElectronAPIEventKeys.DailyQuestRerollNotification,
          response,
        )

        return
      }

      const quests = parseDailyQuests(profile)
      const rerolls =
        profile.stats?.attributes?.quest_manager?.dailyQuestRerolls ?? 0

      const data: DailyQuestsAccountData = {
        accountId: account.accountId,
        available: true,
        rerolls,
        quests,
        founder: isFounder(profile),
      }

      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.DailyQuestRerollNotification,
        {
          accountId: account.accountId,
          success: true,
          errorMessage: null,
          data,
        } as DailyQuestRerollResponse,
      )

      return

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      if (error?.response?.data?.errorMessage) {
        response.errorMessage =
          error.response?.data?.errorMessage ?? 'Unknown Error'
      }
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.DailyQuestRerollNotification,
      response,
    )
  }

  /**
   * Replaces the account's active daily quests listed in `unwanted`
   * (ids like "daily_huskextermination_trap") while it has rerolls left.
   * Returns how many quests were replaced.
   */
  static async replaceUnwanted(account: AccountData, unwanted: Set<string>) {
    let replaced = 0

    if (unwanted.size <= 0) {
      return replaced
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        return replaced
      }

      // A new quest can also be unwanted: try again while rerolls are left
      for (let attempt = 0; attempt < 3; attempt++) {
        const profileResponse = await getQueryProfile({
          accessToken,
          accountId: account.accountId,
        })
        const profile =
          profileResponse.data.profileChanges?.[0]?.profile ?? null

        if (!profile) {
          break
        }

        const rerolls =
          profile.stats?.attributes?.quest_manager?.dailyQuestRerolls ?? 0
        const quest = parseDailyQuests(profile).find((item) =>
          unwanted.has(toDailyQuestKey(item.templateId)),
        )

        if (rerolls <= 0 || !quest) {
          break
        }

        await setFortRerollDailyQuest({
          accessToken,
          accountId: account.accountId,
          questId: quest.questId,
        })

        replaced += 1
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return replaced
  }

  /**
   * Pins (in game) every active daily quest that is not in `unwanted`,
   * and unpins the unwanted ones. Other pinned quests stay pinned.
   */
  static async pinWanted(account: AccountData, unwanted: Set<string>) {
    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        return
      }

      const profileResponse = await getQueryProfile({
        accessToken,
        accountId: account.accountId,
      })
      const profile =
        profileResponse.data.profileChanges?.[0]?.profile ?? null

      if (!profile) {
        return
      }

      const dailies = parseDailyQuests(profile)
      const wantedIds = dailies
        .filter((quest) => !unwanted.has(toDailyQuestKey(quest.templateId)))
        .map((quest) => quest.questId)
      const unwantedIds = new Set(
        dailies
          .filter((quest) => unwanted.has(toDailyQuestKey(quest.templateId)))
          .map((quest) => quest.questId),
      )
      const current =
        profile.stats?.attributes?.client_settings?.pinnedQuestInstances ?? []
      const pinnedQuestIds = [
        ...new Set([
          ...current.filter((questId) => !unwantedIds.has(questId)),
          ...wantedIds,
        ]),
      ]
      const unchanged =
        pinnedQuestIds.length === current.length &&
        pinnedQuestIds.every((questId) => current.includes(questId))

      if (unchanged) {
        return
      }

      await setSetPinnedQuests({
        accessToken,
        accountId: account.accountId,
        pinnedQuestIds,
      })

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  private static async requestAccount(
    account: AccountData,
  ): Promise<DailyQuestsAccountData> {
    const result: DailyQuestsAccountData = {
      accountId: account.accountId,
      available: true,
      rerolls: 0,
      quests: [],
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        result.available = false
        result.errorMessage = 'Unknown Error'

        return result
      }

      const profileResponse = await getQueryProfile({
        accessToken,
        accountId: account.accountId,
      })

      const profile =
        profileResponse.data.profileChanges?.[0]?.profile ?? null

      if (!profile) {
        result.available = false
        result.errorMessage = 'Unknown Error'

        return result
      }

      result.quests = parseDailyQuests(profile)
      result.founder = isFounder(profile)
      result.rerolls =
        profile.stats?.attributes?.quest_manager?.dailyQuestRerolls ?? 0

      return result

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      result.available = false
      result.errorMessage =
        error?.response?.data?.errorMessage ?? 'Unknown Error'
    }

    return result
  }
}

export function isFounder(profile: MCPQueryProfileChanges['profile']) {
  return Object.values(profile?.items ?? {}).some(
    (item) =>
      `${(item as { templateId?: string })?.templateId ?? ''}`.toLowerCase() ===
      'token:receivemtxcurrency',
  )
}

export function toDailyQuestKey(templateId: string) {
  return templateId.replace(/^Quest:/i, '').toLowerCase()
}

function parseDailyQuests(
  profile: MCPQueryProfileChanges['profile'],
): Array<DailyQuest> {
  const items = Object.entries(profile?.items ?? {})
  const quests: Array<DailyQuest> = []

  items.forEach(([id, item]) => {
    if (!isMCPQueryProfileChangesQuest(item)) {
      return
    }

    const templateId = item.templateId ?? ''

    if (!templateId.toLowerCase().startsWith(dailyQuestPrefix)) {
      return
    }

    const attributes = item.attributes as Record<string, unknown>
    const questState = `${attributes.quest_state ?? ''}`

    if (questState.toLowerCase() !== 'active') {
      return
    }

    const progress = parseDailyQuestProgress(attributes)

    quests.push({
      questId: id,
      templateId,
      name: formatQuestName(templateId),
      state: questState,
      progress,
    })
  })

  return quests
}

export function parseDailyQuestProgress(
  attributes: Record<string, unknown>,
): number {
  return Object.entries(attributes)
    .filter(
      ([key, value]) =>
        key.startsWith('completion_') && typeof value === 'number',
    )
    .reduce((accumulator, [, value]) => {
      accumulator += value as number

      return accumulator
    }, 0)
}

export function formatQuestName(templateId: string) {
  const cleaned = templateId
    .replace(/^Quest:/i, '')
    .replace(/^Daily_/i, '')
    .replace(/_/g, ' ')
    .trim()

  if (!cleaned) {
    return templateId
  }

  return toTitleCase(cleaned)
}

// function formatObjectiveLabel(value: string) {
//   const cleaned = value
//     .replace(/^completion_/i, '')
//     .replace(/_/g, ' ')
//     .trim()

//   if (!cleaned) {
//     return value
//   }

//   return toTitleCase(cleaned)
// }

function toTitleCase(value: string) {
  return value
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
