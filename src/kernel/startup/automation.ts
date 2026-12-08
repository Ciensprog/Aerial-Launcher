import type {
  AutomationAccountData,
  AutomationAccountFileData,
  AutomationAccountServerData,
  AutomationServiceActionConfig,
  AutomationServiceStatusResponse,
} from '../../types/automation'

import { Collection } from '@discordjs/collection'

import {
  AutomationStatusType,
  defaultMissionInterval,
  missionIntervalRange,
} from '../../config/constants/automation'
import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { AccountService } from '../core/automation/account-service'
import { MCPStorageTransfer } from '../core/mcp/storage-transfer'
import { Authentication } from '../core/authentication'
import { ClaimRewards } from '../core/claim-rewards'
import { Party } from '../core/party'
import { MainWindow } from './windows/main'
import { AccountsManager } from './accounts'
import { DataDirectory } from './data-directory'
import { SettingsManager } from './settings'

import { AutomationState } from '../../state/stw-operations/automation'

import { getQueryProfile } from '../../services/endpoints/mcp'
import { fetchParty } from '../../services/endpoints/party'

import {
  isMCPQueryProfileChangesCardPack,
  isMCPQueryProfileChangesQuest,
} from '../../lib/check-objects'
import { extractCommanderProgress } from '../../lib/parsers/query-profile'

const maxRetries = 3
const POST_MATCH_GRACE_MS = 30_000
const POST_TRIGGER_COOLDOWN_MS = 20_000

export class Automation {
  private static _accounts: Collection<
    string,
    AutomationAccountServerData
  > = new Collection()
  private static _services: Collection<string, AccountService> =
    new Collection()
  private static _retryCounters: Collection<string, number> =
    new Collection()

  private static _activeChecks: Record<string, NodeJS.Timeout | null> = {}
  private static _graceTimeouts: Record<string, NodeJS.Timeout | null> = {}
  private static _missionActive: Record<string, boolean> = {}
  private static _kickCooldownUntil: Record<string, number> = {}
  private static _claimCooldownUntil: Record<string, number> = {}

  /**
   * The settings file is user-editable: never trust it blindly. A NaN or 0
   * here would turn setInterval into a tight loop hammering Epic's API.
   */
  static parseMissionInterval(value: unknown) {
    const parsed = Number(value)

    if (!Number.isFinite(parsed)) {
      return defaultMissionInterval
    }

    return Math.min(
      Math.max(parsed, missionIntervalRange.min),
      missionIntervalRange.max,
    )
  }

