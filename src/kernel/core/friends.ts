import type {
  FriendsBulkAction,
  PlayerAction,
  PlayerActionResult,
  PlayerLookupResult,
  PlayerRelation,
  EpicFriend,
  FriendBlock,
  FriendIncoming,
  FriendOutgoing,
  FriendsSummary,
} from '../../types/services/friends'
import type { AccountData } from '../../types/accounts'

import split from 'just-split'

import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { MainWindow } from '../startup/windows/main'
import { Authentication } from './authentication'

import {
  addFriend,
  blockFriend,
  getFriendsSummary,
  removeFriend,
  unblockFriend,
} from '../../services/endpoints/friends'
import {
  findUserByAccountId,
  findUserByDisplayName,
  findUserByExternalDisplayName,
  queryAccountsByIds,
} from '../../services/endpoints/lookup'

import { getRawDateWithTZ } from '../../lib/dates'
import { localeCompareForSorting } from '../../lib/utils'

export class FriendsManagement {
  static async getSummary(account: AccountData) {
    const notificationKey = ElectronAPIEventKeys.GetFriendsSummaryResponse

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        MainWindow.instance.webContents.send(
          notificationKey,
          account.accountId,
          null
        )

        return
      }

      // const response = preloadedResults
      const response = await getFriendsSummary({
        accessToken,
        accountId: account.accountId,
      })

      const friends = toObject(response.data.friends, 'accountId')
      const incoming = toObject(response.data.incoming, 'accountId')
      const outgoing = toObject(response.data.outgoing, 'accountId')
      const blocklist = toObject(response.data.blocklist, 'accountId')

      await Promise.allSettled([
        queryIds(
          Object.keys(friends),
          accessToken,
          (accountId, displayName) => {
            if (friends[accountId] !== undefined) {
              friends[accountId].displayName = displayName
            }
          }
        ),
        queryIds(
          Object.keys(incoming),
          accessToken,
          (accountId, displayName) => {
            if (incoming[accountId] !== undefined) {
              incoming[accountId].displayName = displayName
            }
          }
        ),
        queryIds(
          Object.keys(outgoing),
          accessToken,
          (accountId, displayName) => {
            if (outgoing[accountId] !== undefined) {
              outgoing[accountId].displayName = displayName
            }
          }
        ),
        queryIds(
          Object.keys(blocklist),
          accessToken,
          (accountId, displayName) => {
            if (blocklist[accountId] !== undefined) {
              blocklist[accountId].displayName = displayName
            }
          }
        ),
      ])

      const results: FriendsSummary = {
        blocklist: sortValues(Object.values(blocklist)),
        friends: sortValues(Object.values(friends)),
        incoming: sortValues(Object.values(incoming)),
        outgoing: sortValues(Object.values(outgoing)),
        suggested: [],
        limitsReached: response.data.limitsReached ?? null,
        settings: response.data.settings ?? null,
      }

      MainWindow.instance.webContents.send(
        notificationKey,
        account.accountId,
        results
      )

