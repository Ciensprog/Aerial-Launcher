import type { AccountData } from '../../types/accounts'

import { AccountsManager } from '../startup/accounts'
import { Authentication } from './authentication'

import {
  getQueryProfile,
  getQueryProfileAthena,
} from '../../services/endpoints/mcp'

export const XP_TRACKER_LIMITS = {
  br: 4_000_000,
  creative: 4_000_000,
  stw: 3_200_000,
} as const

export const XP_TRACKER_RESET_HOURS_UTC = {
  br: 13,
  creative: 13,
  stw: 14,
} as const

export type XpTrackerAccount = {
  accountId: string
  available: boolean
  seasonLevel: number | null
  hasCrewXpBoost: boolean
  brXp: number
  creativeXp: number
  stwXp: number
  checkedAt: number
  errorMessage: string | null
}

const CONCURRENCY = 5

function getLastResetTimeMs(dayOfWeek: number, hourUTC: number): number {
  const now = new Date()
  const target = new Date(now)
  target.setUTCHours(hourUTC, 0, 0, 0)

  let daysUntil = dayOfWeek - now.getUTCDay()
  if (daysUntil < 0) {
    daysUntil += 7
  } else if (daysUntil === 0 && target <= now) {
    daysUntil = 7
  }

  target.setUTCDate(target.getUTCDate() + daysUntil - 7)
  return target.getTime()
}

export class XpTracker {
  static async check(
    accountIds: Array<string>,
  ): Promise<Array<XpTrackerAccount>> {
    const accounts = accountIds
      .map((accountId) => AccountsManager.getAccountById(accountId))
      .filter((account): account is AccountData => !!account)
    const results: Array<XpTrackerAccount> = []
    let index = 0

    const worker = async () => {
      while (index < accounts.length) {
        const account = accounts[index++]
        if (account) {
          results.push(await XpTracker.checkAccount(account))
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, accounts.length) }, worker),
    )

    return results
  }

  static async checkAccount(account: AccountData): Promise<XpTrackerAccount> {
    const result: XpTrackerAccount = {
      accountId: account.accountId,
      available: false,
      seasonLevel: null,
      hasCrewXpBoost: false,
      brXp: 0,
      creativeXp: 0,
      stwXp: 0,
      checkedAt: Date.now(),
      errorMessage: null,
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)
      if (!accessToken) {
        result.errorMessage = 'Could not authenticate'
        return result
      }

      const [athenaRes, campaignRes] = await Promise.all([
        getQueryProfileAthena({
          accessToken,
          accountId: account.accountId,
        }),
        getQueryProfile({
          accessToken,
          accountId: account.accountId,
        }).catch(() => null),
      ])

      const athenaProfile = athenaRes.data.profileChanges?.[0]?.profile as
        | {
            items?: Record<
              string,
              {
                templateId?: string
                attributes?: { expiry_time?: string }
              }
            >
            stats?: {
              attributes?: {
                level?: number
                playtime_xp?: { currentWeekXp?: number }
                creative_dynamic_xp?: { currentWeekXp?: number }
              }
            }
          }
        | undefined

      const athenaStats = athenaProfile?.stats?.attributes
      if (typeof athenaStats?.level === 'number') {
        result.seasonLevel = athenaStats.level
      }
      result.brXp = athenaStats?.playtime_xp?.currentWeekXp ?? 0
      result.creativeXp = athenaStats?.creative_dynamic_xp?.currentWeekXp ?? 0

      if (athenaProfile?.items) {
        for (const item of Object.values(athenaProfile.items)) {
          if (
            (item.templateId ?? '').toLowerCase() === 'xpbooster:xpbooster_crew'
          ) {
            const expiry = item.attributes?.expiry_time
            const expiryMs = expiry ? Date.parse(expiry) : Number.NaN
            if (
              !expiry ||
              expiry === 'max' ||
              Number.isNaN(expiryMs) ||
              expiryMs > Date.now()
            ) {
              result.hasCrewXpBoost = true
            }
            break
          }
        }
      }

      const campaignProfile = campaignRes?.data.profileChanges?.[0]?.profile
      if (campaignProfile?.items) {
        const lastStwResetMs = getLastResetTimeMs(
          2,
          XP_TRACKER_RESET_HOURS_UTC.stw,
        )

        for (const item of Object.values(campaignProfile.items)) {
          if (item.templateId === 'Token:stw_accolade_tracker') {
            const attrs = item.attributes as {
              weekly_xp?: number
              last_update?: string
            }
            const lastUpdateMs = attrs?.last_update
              ? Date.parse(attrs.last_update)
              : Number.NaN
            const isStale =
              !Number.isNaN(lastUpdateMs) && lastUpdateMs < lastStwResetMs
            result.stwXp = isStale ? 0 : (attrs?.weekly_xp ?? 0)
            break
          }
        }
      }

      result.available = true
      result.checkedAt = Date.now()
    } catch (error) {
      const response = (
        error as { response?: { data?: { errorMessage?: string } } }
      )?.response?.data
      result.errorMessage =
        response?.errorMessage ?? (error as Error)?.message ?? 'Request failed'
    }

    return result
  }
}
