import type { PartyData } from '../../types/services/party'
import type { AccountData, AccountDataList } from '../../types/accounts'
import type { FriendRecord, InviteTagsRecord } from '../../types/friends'
import type {
  AddNewFriendNotification,
  InviteNotification,
} from '../../types/party'

import { shell } from 'electron'

import { PartyRole } from '../../config/constants/fortnite/party'
import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { MainWindow } from '../startup/windows/main'
import { AccountsManager } from '../startup/accounts'
import { Automation } from '../startup/automation'
import { DataDirectory } from '../startup/data-directory'
import { HelperManager } from '../startup/helper'
import { Authentication } from './authentication'
import { ClaimRewards } from './claim-rewards'
import { EpicParty, rememberBuildId } from './epic-party'
import { LookupManager } from './lookup'

import { addFriend, getFriend } from '../../services/endpoints/friends'
import {
  fetchParty,
  invite,
  kick,
  removeInvite,
  removePing,
  sendPing,
} from '../../services/endpoints/party'

import { localeCompareForSorting } from '../../lib/utils'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Short pause between kicking the members and the leader's own exit, so the
 * members' clients process their kick while the leader is still the lead.
 */
const LEADER_EXIT_DELAY_MS = 750

/**
 * How long a party handled by Auto-Kick stays "taken": long enough to cover
 * the other accounts' polls and their exits through the helper queue.
 */
const KICK_DEDUPE_WINDOW_MS = 120_000

export class Party {
  private static _kickHandledUntil = new Map<string, number>()

  static async kickPartyMembersBulk(
    selectedAccounts: AccountDataList,
    accounts: AccountDataList,
    claimState: boolean,
  ) {
    const handledAccountIds = new Set<string>()
    let total = 0

    for (const selectedAccount of selectedAccounts) {
      if (handledAccountIds.has(selectedAccount.accountId)) {
        continue
      }

      total += await Party.kickPartyMembers(
        selectedAccount,
        accounts,
        claimState,
        {
          force: true,
          silent: true,
          handledAccountIds,
        },
      )
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.PartyKickActionNotification,
      total,
    )
  }

