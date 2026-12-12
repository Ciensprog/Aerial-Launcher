import type { AccountData } from '../../types/accounts'

import { AccountsManager } from '../startup/accounts'
import { Authentication } from './authentication'
import {
  formatQuestName,
  isFounder,
  parseDailyQuestProgress,
} from './mcp/daily-quests'

import { getQueryProfile } from '../../services/endpoints/mcp'

export type VBucksGrindQuest = {
  questId: string
  templateId: string
  name: string
  /**
   * active = still to do; claimed = completed today
   */
  state: 'active' | 'claimed'
  progress: number
}

export type VBucksGrindAccount = {
  accountId: string
  available: boolean
  founder: boolean
  quests: Array<VBucksGrindQuest>
  /**
   * missionAlertGuid of every alert this account already claimed
   */
  claimedAlertIds: Array<string>
  checkedAt: number
  errorMessage: string | null
}

const CONCURRENCY = 4

/**
 * Start of the current STW day (daily reset is 00:00 UTC)
 */
function startOfUtcDay(now = new Date()) {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

/**
 * One campaign profile request per account gives both the daily quests
 * and the mission alerts it already claimed.
 */
export class VBucksGrind {
  static async check(
    accountIds: Array<string>,
  ): Promise<Array<VBucksGrindAccount>> {
    const accounts = accountIds
      .map((accountId) => AccountsManager.getAccountById(accountId))
      .filter((account): account is AccountData => !!account)
    const results: Array<VBucksGrindAccount> = []
    let index = 0

    const worker = async () => {
      while (index < accounts.length) {
        const account = accounts[index++]

        if (account) {
          results.push(await VBucksGrind.checkAccount(account))
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, accounts.length) }, worker),
    )

    return results
  }

  static async checkAccount(account: AccountData): Promise<VBucksGrindAccount> {
    const result: VBucksGrindAccount = {
      accountId: account.accountId,
      available: false,
      founder: false,
      quests: [],
      claimedAlertIds: [],
      checkedAt: Date.now(),
      errorMessage: null,
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        result.errorMessage = 'Could not log in to this account'

        return result
      }

      const response = await getQueryProfile({
        accessToken,
        accountId: account.accountId,
      })
      const profile = response.data.profileChanges?.[0]?.profile ?? null

      if (!profile) {
        result.errorMessage = 'Profile not available'

        return result
      }

      const dayStart = startOfUtcDay()

      Object.entries(profile.items ?? {}).forEach(([questId, item]) => {
        const templateId = `${(item as { templateId?: string })?.templateId ?? ''}`

        if (!templateId.toLowerCase().startsWith('quest:daily_')) {
          return
        }

        const attributes =
          ((item as { attributes?: Record<string, unknown> })?.attributes ??
            {}) as Record<string, unknown>
        const questState = `${attributes.quest_state ?? ''}`.toLowerCase()

        if (questState === 'active') {
          result.quests.push({
            questId,
            templateId,
            name: formatQuestName(templateId),
            state: 'active',
            progress: parseDailyQuestProgress(attributes),
          })

          return
        }

        if (questState === 'claimed') {
          const changedAt = Date.parse(
            `${attributes.last_state_change_time ?? ''}`,
          )

          // Only the ones completed in the current STW day
          if (Number.isFinite(changedAt) && changedAt >= dayStart) {
            result.quests.push({
              questId,
              templateId,
              name: formatQuestName(templateId),
              state: 'claimed',
              progress: parseDailyQuestProgress(attributes),
            })
          }
        }
      })

      const record = (
        profile.stats?.attributes as {
          mission_alert_redemption_record?: {
            claimData?: Array<{ missionAlertId?: string }>
          }
        }
      )?.mission_alert_redemption_record

      result.claimedAlertIds = (record?.claimData ?? [])
        .map((claim) => claim.missionAlertId ?? '')
        .filter(Boolean)
      result.founder = isFounder(profile)
      result.available = true
    } catch (error) {
      result.errorMessage =
        (error as { response?: { data?: { errorMessage?: string } } })
          ?.response?.data?.errorMessage ??
        (error as Error)?.message ??
        'Unknown error'
    }

    return result
  }
}