      return

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    MainWindow.instance.webContents.send(
      notificationKey,
      account.accountId,
      null
    )
  }

  /**
   * Accept or decline every incoming friend request of an account.
   *
   * The list is read again from Epic first and only accounts that are still
   * incoming requests are touched, so "decline" (DELETE /friends/{id}) can
   * never remove someone who is already a friend.
   */
  static async respondToIncoming(
    account: AccountData,
    action: 'accept' | 'decline'
  ): Promise<{
    total: number
    succeeded: number
    failed: number
    error: string | null
  }> {
    const accessToken = await Authentication.verifyAccessToken(account)

    if (!accessToken) {
      return {
        total: 0,
        succeeded: 0,
        failed: 0,
        error: 'Could not log in to this account.',
      }
    }

    const summary = await getFriendsSummary({
      accessToken,
      accountId: account.accountId,
    })
    const incomingIds = (summary.data.incoming ?? []).map(
      (request) => request.accountId
    )

    let succeeded = 0
    let failed = 0
    let lastError: string | null = null

    // A few at a time: Epic rate-limits the friends service
    for (const chunk of split(incomingIds, 5)) {
      const results = await Promise.allSettled(
        chunk.map((friendId) =>
          action === 'accept'
            ? addFriend({
                accessToken,
                accountId: account.accountId,
                friendId,
              })
            : removeFriend({
                accessToken,
                accountId: account.accountId,
                friendId,
              })
        )
      )

      results.forEach((result) => {
        if (result.status === 'fulfilled') {
          succeeded += 1
        } else {
          failed += 1
          lastError =
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (result.reason as any)?.response?.data?.errorMessage ??
            (result.reason as Error)?.message ??
            'Unknown error'
        }
      })
    }

    console.log(
      `[Friends] ${account.displayName}: ${action} incoming -> ${succeeded} ok, ${failed} failed (of ${incomingIds.length})`
    )

    return {
      total: incomingIds.length,
      succeeded,
      failed,
      error: lastError,
    }
  }

  /**
   * Remove every friend, cancel every outgoing request or unblock every
   * blocked player. Re-reads the summary first and only acts on the ids that
   * are still in that list, a few at a time.
   */
  static async bulkAction(
    account: AccountData,
    action: FriendsBulkAction
  ): Promise<{
    total: number
    succeeded: number
    failed: number
    error: string | null
  }> {
    const accessToken = await Authentication.verifyAccessToken(account)

    if (!accessToken) {
      return {
        total: 0,
        succeeded: 0,
        failed: 0,
        error: 'Could not log in to this account.',
      }
    }

    const summary = await getFriendsSummary({
      accessToken,
      accountId: account.accountId,
    })
    const source =
      action === 'remove-friends'
        ? summary.data.friends
        : action === 'cancel-outgoing'
          ? summary.data.outgoing
          : summary.data.blocklist
    const ids = (source ?? []).map((item) => item.accountId)

    let succeeded = 0
    let failed = 0
    let lastError: string | null = null

    // A few at a time: Epic rate-limits the friends service
    for (const chunk of split(ids, 5)) {
      const results = await Promise.allSettled(
        chunk.map((friendId) =>
          action === 'unblock-all'
            ? unblockFriend({
                accessToken,
                accountId: account.accountId,
                friendId,
              })
            : removeFriend({
                accessToken,
                accountId: account.accountId,
                friendId,
              })
        )
      )

      results.forEach((result) => {
        if (result.status === 'fulfilled') {
          succeeded += 1
        } else {
          failed += 1
          lastError =
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (result.reason as any)?.response?.data?.errorMessage ??
            (result.reason as Error)?.message ??
            'Unknown error'
        }
      })
    }

    console.log(
      `[Friends] ${account.displayName}: ${action} -> ${succeeded} ok, ${failed} failed (of ${ids.length})`
    )

    return { total: ids.length, succeeded, failed, error: lastError }
  }

  /**
   * Find a player by display name (Epic, then PSN / Xbox) or Epic account
   * ID, and say how they relate to `account` right now (read from Epic).
   */
  static async lookupPlayer(
    account: AccountData,
    query: string
  ): Promise<PlayerLookupResult> {
    const value = query.trim()

    if (!value) {
      return { error: 'Type a name or an Epic ID.', player: null, relation: null }
    }

    const accessToken = await Authentication.verifyAccessToken(account)

    if (!accessToken) {
      return {
        error: 'Could not log in to this account.',
        player: null,
        relation: null,
      }
    }

    let found: LookupResultUser | null = null

    try {
      if (/^[0-9a-f]{32}$/i.test(value)) {
        found = (
          await findUserByAccountId({ accessToken, accountId: value })
        ).data
      } else {
        try {
          found = (
            await findUserByDisplayName({
              accessToken,
              displayName: encodeURIComponent(value),
            })
          ).data
        } catch {
          for (const externalAuthType of ['psn', 'xbl'] as const) {
            try {
              const response = await findUserByExternalDisplayName({
                accessToken,
                displayName: encodeURIComponent(value),
                externalAuthType,
              })

              if (response.data[0]) {
                found = response.data[0]
                break
              }
            } catch {
              //
            }
          }
        }
      }
    } catch {
      found = null
    }

    if (!found?.id && /^[0-9a-f]{32}$/i.test(value)) {
      // Epic no longer resolves this account (deleted / banned), but it can
      // still be in the friends, requests or blocklist: show it from there
      // so it can be removed, cancelled or unblocked.
      try {
        const relation = await getRelation(account, accessToken, value)

        if (relation.status !== 'none' && relation.status !== 'self') {
          return {
            error: null,
            player: { accountId: value, displayName: null, platforms: [] },
            relation,
          }
        }
      } catch {
        //
      }
    }

    if (!found?.id) {
      return { error: `No player found for "${value}".`, player: null, relation: null }
    }

    const platforms = Object.entries(found.externalAuths ?? {})
      .map(([type, auth]) => ({
        type,
        name: (auth as { externalDisplayName?: string })?.externalDisplayName ?? '',
      }))
      .filter((item) => item.name)

    let relation: PlayerRelation | null

    try {
      relation = await getRelation(account, accessToken, found.id)
    } catch {
      relation = null
    }

    return {
      error: relation ? null : 'Could not read the friends list from Epic.',
      player: {
        accountId: found.id,
        displayName: found.displayName ?? null,
        platforms,
      },
      relation,
    }
  }

  /**
   * One friend action on one player. The relation is read from Epic first
   * and the action only runs when it makes sense for it (e.g. "remove" only
   * when they really are a friend), so a stale screen can't do damage.
   */
  static async playerAction(
    account: AccountData,
    friendId: string,
    action: PlayerAction
  ): Promise<PlayerActionResult> {
    const accessToken = await Authentication.verifyAccessToken(account)

    if (!accessToken) {
      return { ok: false, error: 'Could not log in to this account.', relation: null }
    }

    const params = { accessToken, accountId: account.accountId, friendId }

    try {
      const before = await getRelation(account, accessToken, friendId)
      const allowed: Record<PlayerAction, Array<PlayerRelation['status']>> = {
        add: ['none'],
        accept: ['incoming'],
        decline: ['incoming'],
        cancel: ['outgoing'],
        remove: ['friend'],
        block: ['none', 'friend', 'incoming', 'outgoing'],
        unblock: ['blocked'],
      }

      if (!allowed[action].includes(before.status)) {
        return {
          ok: false,
          error: `Nothing done: the status changed (now "${before.status}"). Look again.`,
          relation: before,
        }
      }

      if (action === 'add' || action === 'accept') {
        await addFriend(params)
      } else if (action === 'block') {
        await blockFriend(params)
      } else if (action === 'unblock') {
        await unblockFriend(params)
      } else {
        // decline / cancel / remove are the same DELETE on Epic
        await removeFriend(params)
      }

      console.log(
        `[Friends] ${account.displayName}: ${action} ${friendId} (was ${before.status})`
      )

      return {
        ok: true,
        error: null,
        relation: await getRelation(account, accessToken, friendId),
      }
    } catch (error) {
      return {
        ok: false,
        error:
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (error as any)?.response?.data?.errorMessage ??
          (error as Error)?.message ??
          'Unknown error',
        relation: null,
      }
    }
  }

  static async blockFriends(
    account: AccountData,
    blocklist: Array<EpicFriend | FriendIncoming | FriendOutgoing>,
    origin?: 'incoming' | 'outgoing'
  ) {
    const notificationKey = ElectronAPIEventKeys.BlockFriendsResponse

    FriendsManagement.checkAccessToken(
      account,
      notificationKey,
      async () => {
        MainWindow.instance.webContents.send(
          notificationKey,
          account,
          blocklist.map((friend) => {
            return {
              accountId: friend.accountId,
              created: getRawDateWithTZ().toISOString(),
              displayName: friend.displayName,
            } as FriendBlock
          }),
          origin
        )
      }
    )
  }

  static async unblock(
    account: AccountData,
    unblocklist: 'full' | Array<FriendBlock>
  ) {
    const notificationKey = ElectronAPIEventKeys.UnblockFriendsResponse

    FriendsManagement.checkAccessToken(
      account,
      notificationKey,
      async () => {
        MainWindow.instance.webContents.send(
          notificationKey,
          account,
          unblocklist
        )
      }
    )
  }

  static async addFriends(
    account: AccountData,
    friends: Array<EpicFriend>,
    context?: 'incoming'
  ) {
    const notificationKey = ElectronAPIEventKeys.AddFriendsResponse

    FriendsManagement.checkAccessToken(
      account,
      notificationKey,
      async () => {
        MainWindow.instance.webContents.send(
          notificationKey,
          account,
          friends,
          context
        )
      }
    )
  }

  static async removeFriends(
    account: AccountData,
    friends: 'full' | Array<EpicFriend>,
    context?: 'incoming' | 'outgoing'
  ) {
    const notificationKey = ElectronAPIEventKeys.RemoveFriendsResponse

    FriendsManagement.checkAccessToken(
      account,
      notificationKey,
      async () => {
        MainWindow.instance.webContents.send(
          notificationKey,
          account,
          friends,
          context
        )
      }
    )
  }

  private static async checkAccessToken(
    account: AccountData,
    notificationKey: ElectronAPIEventKeys,
    callback: (accessToken: string) => Promise<void>
  ) {
    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        MainWindow.instance.webContents.send(notificationKey, account, [])

        return
      }

      await callback(accessToken)

      return
    } catch {
      //
    }

    MainWindow.instance.webContents.send(notificationKey, account, [])

    return
  }
}