  static async kickPartyMembers(
    selectedAccount: AccountData,
    accounts: AccountDataList,
    claimState: boolean,
    config?: Partial<{
      force: boolean
      useGlobalNotification: boolean
      silent: boolean
      handledAccountIds: Set<string>
      /**
       * Auto-Kick: several registered accounts in the same mission detect
       * the end at the same time and all call this. Only the first call
       * per party does the work; the rest are skipped.
       */
      dedupe: boolean
    }>,
  ): Promise<number> {
    const kickNotification = config?.useGlobalNotification
      ? ElectronAPIEventKeys.PartyKickActionGlobalNotification
      : ElectronAPIEventKeys.PartyKickActionNotification

    try {
      const accessToken =
        await Authentication.verifyAccessToken(selectedAccount)

      if (!accessToken) {
        if (!config?.silent) {
          MainWindow.instance.webContents.send(kickNotification, 0)
        }
        return 0
      }

      const result = await fetchParty({
        accessToken,
        accountId: selectedAccount.accountId,
      })
      const party = result.data.current?.[0]

      if (party) {
        const members = party.members
        const memberListId = members.map(({ account_id }) => account_id)

        rememberBuildId(party)

        if (config?.handledAccountIds) {
          config.handledAccountIds.add(selectedAccount.accountId)
          for (const accountId of memberListId) {
            config.handledAccountIds.add(accountId)
          }
        }

        if (config?.dedupe) {
          const now = Date.now()
          const alreadyHandled = [selectedAccount.accountId, ...memberListId]
            .some((accountId) => (Party._kickHandledUntil.get(accountId) ?? 0) > now)

          if (alreadyHandled) {
            console.log(
              `[Party][Kick] ${selectedAccount.displayName}: party already being handled by another Auto-Kick account; skipping.`,
            )
            return 0
          }

          // Check-and-mark happens in the same tick (no await in between),
          // so two accounts of the same party can never both pass
          const until = now + KICK_DEDUPE_WINDOW_MS

          for (const accountId of [selectedAccount.accountId, ...memberListId]) {
            Party._kickHandledUntil.set(accountId, until)
          }
        }

        const filteredMyAccountsInParty = accounts.filter((account) =>
          memberListId.includes(account.accountId),
        )
        const filteredMyAccountIdsInParty = filteredMyAccountsInParty.map(
          ({ accountId }) => accountId,
        )

        const filteredMyAccounts = members.filter((member) =>
          filteredMyAccountIdsInParty.includes(member.account_id),
        )
        const leader = filteredMyAccounts.find(
          (member) => member.role === PartyRole.CAPTAIN,
        )

        let total = 0

        const membersWithAutoClaim = memberListId.filter((accountId) => {
          const automationAccount = Automation.getAccountById(accountId)

          if (automationAccount) {
            return automationAccount.actions.claim
          }

          return false
        })

        if (leader) {
          const accountLeader = filteredMyAccountsInParty.find(
            ({ accountId }) => accountId === leader.account_id,
          )!
          const membersToKick = members.filter(
            (member) => member.account_id !== leader.account_id,
          )

          if (membersToKick.length === 0) {
            const soloKicked = await HelperManager.kickSolo(
              accountLeader,
              party,
            )
            if (soloKicked) {
              total += 1
            }
          } else {
            const leaderToken =
              accountLeader.accountId === selectedAccount.accountId
                ? accessToken
                : await Authentication.verifyAccessToken(accountLeader)

            if (leaderToken) {
              // Phase 1: kick every other member (legacy, in parallel)
              const kickStatuses = await Promise.allSettled(
                membersToKick.map(({ account_id }) =>
                  Party.kickMemberLegacy({
                    accessToken: leaderToken,
                    partyId: party.id,
                    accountIdToKick: account_id,
                    actorDisplayName: accountLeader.displayName,
                  }),
                ),
              )

              kickStatuses.forEach((item) => {
                if (item.status === 'fulfilled' && item.value === true) {
                  total += 1
                }
              })

              // Phase 2: the leader leaves the mission the same way as a
              // solo player (force-join into the helper party, then kicked).
              // Leaving its own party is not enough to exit the mission and
              // was the slow part.
              await delay(LEADER_EXIT_DELAY_MS)

              const leaderExited = await HelperManager.kickSolo(
                accountLeader,
                party,
              )

              if (leaderExited) {
                total += 1
              } else {
                // Fallback (no helper / helper failed): old behaviour
                const leaderLegacyKicked = await Party.kickMemberLegacy({
                  accessToken: leaderToken,
                  partyId: party.id,
                  accountIdToKick: accountLeader.accountId,
                  actorDisplayName: accountLeader.displayName,
                })

                if (leaderLegacyKicked) {
                  total += 1
                }

                await delay(1_500)

                await EpicParty.leaveOrKick({
                  account: accountLeader,
                  legacyAccessToken: leaderToken,
                  party,
                  targetAccountId: accountLeader.accountId,
                }).catch(() => false)
              }
            }
          }
        } else if (filteredMyAccountsInParty.length > 0) {
          // The leader is not one of our accounts, so nobody can kick the
          // party. Each of our accounts leaves the mission on its own via
          // the helper (queued, one after another). From Auto-Kick only the
          // accounts with Auto-Kick on are pulled out; the button pulls the
          // selected account only.
          const accountsToExit = config?.dedupe
            ? filteredMyAccountsInParty.filter(
                ({ accountId }) =>
                  accountId === selectedAccount.accountId ||
                  Automation.getAccountById(accountId)?.actions.kick,
              )
            : filteredMyAccountsInParty.filter(
                ({ accountId }) => accountId === selectedAccount.accountId,
              )

          for (const account of accountsToExit) {
            const exited = await HelperManager.kickSolo(account, party)

            if (exited) {
              total += 1
            }
          }
        }

        if (claimState) {
          const filteredMyAccountsInPartyToClaimRewards = config?.force
            ? filteredMyAccountsInParty
            : filteredMyAccountsInParty.filter(
                (account) =>
                  selectedAccount.accountId === account.accountId ||
                  !membersWithAutoClaim.includes(account.accountId),
              )

          ClaimRewards.core(filteredMyAccountsInPartyToClaimRewards).then(
            (response) => {
              if (response) {
                MainWindow.instance.webContents.send(
                  config?.useGlobalNotification
                    ? ElectronAPIEventKeys.ClaimRewardsClientGlobalSyncNotification
                    : ElectronAPIEventKeys.ClaimRewardsClientNotification,
                  response,
                )
              }
            },
          )
        }

        if (!config?.silent) {
          MainWindow.instance.webContents.send(kickNotification, total)
        }

        return total
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        `[Party][Kick] Unexpected error for ${selectedAccount.displayName}:`,
        error?.response?.data ?? error?.message ?? error,
      )
    }

    if (!config?.silent) {
      MainWindow.instance.webContents.send(kickNotification, 0)
    }
    return 0
  }

