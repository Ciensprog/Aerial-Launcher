import type { AccountData } from '../../types/accounts'

import { Authentication } from './authentication'

import {
  getQueryProfileAthena,
  removeGiftBox,
} from '../../services/endpoints/mcp'

const XP_ITEM_TYPE = 'accountresource:athenaseasonalxp'

/**
 * Battle Royale shows a "rewards" screen for every gift box left in the
 * athena profile, on any platform, until the game removes it. Gift boxes
 * that only carry Battle Royale XP (the STW accolade transfer, quest XP)
 * are just that notice: the XP is already granted. Removing them skips the
 * screen. Gift boxes with cosmetics or anything else are left alone.
 */
export class BrXpGiftBoxes {
  static async clear(account: AccountData): Promise<number> {
    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        return 0
      }

      const response = await getQueryProfileAthena({
        accessToken,
        accountId: account.accountId,
      })
      const items = response.data.profileChanges?.[0]?.profile?.items ?? {}

      const giftBoxItemIds = Object.entries(items)
        .filter(([, item]) => {
          if (!item.templateId?.toLowerCase().startsWith('giftbox:')) {
            return false
          }

          const lootList = item.attributes?.lootList ?? []

          return (
            lootList.length > 0 &&
            lootList.every(
              (loot) => loot.itemType?.toLowerCase() === XP_ITEM_TYPE,
            )
          )
        })
        .map(([itemId]) => itemId)

      if (giftBoxItemIds.length === 0) {
        return 0
      }

      await removeGiftBox({
        accessToken,
        accountId: account.accountId,
        giftBoxItemIds,
      })

      return giftBoxItemIds.length
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return 0
    }
  }
}