const toObject = <Data extends Record<string, unknown>>(
  data: Array<Data>,
  key: keyof Data
) =>
  data.reduce(
    (accumulator, current) => {
      if (
        typeof current[key] === 'string' &&
        current[key].trim().length > 0
      ) {
        accumulator[current[key]] = {
          ...current,
          displayName: current[key],
        }
      }

      return accumulator
    },
    {} as Record<string, Data>
  )
const queryIds = async (
  ids: Array<string>,
  accessToken: string,
  callback: (accoundId: string, displayName: string) => void
) => {
  const queryFriends = await Promise.allSettled(
    split(ids, 100).map((ids) =>
      queryAccountsByIds({
        accessToken,
        ids,
      })
    )
  )

  queryFriends.map((response) => {
    if (response.status === 'fulfilled') {
      response.value.data.forEach((item) => {
        const displayName =
          item.displayName ??
          item.externalAuths?.xbl?.externalDisplayName ??
          item.externalAuths?.psn?.externalDisplayName ??
          item.id

        callback?.(item.id, displayName)
      })
    }
  })
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sortValues = <Data>(data: Array<Record<string, any>>): Data =>
  data.toSorted((itemA, itemB) =>
    localeCompareForSorting(itemA.displayName!, itemB.displayName!)
  ) as Data

type LookupResultUser = {
  id: string
  displayName?: string
  externalAuths?: Record<string, unknown>
}

async function getRelation(
  account: AccountData,
  accessToken: string,
  friendId: string
): Promise<PlayerRelation> {
  const empty: PlayerRelation = {
    status: 'none',
    created: null,
    alias: null,
    note: null,
    mutual: null,
    favorite: null,
  }

  if (friendId === account.accountId) {
    return { ...empty, status: 'self' }
  }

  const { data } = await getFriendsSummary({
    accessToken,
    accountId: account.accountId,
  })

  const friend = data.friends?.find((item) => item.accountId === friendId)

  if (friend) {
    return {
      status: 'friend',
      created: friend.created ?? null,
      alias: friend.alias || null,
      note: friend.note || null,
      mutual: friend.mutual ?? null,
      favorite: friend.favorite ?? null,
    }
  }

  const blocked = data.blocklist?.find((item) => item.accountId === friendId)

  if (blocked) {
    return { ...empty, status: 'blocked', created: blocked.created ?? null }
  }

  const incoming = data.incoming?.find((item) => item.accountId === friendId)

  if (incoming) {
    return {
      ...empty,
      status: 'incoming',
      created: incoming.created ?? null,
      mutual: incoming.mutual ?? null,
    }
  }

  const outgoing = data.outgoing?.find((item) => item.accountId === friendId)

  if (outgoing) {
    return {
      ...empty,
      status: 'outgoing',
      created: outgoing.created ?? null,
      mutual: outgoing.mutual ?? null,
    }
  }

  return empty
}