  static async leaveParty(
    selectedAccounts: AccountDataList,
    _accounts: AccountDataList,
    claimState: boolean,
    requestInvite = false,
  ) {
    let total = 0

    for (const account of selectedAccounts) {
      try {
        const accessToken = await Authentication.verifyAccessToken(account)

        if (!accessToken) {
          continue
        }

        const result = await fetchParty({
          accessToken,
          accountId: account.accountId,
        })
        const party = result.data.current?.[0]

        if (!party) {
          continue
        }

        if (requestInvite) {
          const soloKicked = await HelperManager.kickSolo(account, party)

          if (soloKicked) {
            total += 1
          }
        } else {
          const leftDirectly = await Party.kickMember(
            {
              account,
              party,
              accountIdToKick: account.accountId,
            },
            true,
          )

          if (leftDirectly) {
            total += 1
          }
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (error: any) {
        console.error(
          `[Party][Leave] Failed for ${account.displayName}:`,
          error?.response?.data ?? error?.message ?? error,
        )
      }
    }

    if (claimState) {
      ClaimRewards.core(selectedAccounts).then((response) => {
        if (response) {
          MainWindow.instance.webContents.send(
            ElectronAPIEventKeys.ClaimRewardsClientNotification,
            response,
          )
        }
      })
    }

    MainWindow.instance.webContents.send(
      requestInvite
        ? ElectronAPIEventKeys.PartyLeaveMissionActionNotification
        : ElectronAPIEventKeys.PartyLeaveActionNotification,
      total,
    )
  }

  static async loadFriends() {
    try {
      const fileJson = await DataDirectory.getFriendsFile()
      const orderedData = Object.entries(fileJson.friends)
        .toSorted(([, itemA], [, itemB]) =>
          localeCompareForSorting(itemA.displayName, itemB.displayName),
        )
        .reduce((accumulator, [accountId, data]) => {
          accumulator[accountId] = data

          return accumulator
        }, {} as FriendRecord)

      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.PartyLoadFriendsNotification,
        orderedData,
      )

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  static async addNewFriend(account: AccountData, displayName: string) {
    const cleanDisplayName = displayName.trim()
    const defaultResponse: AddNewFriendNotification = {
      displayName: cleanDisplayName || displayName,
      data: null,
      errorMessage: null,
      success: false,
    }
    const sendResponse = () => {
      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.PartyAddNewFriendActionNotification,
        defaultResponse,
      )
    }

    if (!cleanDisplayName) {
      sendResponse()
      return
    }

    try {
      // 1) Resolve immediately if the account is already registered in the launcher
      const normalizedQuery = cleanDisplayName.toLowerCase()
      const matchedRegistered = [
        ...AccountsManager.getAccounts().values(),
      ].find(
        (acc) =>
          acc.displayName.trim().toLowerCase() === normalizedQuery ||
          acc.accountId.trim().toLowerCase() === normalizedQuery ||
          (acc.customDisplayName?.trim().toLowerCase() ?? '') ===
            normalizedQuery,
      )

      let resolvedId: string | null = matchedRegistered?.accountId ?? null
      let resolvedDisplayName: string | null =
        matchedRegistered?.displayName ?? null

      // 2) Otherwise look up via Epic account lookup service
      if (!resolvedId || !resolvedDisplayName) {
        const response = await LookupManager.searchUserByDisplayName({
          account,
          displayName: cleanDisplayName,
        })

        if (response.success) {
          resolvedId = response.data.id
          resolvedDisplayName =
            response.data.displayName ??
            response.data.externalAuths?.xbl?.externalDisplayName ??
            response.data.externalAuths?.psn?.externalDisplayName ??
            null
        } else {
          console.warn(
            `[Party][AddNewFriend] Lookup failed for "${cleanDisplayName}":`,
            response,
          )
          defaultResponse.errorMessage = response.errorMessage ?? null
          sendResponse()
          return
        }
      }

      if (!resolvedDisplayName) {
        // Console-only accounts have no Epic display name
        resolvedDisplayName = resolvedId
      }

      const fileJson = await DataDirectory.getFriendsFile()
      const existing = fileJson.friends[resolvedId]
      const newData: FriendRecord = {
        ...fileJson.friends,
        [resolvedId]: {
          accountId: resolvedId,
          displayName: resolvedDisplayName,
          nickname: existing?.nickname ?? '',
          tags: existing?.tags ?? [],
          invitations: existing?.invitations ?? 0,
        },
      }
      const orderedData = Object.entries(newData)
        .toSorted(([, itemA], [, itemB]) =>
          localeCompareForSorting(itemA.displayName, itemB.displayName),
        )
        .reduce((accumulator, [accountId, data]) => {
          accumulator[accountId] = data

          return accumulator
        }, {} as FriendRecord)

      await DataDirectory.updateFriendsFile(orderedData)
      await Party.loadFriends()

      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.PartyAddNewFriendActionNotification,
        {
          data: {
            accountId: resolvedId,
            displayName: resolvedDisplayName,
          },
          displayName: resolvedDisplayName,
          errorMessage: null,
          success: true,
        } as AddNewFriendNotification,
      )

      return
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        `[Party][AddNewFriend] Unexpected error adding "${cleanDisplayName}":`,
        error?.response?.data ?? error?.message ?? error,
      )
      defaultResponse.errorMessage =
        error?.response?.data?.errorMessage ?? error?.message ?? null
    }

    sendResponse()
  }