  static async load() {
    const { automation } = await DataDirectory.getAutomationFile()
    const accounts = AccountsManager.getAccounts()

    Object.values(automation).forEach((data) => {
      if (accounts.has(data.accountId)) {
        Automation._accounts.set(data.accountId, {
          ...data,
          status: AutomationStatusType.LOADING,
        })
        Automation.start(data)
      }
    })

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.AutomationServiceResponseData,
      automation,
      false,
    )
  }

  static async addAccount(accountId: string) {
    const result = await DataDirectory.getAutomationFile()
    const data = {
      accountId,
      actions: {
        claim: false,
        kick: false,
        transferMats: false,
      },
    }

    await DataDirectory.updateAutomationFile({
      ...result.automation,
      [accountId]: data,
    })
    Automation._accounts.set(data.accountId, {
      ...data,
      status: AutomationStatusType.LOADING,
    })
    Automation.start(data)
  }

  static async removeAccount(accountId: string) {
    Automation.updateAccountData(accountId, {
      status: AutomationStatusType.LOADING,
    })
    Automation.clearActiveChecks([accountId])
    Automation.getServiceByAccountId(accountId)?.destroy()

    await Automation.refreshData(accountId, true)
  }

  static async updateAction(
    accountId: string,
    config: AutomationServiceActionConfig,
  ) {
    Automation.updateAccountData(accountId, {
      actions: {
        [config.type]: config.value,
      },
    })

    const current = Automation._accounts.get(accountId)

    if (!current) {
      return
    }

    const result = await DataDirectory.getAutomationFile()
    const data = {
      accountId,
      actions: {
        ...current.actions,
        [config.type]: config.value,
      },
    }

    await DataDirectory.updateAutomationFile({
      ...result.automation,
      [accountId]: data,
    })
  }

  static start(data: AutomationAccountFileData) {
    const setNewStatus = (status: AutomationStatusType) => {
      Automation.updateAccountData(data.accountId, {
        status,
      })
      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.AutomationServiceStartNotification,
        {
          accountId: data.accountId,
          status,
        } as AutomationServiceStatusResponse,
      )
    }

    setNewStatus(AutomationStatusType.LOADING)

    const account = AccountsManager.getAccountById(data.accountId)!

    Authentication.verifyAccessToken(account)
      .then((accessToken) => {
        if (accessToken) {
          const accountService = new AccountService({
            accessToken,
            account,
          })

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const reAuth = (error: any) => {
            const restartErrors = [
              'disconnect',
              'invalid_refresh_token',
              'party_not_found',
            ].some((code) => error?.code?.toLowerCase().includes(code))

            if (restartErrors) {
              if (error?.code === 'disconnect') {
                if (
                  (Automation._retryCounters.get(account.accountId) ?? 0) <
                  maxRetries
                ) {
                  Automation.reload(account.accountId)
                } else {
                  Automation.clearActiveChecks([account.accountId])
                  Automation._retryCounters.delete(account.accountId)
                }
              } else {
                Automation.reload(account.accountId)
              }
            }
          }

          const disconnect = () => {
            setNewStatus(AutomationStatusType.DISCONNECTED)

            if (!Automation._retryCounters.has(account.accountId)) {
              Automation._retryCounters.set(account.accountId, 0)
            }

            Automation._retryCounters.set(
              account.accountId,
              (Automation._retryCounters.get(account.accountId) ?? 0) + 1,
            )

            reAuth({ code: 'disconnect' })
          }

          const initTimeout = setTimeout(() => {
            setNewStatus(AutomationStatusType.ERROR)
            disconnect()
          }, 10_000)

          accountService.onceSessionStarted(async () => {
            setNewStatus(AutomationStatusType.LISTENING)
            clearTimeout(initTimeout)

            try {
              const response = await fetchParty({
                accessToken,
                accountId: account.accountId,
              })
              const party = response.data.current?.[0]

              if (party) {
                Automation.checkJoiningExistingSession({
                  accountId: account.accountId,
                  meta: party.meta,
                })
              }
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
            } catch (error) {
              //
            }
          })

          accountService.onDisconnected(() => {
            disconnect()
          })

          accountService.onMemberDisconnected((member) => {
            if (!member.ns || member.ns?.toLowerCase() !== 'fortnite') {
              return
            }

            if (member.account_id === accountService.accountId) {
              disconnect()
            }
          })

          accountService.onMemberExpired((member) => {
            if (!member.ns || member.ns?.toLowerCase() !== 'fortnite') {
              return
            }

            if (member.account_id === accountService.accountId) {
              disconnect()
            }
          })

          accountService.onPartyUpdated(async (value) => {
            try {
              if (!value?.party_state_updated) {
                return
              }

              Automation.checkJoiningExistingSession({
                accountId: account.accountId,
                meta: value.party_state_updated,
              })
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
            } catch (error) {
              //
            }
          })

          accountService.onMemberJoined((member) => {
            if (!member.ns || member.ns?.toLowerCase() !== 'fortnite') {
              return
            }

            if (member.account_id === accountService.accountId) {
              setTimeout(async () => {
                try {
                  const currentAccount = AccountsManager.getAccountById(
                    accountService.accountId,
                  )

                  if (!currentAccount) {
                    return
                  }

                  const freshAccessToken =
                    await Authentication.verifyAccessToken(currentAccount)

                  if (!freshAccessToken) {
                    return
                  }

                  const response = await fetchParty({
                    accessToken: freshAccessToken,
                    accountId: currentAccount.accountId,
                  })
                  const party = response.data.current?.[0]

                  if (party) {
                    Automation.checkJoiningExistingSession({
                      accountId: currentAccount.accountId,
                      meta: party.meta,
                    })
                  }
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                } catch (error) {
                  //
                }
              }, 8_000)
            }
          })

          Automation._services.set(
            accountService.accountId,
            accountService,
          )

          return
        }

        setNewStatus(AutomationStatusType.ERROR)
      })
      .catch(() => {
        setNewStatus(AutomationStatusType.ERROR)
      })
  }

  static async reload(accountId: string) {
    const current = Automation._accounts.get(accountId)

    if (!current) {
      return
    }

    Automation.getServiceByAccountId(accountId)?.destroy()
    Automation._services.delete(accountId)
    Automation.clearActiveChecks([current.accountId])

    Automation.start(current)
  }

  static getAccountById(
    accountId: string,
  ): AutomationAccountServerData | undefined {
    return Automation._accounts.get(accountId)
  }

  static getServices() {
    return Automation._services.clone()
  }

  static getServiceByAccountId(accountId: string) {
    return Automation._services.find(
      (accountService) => accountService.accountId === accountId,
    )
  }

  static async checkJoiningExistingSession({
    accountId,
    meta,
  }: {
    accountId: string
    meta?: Partial<Record<string, string>>
  }) {
    try {
      const automationAccount = Automation.getAccountById(accountId)

      if (!automationAccount) {
        return
      }

      if (
        !automationAccount.actions.kick &&
        !automationAccount.actions.claim &&
        !automationAccount.actions.transferMats
      ) {
        return
      }

      const partyState = meta?.['Default:PartyState_s'] ?? ''

      if (!partyState) {
        return
      }

      if (partyState === 'PostMatchmaking') {
        if (Automation._graceTimeouts[accountId]) {
          clearTimeout(Automation._graceTimeouts[accountId]!)
          Automation._graceTimeouts[accountId] = null
        }

        if (Automation._missionActive[accountId]) {
          return
        }

        const now = Date.now()
        const kickWanted =
          automationAccount.actions.kick &&
          (Automation._kickCooldownUntil[accountId] ?? 0) <= now
        const claimWanted =
          (automationAccount.actions.claim ||
            automationAccount.actions.transferMats) &&
          (Automation._claimCooldownUntil[accountId] ?? 0) <= now

        if (!kickWanted && !claimWanted) {
          return
        }

        const settings = await SettingsManager.getData()
        const missionInterval = Automation.parseMissionInterval(
          settings.missionInterval,
        )

        Automation.clearActiveChecks([accountId])
        Automation._missionActive[accountId] = true

        /**
         * One profile poll per tick, two independent detectors:
         *
         * - Kick: fires when the commander progress (level / xp /
         *   xp_overflow / rewards_claimed_post_max_level) changes. The game
         *   updates it when the mission ends, win or loss.
         * - Claim: fires when rewards show up (card packs, completed quests,
         *   pending mission alert / difficulty rewards). Unchanged logic.
         *
         * Each one fires once and disarms itself; the loop stops when both
         * are disarmed (or when the party leaves PostMatchmaking).
         */
        let kickArmed = kickWanted
        let claimArmed = claimWanted
        let pollInFlight = false
        let commanderBaseline: string | null = null
        let initialCardPackIds: Set<string> | null = null
        let initialCompletedQuestIds: Set<string> | null = null

        Automation._activeChecks[accountId] = setInterval(async () => {
          if (pollInFlight) {
            return
          }

          pollInFlight = true

          try {
            const account = AccountsManager.getAccountById(accountId)
            const currentAutomationAccount =
              Automation.getAccountById(accountId)

            if (!account || !currentAutomationAccount) {
              Automation.clearActiveChecks([accountId])
              return
            }

            // Switches may be toggled mid-mission
            if (!currentAutomationAccount.actions.kick) {
              kickArmed = false
            }

            if (
              !currentAutomationAccount.actions.claim &&
              !currentAutomationAccount.actions.transferMats
            ) {
              claimArmed = false
            }

            if (!kickArmed && !claimArmed) {
              Automation.clearActiveChecks([accountId])
              return
            }

            const accessToken =
              await Authentication.verifyAccessToken(account)

            if (!accessToken) {
              Automation.clearActiveChecks([accountId])
              return
            }

            const response = await getQueryProfile({
              accessToken,
              accountId,
            })
            const profileChanges = response.data.profileChanges[0] ?? null

            /**
             * Kick detector
             */
            if (kickArmed) {
              const progress = extractCommanderProgress(profileChanges)

              if (progress.available) {
                if (commanderBaseline === null) {
                  commanderBaseline = progress.signature
                } else if (progress.signature !== commanderBaseline) {
                  kickArmed = false
                  Automation._kickCooldownUntil[accountId] =
                    Date.now() + POST_TRIGGER_COOLDOWN_MS

                  console.log(
                    `[Automation] Commander progress changed for ${account.displayName} (${commanderBaseline} -> ${progress.signature}); kicking.`,
                  )

                  const accounts = AccountsManager.getAccounts()

                  Party.kickPartyMembers(
                    account,
                    [...accounts.values()],
                    false,
                    {
                      force: true,
                      useGlobalNotification: true,
                      dedupe: true,
                    },
                  ).catch((error) => {
                    console.error(
                      `[Automation] Kick failed for ${accountId}:`,
                      error,
                    )
                  })
                }
              }
            }

            /**
             * Claim detector
             */
            if (claimArmed) {
              const pendingMissionAlertRewardsTotal =
                profileChanges?.profile.stats.attributes
                  .mission_alert_redemption_record
                  ?.pendingMissionAlertRewards?.items.length ?? 0
              const pendingDifficultyIncreaseRewardsTotal =
                profileChanges?.profile.stats.attributes
                  .difficulty_increase_rewards_record?.pendingRewards
                  .length ?? 0

              const items = Object.entries(
                profileChanges?.profile?.items ?? {},
              )

              const cardPackEntries = items.filter(([, itemValue]) =>
                isMCPQueryProfileChangesCardPack(itemValue),
              )
              const completedQuestIds = items
                .filter(
                  ([, itemValue]) =>
                    isMCPQueryProfileChangesQuest(itemValue) &&
                    itemValue.attributes.quest_state === 'Completed',
                )
                .map(([itemKey]) => itemKey)

              if (initialCardPackIds === null) {
                initialCardPackIds = new Set(
                  cardPackEntries.map(([itemKey]) => itemKey),
                )
                initialCompletedQuestIds = new Set(completedQuestIds)
              }

              const newCardPacks = cardPackEntries.filter(
                ([itemKey]) => !initialCardPackIds!.has(itemKey),
              )
              const newlyCompletedQuests = completedQuestIds.filter(
                (itemKey) => !initialCompletedQuestIds!.has(itemKey),
              )

              const legacyPendingRewards = items.filter(
                ([, itemValue]) =>
                  (isMCPQueryProfileChangesCardPack(itemValue) &&
                    (itemValue.attributes.match_statistics ||
                      itemValue.attributes.pack_source === 'ItemCache')) ||
                  (isMCPQueryProfileChangesQuest(itemValue) &&
                    itemValue.attributes.quest_state === 'Completed'),
              )

              if (
                pendingMissionAlertRewardsTotal > 0 ||
                pendingDifficultyIncreaseRewardsTotal > 0 ||
                legacyPendingRewards.length > 0 ||
                newCardPacks.length > 0 ||
                newlyCompletedQuests.length > 0
              ) {
                claimArmed = false
                Automation._claimCooldownUntil[accountId] =
                  Date.now() + POST_TRIGGER_COOLDOWN_MS

                if (currentAutomationAccount.actions.claim) {
                  ClaimRewards.start([account], true).catch((error) => {
                    console.error(
                      `[Automation] Claim failed for ${accountId}:`,
                      error,
                    )
                  })
                } else if (currentAutomationAccount.actions.transferMats) {
                  MCPStorageTransfer.buildingMaterials(account).catch(
                    () => {},
                  )
                }
              }
            }

            if (!kickArmed && !claimArmed) {
              Automation.clearActiveChecks([accountId])
            }
          } catch (error) {
            console.error(
              `[Automation] Mission polling error for ${accountId}:`,
              error,
            )
          } finally {
            pollInFlight = false
          }
        }, missionInterval * 1_000)
      } else if (Automation._missionActive[accountId]) {
        const removeCheck = async () => {
          try {
            const account = AccountsManager.getAccountById(accountId)

            if (!account) {
              return true
            }

            const accessToken =
              await Authentication.verifyAccessToken(account)

            if (!accessToken) {
              return true
            }

            const response = await fetchParty({
              accessToken,
              accountId: account.accountId,
            })
            const party = response.data.current?.[0]

            if (party) {
              const freshPartyState =
                party.meta?.['Default:PartyState_s'] ?? ''

              if (freshPartyState === 'PostMatchmaking') {
                return false
              }
            }
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
          } catch (error) {
            //
          }

          return true
        }

        const remove = await removeCheck()

        if (remove && !Automation._graceTimeouts[accountId]) {
          Automation._graceTimeouts[accountId] = setTimeout(() => {
            Automation.clearActiveChecks([accountId])
          }, POST_MATCH_GRACE_MS)
        }
      }
    } catch (error) {
      console.error(
        `[Automation] checkJoiningExistingSession error for ${accountId}:`,
        error,
      )
    }
  }

  static clearActiveChecks(accountIds: Array<string> | null) {
    const ids =
      accountIds === null
        ? Object.keys(Automation._activeChecks)
        : accountIds

    ids.forEach((accountId) => {
      if (
        Automation._activeChecks[accountId] !== undefined &&
        Automation._activeChecks[accountId] !== null
      ) {
        clearInterval(Automation._activeChecks[accountId]!)
        Automation._activeChecks[accountId] = null
      }

      if (
        Automation._graceTimeouts[accountId] !== undefined &&
        Automation._graceTimeouts[accountId] !== null
      ) {
        clearTimeout(Automation._graceTimeouts[accountId]!)
        Automation._graceTimeouts[accountId] = null
      }

      Automation._missionActive[accountId] = false
    })
  }

  private static async refreshData(
    accountId: string,
    removeAccount?: boolean,
  ) {
    const automation = Automation._accounts
      .filter((account) => account.accountId !== accountId)
      .map((account) => account)
      .reduce(
        (accumulator, account) => {
          accumulator[account.accountId] = {
            ...account,
          }

          return accumulator
        },
        {} as Parameters<AutomationState['refreshAccounts']>[0],
      )

    if (removeAccount) {
      Automation._accounts.delete(accountId)
      Automation._services.delete(accountId)
    }

    await DataDirectory.updateAutomationFile(automation)

    MainWindow.instance.webContents.send(
      ElectronAPIEventKeys.AutomationServiceResponseData,
      automation,
      true,
    )
  }

  private static updateAccountData(
    accountId: string,
    data: Partial<{
      actions: Partial<AutomationAccountData['actions']>
      status: Partial<AutomationAccountData['status']>
    }>,
  ) {
    const automationAccount = Automation.getAccountById(accountId)

    if (automationAccount) {
      const actionsNewValueClaim =
        data.actions?.claim ?? automationAccount.actions.claim
      const actionsNewValueKick =
        data.actions?.kick ?? automationAccount.actions.kick
      const actionsNewValueTransferMats =
        data.actions?.transferMats ??
        automationAccount.actions.transferMats

      if (data.actions) {
        if (
          (!automationAccount.actions.claim && actionsNewValueClaim) ||
          (!automationAccount.actions.kick && actionsNewValueKick) ||
          (!automationAccount.actions.transferMats &&
            actionsNewValueTransferMats)
        ) {
          if (!Automation._activeChecks[accountId]) {
            const check = async () => {
              try {
                const account = AccountsManager.getAccountById(accountId)

                if (!account) {
                  return
                }

                const accessToken =
                  await Authentication.verifyAccessToken(account)

                if (!accessToken) {
                  return
                }

                const response = await fetchParty({
                  accessToken,
                  accountId,
                })
                const party = response.data.current?.[0]

                if (party) {
                  Automation.checkJoiningExistingSession({
                    accountId,
                    meta: party.meta,
                  })
                }
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
              } catch (error) {
                //
              }
            }

            check()
          }
        } else if (!actionsNewValueClaim && !actionsNewValueKick) {
          Automation.clearActiveChecks([accountId])
        }
      }

      Automation._accounts.set(accountId, {
        accountId,
        actions: {
          claim: actionsNewValueClaim,
          kick: actionsNewValueKick,
          transferMats: actionsNewValueTransferMats,
        },
        status: data.status ?? automationAccount.status,
      })
    }
  }
}