  static async invite(account: AccountData, accountIds: Array<string>) {
    const defaultResponse: Array<InviteNotification> = []

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        MainWindow.instance.webContents.send(
          ElectronAPIEventKeys.PartyInviteActionNotification,
          defaultResponse,
        )

        return
      }

      const partyResponse = await fetchParty({
        accessToken,
        accountId: account.accountId,
      })
      const party = partyResponse.data.current?.[0]
      const isOpenParty = party?.config?.joinability === 'OPEN'

      if (party) {
        const buildId = party.meta?.['urn:epic:cfg:build-id_s'] ?? '1:3:'

        const response = await Promise.allSettled(
          accountIds.map(async (accountId) => {
            try {
              await getFriend({
                accessToken,
                accountId: account.accountId,
                friendId: accountId,
              })

              const epicInvited = await EpicParty.invite({
                account,
                legacyAccessToken: accessToken,
                party,
                friendAccountId: accountId,
              })

              if (epicInvited) {
                return {
                  accountId,
                  type: 'invite',
                } as const
              }

              if (isOpenParty) {
                try {
                  await sendPing({
                    accessToken,
                    accountId: account.accountId,
                    friendAccountId: accountId,
                    buildId,
                    displayName: account.displayName,
                  })

                  return {
                    accountId,
                    type: 'invite',
                  } as const
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                } catch (error: any) {
                  if (
                    error?.response?.data?.errorCode ===
                    'errors.com.epicgames.social.party.ping_already_exists'
                  ) {
                    const freshToken =
                      await Authentication.verifyAccessToken(account)

                    if (!freshToken) {
                      return null
                    }

                    await removePing({
                      accessToken: freshToken,
                      accountId: account.accountId,
                      friendAccountId: accountId,
                    }).catch(() => {})

                    try {
                      await sendPing({
                        accessToken: freshToken,
                        accountId: account.accountId,
                        friendAccountId: accountId,
                        buildId,
                        displayName: account.displayName,
                      })

                      return {
                        accountId,
                        type: 'invite',
                      } as const
                      // eslint-disable-next-line @typescript-eslint/no-unused-vars
                    } catch (retryErr) {
                      //
                    }
                  }
                }
              } else {
                try {
                  await invite({
                    accessToken,
                    friendAccountId: accountId,
                    partyId: party.id,
                    buildId,
                    displayName: account.displayName,
                  })

                  return {
                    accountId,
                    type: 'invite',
                  } as const
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                } catch (error: any) {
                  if (
                    error?.response?.data?.errorCode ===
                    'errors.com.epicgames.social.party.invite_already_exists'
                  ) {
                    const freshToken =
                      await Authentication.verifyAccessToken(account)

                    if (!freshToken) {
                      return null
                    }

                    await removeInvite({
                      accessToken: freshToken,
                      friendAccountId: accountId,
                      partyId: party.id,
                    }).catch(() => {})

                    try {
                      await invite({
                        accessToken: freshToken,
                        friendAccountId: accountId,
                        partyId: party.id,
                        buildId,
                        displayName: account.displayName,
                      })

                      return {
                        accountId,
                        type: 'invite',
                      } as const
                      // eslint-disable-next-line @typescript-eslint/no-unused-vars
                    } catch (retryErr) {
                      //
                    }
                  }
                }
              }
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } catch (error: any) {
              if (
                error?.response?.data?.errorCode ===
                'errors.com.epicgames.friends.friendship_not_found'
              ) {
                const freshToken =
                  await Authentication.verifyAccessToken(account)

                if (!freshToken) {
                  return null
                }

                try {
                  await addFriend({
                    accessToken: freshToken,
                    accountId: account.accountId,
                    friendId: accountId,
                  })

                  return {
                    accountId,
                    type: 'friend-request',
                  } as const
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                } catch (addErr) {
                  //
                }
              }
            }

            return null
          }),
        )

        const accountIdsToIncrease: Array<string> = []

        response.forEach((item) => {
          if (item.status === 'fulfilled' && item.value !== null) {
            defaultResponse.push(item.value)

            if (item.value.type === 'invite') {
              accountIdsToIncrease.push(item.value.accountId)
            }
          }
        })

        if (accountIdsToIncrease.length > 0) {
          const data = await DataDirectory.getFriendsFile()

          accountIdsToIncrease.forEach((accountId) => {
            if (data.friends[accountId]) {
              data.friends[accountId].invitations++
            }
          })

          await DataDirectory.updateFriendsFile(data.friends)
          await Party.loadFriends()
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        `[Party][Invite] Unexpected error for ${account.displayName}:`,
        error?.response?.data ?? error?.message ?? error,
      )
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.PartyInviteActionNotification,
      defaultResponse,
    )
  }

  static async loadInviteTags() {
    try {
      const { inviteTags } = await DataDirectory.getInviteTagsFile()
      const orderedData = Object.entries(inviteTags)
        .toSorted(([tagA], [tagB]) => localeCompareForSorting(tagA, tagB))
        .reduce((accumulator, [tagName, entry]) => {
          accumulator[tagName] = {
            color: entry.color ?? null,
            members: entry.members ?? [],
          }

          return accumulator
        }, {} as InviteTagsRecord)

      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.PartyLoadInviteTagsNotification,
        orderedData,
      )
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  static async updateInviteTags(tags: InviteTagsRecord) {
    try {
      const cleaned = Object.entries(tags)
        .map(([rawName, entry]) => [rawName.trim(), entry] as const)
        .filter(([tagName]) => tagName.length > 0)
        .toSorted(([tagA], [tagB]) => localeCompareForSorting(tagA, tagB))
        .reduce((accumulator, [tagName, entry]) => {
          accumulator[tagName] = {
            color: entry?.color?.trim() ? entry.color.trim() : null,
            members: [
              ...new Set(
                (entry?.members ?? [])
                  .map((member) => member.trim())
                  .filter(Boolean),
              ),
            ],
          }

          return accumulator
        }, {} as InviteTagsRecord)

      await DataDirectory.updateInviteTagsFile(cleaned)
      await Party.loadInviteTags()
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  static async openInviteTagsFile() {
    try {
      await DataDirectory.getInviteTagsFile()
      await shell.openPath(DataDirectory.inviteTagsFilePath)
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }

  static async removeFriend(data: {
    accountId: string
    displayName: string
  }) {
    let status = false

    try {
      const fileJson = await DataDirectory.getFriendsFile()
      const removed = fileJson.friends[data.accountId]
      const newList = Object.entries(fileJson.friends).reduce(
        (accumulator, [accountId, current]) => {
          if (data.accountId !== accountId) {
            accumulator[accountId] = current
          }

          return accumulator
        },
        {} as FriendRecord,
      )

      await DataDirectory.updateFriendsFile(newList)
      await Party.loadFriends()

      // Remove deleted friend from independent invite-tags.json as well
      const { inviteTags } = await DataDirectory.getInviteTagsFile()
      const keysToRemove = new Set(
        [
          data.accountId,
          data.displayName,
          removed?.displayName,
          removed?.nickname,
        ]
          .filter(Boolean)
          .map((item) => item!.trim().toLowerCase()),
      )

      let tagsChanged = false
      const nextTags: InviteTagsRecord = {}

      Object.entries(inviteTags).forEach(([tagName, entry]) => {
        const filteredMembers = (entry.members ?? []).filter(
          (member) => !keysToRemove.has(member.trim().toLowerCase()),
        )
        if (filteredMembers.length !== (entry.members ?? []).length) {
          tagsChanged = true
        }
        nextTags[tagName] = {
          color: entry.color ?? null,
          members: filteredMembers,
        }
      })

      if (tagsChanged) {
        await Party.updateInviteTags(nextTags)
      }

      status = true

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.PartyRemoveFriendActionNotification,
      {
        accountId: data.accountId,
        status,
        displayName: data.displayName,
      },
    )
  }

  static async updateFriend(data: {
    accountId: string
    nickname: string
    tags: Array<string>
  }) {
    let status = false
    let displayName = ''
    const cleanNickname = data.nickname.trim()
    const cleanTags = [
      ...new Set(data.tags.map((tag) => tag.trim()).filter(Boolean)),
    ]

    try {
      const fileJson = await DataDirectory.getFriendsFile()
      const current = fileJson.friends[data.accountId]

      if (current) {
        displayName = current.displayName
        const updated: FriendRecord = {
          ...fileJson.friends,
          [data.accountId]: {
            ...current,
            nickname: cleanNickname,
            tags: cleanTags,
          },
        }

        await DataDirectory.updateFriendsFile(updated)
        await Party.loadFriends()

        // Sync membership inside invite-tags.json
        const { inviteTags } = await DataDirectory.getInviteTagsFile()
        const nextInviteTags: InviteTagsRecord = {}
        const identifiers = new Set(
          [
            current.accountId,
            current.displayName,
            current.nickname,
            cleanNickname,
          ]
            .filter(Boolean)
            .map((item) => item.trim().toLowerCase()),
        )

        Object.entries(inviteTags).forEach(([tagName, entry]) => {
          const remaining = (entry.members ?? []).filter(
            (member) => !identifiers.has(member.trim().toLowerCase()),
          )
          if (cleanTags.includes(tagName)) {
            remaining.push(current.displayName)
          }
          nextInviteTags[tagName] = {
            color: entry.color ?? null,
            members: remaining,
          }
        })

        cleanTags.forEach((tagName) => {
          if (!nextInviteTags[tagName]) {
            nextInviteTags[tagName] = {
              color: null,
              members: [current.displayName],
            }
          }
        })

        await Party.updateInviteTags(nextInviteTags)

        status = true
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.PartyUpdateFriendActionNotification,
      {
        accountId: data.accountId,
        displayName,
        nickname: cleanNickname,
        tags: cleanTags,
        status,
      },
    )
  }

  private static async kickMemberLegacy({
    accessToken,
    partyId,
    accountIdToKick,
    actorDisplayName,
  }: {
    accessToken: string
    partyId: string
    accountIdToKick: string
    actorDisplayName: string
  }): Promise<boolean> {
    try {
      await kick({
        accessToken,
        accountId: accountIdToKick,
        partyId,
      })

      return true
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        `[Party][KickMember] Failed for ${actorDisplayName} (target=${accountIdToKick}):`,
        error?.response?.data ?? error?.message ?? error,
      )
      return false
    }
  }

  private static async kickMember(
    {
      account,
      party,
      accountIdToKick,
    }: {
      account: AccountData
      party: PartyData
      accountIdToKick: string
    },
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _isLeaving = false,
  ): Promise<boolean> {
    try {
      const accessToken = await Authentication.verifyAccessToken(account)
      if (!accessToken) {
        return false
      }

      await kick({
        accessToken,
        accountId: accountIdToKick,
        partyId: party.id,
      })

      await EpicParty.leaveOrKick({
        account,
        legacyAccessToken: accessToken,
        party,
        targetAccountId: accountIdToKick,
      }).catch(() => false)

      return true
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        `[Party][KickMember] Failed for ${account.displayName} (target=${accountIdToKick}):`,
        error?.response?.data ?? error?.message ?? error,
      )
      return false
    }
  }
}
