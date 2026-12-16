import type {
  SaveWorldInfoData,
  WorldInfoFileData,
} from '../types/data/advanced-mode/world-info'
import type {
  EpicFriend,
  FriendBlock,
  FriendIncoming,
  FriendOutgoing,
  FriendsBulkAction,
  PlayerAction,
} from '../types/services/friends'
import type {
  AccountBasicInfo,
  AccountData,
  AccountDataList,
  AccountDataRecord,
  AccountList,
} from '../types/accounts'
import type { AlertsDoneSearchPlayerConfig } from '../types/alerts'
import type { AuthenticationByDeviceProperties } from '../types/authentication'
import type { AutomationServiceActionConfig } from '../types/automation'
import type { DailyQuestsAutomationConfig } from '../types/daily-quests'
import type { GroupRecord } from '../types/groups'
import type { CustomizableMenuSettings, Settings } from '../types/settings'
import type { TagRecord } from '../types/tags'
import type { TaxiServiceServiceActionConfig } from '../types/taxi-service'
import type { InviteTagsRecord } from '../types/friends'
import type {
  XPBoostsConsumePersonalData,
  XPBoostsConsumeTeammateData,
  XPBoostsSearchUserConfig,
} from '../types/xpboosts'

import type {
  CustomStatusBackend,
  CustomStatusOnlineType,
  CustomStatusPlatform,
  CustomStatusUpdatePatch,
} from '../types/custom-status'

import path from 'node:path'
import localizedFormat from 'dayjs/plugin/localizedFormat'
import relativeTime from 'dayjs/plugin/relativeTime'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'
import dayjs from 'dayjs'
import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron'

import { ElectronAPIEventKeys } from '../config/constants/main-process'

import { AlertsDone } from './core/alerts'
// import { AntiCheatProvider } from './core/anti-cheat-provider'
import { Authentication } from './core/authentication'
import { ClaimRewards } from './core/claim-rewards'
import { CustomProcess } from './core/custom-process'
import { DevicesAuthManager } from './core/devices-auth'
import { EULATracking } from './core/eula-tracking'
import { FriendsManagement } from './core/friends'
import { DeviceAuthCheck } from './core/device-auth-check'
import { XpTracker } from './core/xp-tracker'
import { VBucksGrind } from './core/vbucks-grind'
import { KeyboardBindings } from './core/keyboard-bindings'
import { ExplorerProfiles, type BrowserId } from './core/explorer-profiles'
import { FortniteLauncher } from './core/launcher'
import { GamesLauncher } from './core/games-launcher'
import {
  MCPClientQuestLogin,
  MCPDailyQuests,
  MCPHomebaseName,
} from './core/mcp'
import { MatchmakingTrack } from './core/matchmaking-track'
import { Manifest } from './core/manifest'
import { Party } from './core/party'
import { RedeemCodes } from './core/redeem-codes'
import { Unlock } from './core/unlock'
import { VBucksInformation } from './core/vbucks-information'
import { WorldInfoManager } from './core/world-info'
import { XPBoostsManager } from './core/xpboosts'
import { Schedules } from './core/schedules'
import { MainWindow } from './startup/windows/main'
import { AccountsManager } from './startup/accounts'
import { HelperManager } from './startup/helper'
import { AccountInspector } from './core/account-inspector'
import { Application } from './startup/application'
import { CustomStatus } from './startup/custom-status'
import { DailyQuestsAutomation } from './startup/daily-quests'
import {
  AutoLlamas,
  ProcessAutoLlamas,
  ProcessLlamaType,
} from './startup/auto-llamas'
import { AutoPinUrns } from './startup/auto-pin-urns'
import { Automation } from './startup/automation'
import { DataDirectory } from './startup/data-directory'
import { GroupsManager } from './startup/groups'
import {
  AppLanguage,
  CustomizableMenuSettingsManager,
  DevSettingsManager,
  SettingsManager,
} from './startup/settings'

import { SystemTray } from './startup/system-tray'
import { TagsManager } from './startup/tags'
import { TaxiService } from './startup/taxi-service'
import {
  StwShop,
  type BuyOfferPayload,
  type LlamaOpenSettings,
} from './core/stw-shop'

ipcMain.handle('keyboard-bindings:get', () => KeyboardBindings.load())
ipcMain.handle('keyboard-bindings:save', (_, config) =>
  KeyboardBindings.save(config),
)
ipcMain.handle('keyboard-bindings:pause', (_, paused: boolean) => {
  KeyboardBindings.setPaused(Boolean(paused))
})
ipcMain.handle('keyboard-bindings:test', async (_, id: string) => {
  await KeyboardBindings.fire(`${id}`)

  return KeyboardBindings.getState()
})

ipcMain.handle(
  'vbucks-grind:check',
  async (_, accountIds: Array<string>) => {
    if (!Array.isArray(accountIds)) {
      return []
    }

    return VBucksGrind.check(
      accountIds.filter((item) => typeof item === 'string'),
    )
  },
)

ipcMain.handle('xp-tracker:check', async (_, accountIds: Array<string>) => {
  if (!Array.isArray(accountIds)) {
    return []
  }

  return XpTracker.check(accountIds.filter((item) => typeof item === 'string'))
})

ipcMain.handle('accounts:check-device-auth', async () => {
  return DeviceAuthCheck.checkAll()
})

ipcMain.handle('explorer-profiles:list', async () => {
  return ExplorerProfiles.list()
})

ipcMain.handle(
  'explorer-profiles:save-config',
  async (
    _event,
    patch: Parameters<typeof ExplorerProfiles.saveConfig>[0],
  ) => {
    return ExplorerProfiles.saveConfig(patch)
  },
)

ipcMain.handle(
  'explorer-profiles:create',
  async (_event, name: string, browser: BrowserId) => {
    return ExplorerProfiles.createAerialProfile(name, browser)
  },
)

ipcMain.handle('explorer-profiles:delete', async (_event, id: string) => {
  return ExplorerProfiles.deleteAerialProfile(id)
})

ipcMain.handle(
  'explorer-profiles:open',
  async (_event, keys: Array<string>) => {
    return ExplorerProfiles.open(Array.isArray(keys) ? keys : [])
  },
)

ipcMain.handle(
  'friends:player:lookup',
  async (_event, account: AccountData, query: string) => {
    return FriendsManagement.lookupPlayer(account, query)
  },
)

ipcMain.handle(
  'friends:player:action',
  async (
    _event,
    account: AccountData,
    friendId: string,
    action: PlayerAction,
  ) => {
    return FriendsManagement.playerAction(account, friendId, action)
  },
)

ipcMain.handle(
  'friends:bulk-action',
  async (_event, account: AccountData, action: FriendsBulkAction) => {
    if (
      action !== 'remove-friends' &&
      action !== 'cancel-outgoing' &&
      action !== 'unblock-all'
    ) {
      return { total: 0, succeeded: 0, failed: 0, error: 'Unknown action.' }
    }

    return FriendsManagement.bulkAction(account, action)
  },
)

ipcMain.handle(
  'friends:incoming:respond',
  async (_event, account: AccountData, action: 'accept' | 'decline') => {
    return FriendsManagement.respondToIncoming(account, action)
  },
)

ipcMain.handle('stw-shop:get-data', async (_event, accountId?: string) => {
  return StwShop.getData(accountId)
})

ipcMain.handle(
  'stw-shop:get-bulk-balances',
  async (
    _event,
    accountIds: string[],
    activeEventTicketId?: string | null,
  ) => {
    return StwShop.getBulkBalances(accountIds, activeEventTicketId)
  },
)

ipcMain.handle(
  'stw-shop:buy-offers',
  async (_event, accountId: string, offers: BuyOfferPayload[]) => {
    return StwShop.buyOffers(accountId, offers)
  },
)

ipcMain.handle(
  'stw-shop:buy-offers-bulk',
  async (_event, accountIds: string[], offers: BuyOfferPayload[]) => {
    return StwShop.buyOffersBulk(accountIds, offers)
  },
)

ipcMain.handle(
  'stw-shop:open-llamas',
  async (
    _event,
    accountId: string,
    itemIds: string[] | null,
    count: number | null,
    settings?: LlamaOpenSettings,
  ) => {
    return StwShop.openLlamas(accountId, itemIds, count, settings)
  },
)

ipcMain.handle(
  'stw-shop:open-llamas-bulk',
  async (
    _event,
    accountIds: string[],
    settings?: LlamaOpenSettings,
    allowedGroupKeys?: string[] | null,
  ) => {
    return StwShop.openLlamasBulk(accountIds, settings, allowedGroupKeys)
  },
)

import {
  AutoLlamasAccountAddParams,
  AutoLlamasAccountUpdateParams,
} from '../state/stw-operations/auto/llamas'

import { Language } from '../locales/resources'

dayjs.extend(localizedFormat)
dayjs.extend(relativeTime)
dayjs.extend(timezone)
dayjs.extend(utc)

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
// eslint-disable-next-line @typescript-eslint/no-require-imports
if (require('electron-squirrel-startup')) {
  app.quit()
}

const gotTheLock = app.requestSingleInstanceLock()

;(() => {
  if (!gotTheLock) {
    return app.quit()
  }

  const createWindow = async () => {
    // Create the browser window.
    const mainWindow = new BrowserWindow({
      center: true,
      frame: false,
      height: 600,
      width: 800,
      minHeight: 400,
      minWidth: 600,
      webPreferences: {
        devTools: !app.isPackaged,
        preload: path.join(__dirname, 'preload.js'),
        spellcheck: false,
      },
    })

    const manifest = Manifest.getData()

    if (manifest) {
      mainWindow.webContents.setUserAgent(manifest.UserAgent)
    }

    // and load the index.html of the app.
    if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
      mainWindow.webContents.openDevTools({
        mode: 'undocked',
      })

      await mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL)
    } else {
      await mainWindow.loadFile(
        path.join(
          __dirname,
          `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`,
        ),
      )
    }

    return mainWindow
  }

  Menu.setApplicationMenu(null)

  app.on('second-instance', () => {
    // Someone tried to run a second instance, we should focus our window.
    if (MainWindow.instance) {
      if (SystemTray.isActive) {
        if (!MainWindow.instance.isVisible()) {
          MainWindow.instance.show()
        }
      } else {
        if (MainWindow.instance.isMinimized()) {
          MainWindow.instance.restore()
        }
      }

      MainWindow.instance.focus()
    }
  })

  // This method will be called when Electron has finished
  // initialization and is ready to create browser windows.
  // Some APIs can only be used after this event occurs.
  app.on('ready', async () => {
    DataDirectory.createDataResources().catch(() => {})

    MainWindow.setInstance(await createWindow())

    /**
     * Paths
     */

    ipcMain.on(ElectronAPIEventKeys.GetMatchmakingTrackPath, async () => {
      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.GetMatchmakingTrackPathNotification,
        DataDirectory.matchmakingFilePath,
      )
    })
	
    /**
     * Account Inspector / Helper
     */

    ipcMain.handle(
      ElectronAPIEventKeys.AccountInspectorInspect,
      (_, accountId: string) => AccountInspector.inspect(accountId),
    )
    ipcMain.handle(ElectronAPIEventKeys.HelperGetStatus, () =>
      HelperManager.getStatus(),
    )
    ipcMain.handle(
      ElectronAPIEventKeys.HelperTestSoloExit,
      (_, accountId: string) => HelperManager.testSoloExit(accountId),
    )
    ipcMain.handle(ElectronAPIEventKeys.HelperRestart, async () => {
      await HelperManager.restart()

      return HelperManager.getStatus()
    })

	
	/**
     * Custom Status
     */
    ipcMain.handle('custom-status:get-state', () =>
      CustomStatus.ensureLoaded(),
    )
    ipcMain.handle(
      'custom-status:add',
      (
        _,
        accountId: string,
        statusText?: string,
        onlineType?: CustomStatusOnlineType,
        platform?: CustomStatusPlatform,
        autoOverwrite?: boolean,
        backend?: CustomStatusBackend,
      ) =>
        CustomStatus.addAccount(
          accountId,
          statusText,
          onlineType,
          platform,
          autoOverwrite,
          backend,
        ),
    )
    ipcMain.handle('custom-status:remove', (_, accountId: string) =>
      CustomStatus.removeAccount(accountId),
    )
    ipcMain.handle('custom-status:remove-all', () =>
      CustomStatus.removeAll(),
    )
    ipcMain.handle('custom-status:reload', (_, accountIds: Array<string>) =>
      CustomStatus.reloadAccounts(accountIds),
    )
    ipcMain.handle(
      'custom-status:update-config',
      (_, accountId: string, patch: CustomStatusUpdatePatch) =>
        CustomStatus.updateConfig(accountId, patch),
    )
	ipcMain.handle(
      'custom-status:kill-other-sessions',
      (_, accountId: string) => CustomStatus.killOtherSessions(accountId),
    )

    /**
     * Settings
     */

    ipcMain.on(ElectronAPIEventKeys.AppLanguageRequest, async () => {
      await AppLanguage.load()
    })

    ipcMain.on(
      ElectronAPIEventKeys.AppLanguageUpdate,
      async (_, language: Language) => {
        await AppLanguage.update(language)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.RequestAccounts, async () => {
      await AccountsManager.load()

      // Persistent solo-kick helper: ready as soon as accounts are known
      HelperManager.start().catch(() => {})

      // Global keyboard shortcuts (Advanced Mode > Keyboard Binding)
      KeyboardBindings.load()
    })

    ipcMain.on(ElectronAPIEventKeys.RequestSettings, async () => {
      await SettingsManager.load()
    })

    ipcMain.on(ElectronAPIEventKeys.DevSettingsRequest, async () => {
      await DevSettingsManager.load()
    })

    ipcMain.on(
      ElectronAPIEventKeys.CustomizableMenuSettingsRequest,
      async () => {
        await CustomizableMenuSettingsManager.load()
      },
    )

    ipcMain.on(ElectronAPIEventKeys.RequestTags, async () => {
      await TagsManager.load()
    })

    ipcMain.on(ElectronAPIEventKeys.RequestGroups, async () => {
      await GroupsManager.load()
    })

    ipcMain.on(
      ElectronAPIEventKeys.UpdateSettings,
      async (_, settings: Partial<Settings>) => {
        await SettingsManager.update(settings)

        if (settings.helperAccountId !== undefined) {
          HelperManager.start().catch(() => {})
        }
      },
    )

    ipcMain.handle(ElectronAPIEventKeys.SettingsDetectPath, () => {
      return SettingsManager.detectGamePath({
        namespaceId: 'fn',
      })
    })
	
    ipcMain.on(
      ElectronAPIEventKeys.AccountsOrderingSync,
      async (_, accounts: AccountDataRecord) => {
        await AccountsManager.reorder(accounts)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.CustomizableMenuSettingsUpdate,
      async (
        _,
        key: keyof CustomizableMenuSettings,
        visibility: boolean,
      ) => {
        await CustomizableMenuSettingsManager.update(key, visibility)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.UpdateTags,
      async (_, tags: TagRecord) => {
        await TagsManager.update(tags)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.UpdateGroups,
      async (_, groups: GroupRecord) => {
        await GroupsManager.update(groups)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.CustomProcessKill, () => {
      CustomProcess.kill()
    })

    /**
     * General Methods
     */

    ipcMain.on(ElectronAPIEventKeys.OpenExternalURL, (_, url: string) => {
      shell.openExternal(url)
    })

    ipcMain.on(ElectronAPIEventKeys.CloseWindow, () => {
      if (SystemTray.isActive) {
        MainWindow.closeApp()
      } else {
        MainWindow.instance.close()
      }
    })

    ipcMain.on(ElectronAPIEventKeys.MinimizeWindow, () => {
      if (SystemTray.isActive) {
        MainWindow.instance.hide()
      } else {
        MainWindow.instance.minimize()
      }
    })

    /**
     * Events
     */

    ipcMain.on(
      ElectronAPIEventKeys.OnRemoveAccount,
      async (_, accountId: string) => {
        await AccountsManager.remove(accountId)
      },
    )

    /**
     * Requests
     */

    // ipcMain.on(
    //   ElectronAPIEventKeys.RequestProviderAndAccessTokenOnStartup,
    //   async (_, account: AccountData) => {
    //     const response = await AntiCheatProvider.request(account)

    //     MainWindow.instance.webContents.send(
    //       ElectronAPIEventKeys.ResponseProviderAndAccessTokenOnStartup,
    //       response
    //     )
    //   }
    // )

    /**
     * Authentication
     */

    ipcMain.on(
      ElectronAPIEventKeys.CreateAuthWithExchange,
      async (_, code: string) => {
        await Authentication.exchange(code)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.CreateAuthWithAuthorization,
      async (_, code: string) => {
        await Authentication.authorization(code)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.CreateAuthWithDevice,
      async (_, data: AuthenticationByDeviceProperties) => {
        await Authentication.device(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.OpenEpicGamesSettings,
      async (_, account: AccountData) => {
        await Authentication.openEpicGamesSettings(account)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.GenerateExchangeCode,
      async (_, account: AccountData) => {
        await Authentication.generateExchangeCode(account)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.RequestNewVersionStatus, async () => {
      await Application.checkVersion()
    })

    /**
     * Launcher
     */

    ipcMain.on(
      ElectronAPIEventKeys.LauncherStart,
      async (_, account: AccountData) => {
        await FortniteLauncher.start(account)
      },
    )

    ipcMain.handle(ElectronAPIEventKeys.GamesLauncherScan, async () => {
      return GamesLauncher.scan()
    })

    ipcMain.on(
      ElectronAPIEventKeys.GamesLauncherStart,
      async (_, payload) => {
        await GamesLauncher.launch(payload.account, payload.game)
      },
    )

    ipcMain.handle(ElectronAPIEventKeys.GamesLauncherPickDir, async () => {
      return GamesLauncher.pickEpicDir()
    })

    /**
     * STW Operations
     */

    ipcMain.on(
      ElectronAPIEventKeys.SetSaveQuests,
      async (_, accounts: Array<AccountData>) => {
        await MCPClientQuestLogin.save(accounts)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.DailyQuestsRequest,
      async (_, accounts: Array<AccountData>) => {
        await MCPDailyQuests.request(accounts)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.DailyQuestReroll,
      async (_, account: AccountData, questId: string) => {
        await MCPDailyQuests.reroll(account, questId)
        await DailyQuestsAutomation.pin([account])
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.DailyQuestsClaim,
      async (_, accounts: Array<AccountData>) => {
        await MCPClientQuestLogin.claim(accounts)
        await DailyQuestsAutomation.pin(accounts)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.DailyQuestsAutomationLoad, async () => {
      await DailyQuestsAutomation.load()
    })

    ipcMain.on(
      ElectronAPIEventKeys.DailyQuestsAutomationUpdate,
      async (_, config: Partial<DailyQuestsAutomationConfig>) => {
        await DailyQuestsAutomation.update(config)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.SetHombaseName,
      async (_, accounts: Array<AccountData>, homebaseName: string) => {
        await MCPHomebaseName.update(accounts, homebaseName)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.XPBoostsAccountProfileRequest,
      async (_, accounts: Array<AccountData>) => {
        await XPBoostsManager.requestAccounts(accounts)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.XPBoostsConsumePersonal,
      async (_, data: XPBoostsConsumePersonalData) => {
        await XPBoostsManager.consumePersonal(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.XPBoostsConsumeTeammate,
      async (_, data: XPBoostsConsumeTeammateData) => {
        await XPBoostsManager.consumeTeammate(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.XPBoostsSearchUser,
      async (_, config: XPBoostsSearchUserConfig) => {
        await XPBoostsManager.searchUser(
          ElectronAPIEventKeys.XPBoostsSearchUserNotification,
          config,
        )
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.XPBoostsGeneralSearchUser,
      async (_, config: XPBoostsSearchUserConfig) => {
        await XPBoostsManager.generalSearchUser(config)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.UnlockRequest,
      async (_, accounts: Array<AccountData>) => {
        await Unlock.start(accounts)
      },
    )

    /**
     * Party
     */

    ipcMain.on(
      ElectronAPIEventKeys.PartyClaimAction,
      async (_, selectedAccount: Array<AccountData>) => {
        await ClaimRewards.start(selectedAccount)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.PartyKickAction,
      async (
        _,
        selectedAccount: AccountData,
        accounts: AccountDataList,
        claimState: boolean,
      ) => {
        await Party.kickPartyMembers(
          selectedAccount,
          accounts,
          claimState,
          {
            force: true,
          },
        )
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.PartyLeaveAction,
      async (
        _,
        selectedAccounts: AccountList,
        accounts: AccountDataList,
        claimState: boolean,
        requestInvite?: boolean,
      ) => {
        await Party.leaveParty(
          selectedAccounts,
          accounts,
          claimState,
          Boolean(requestInvite),
        )
      },
    )

    ipcMain.on(ElectronAPIEventKeys.PartyLoadFriends, async () => {
      await Party.loadFriends()
    })

    ipcMain.on(
      ElectronAPIEventKeys.PartyAddNewFriendAction,
      async (_, account: AccountData, displayName: string) => {
        await Party.addNewFriend(account, displayName)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.PartyInviteAction,
      async (_, account: AccountData, accountIds: Array<string>) => {
        await Party.invite(account, accountIds)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.PartyRemoveFriendAction,
      async (
        _,
        data: {
          accountId: string
          displayName: string
        },
      ) => {
        await Party.removeFriend(data)
      },
    )
	
	ipcMain.on(
      ElectronAPIEventKeys.PartyUpdateFriendAction,
      async (
        _,
        data: {
          accountId: string
          nickname: string
          tags: Array<string>
        },
      ) => {
        await Party.updateFriend(data)
      },
    )
	
	ipcMain.on(ElectronAPIEventKeys.PartyLoadInviteTags, async () => {
      await Party.loadInviteTags()
    })

    ipcMain.on(
      ElectronAPIEventKeys.PartyUpdateInviteTags,
      async (_, tags: InviteTagsRecord) => {
        await Party.updateInviteTags(tags)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.PartyOpenInviteTagsFile, async () => {
      await Party.openInviteTagsFile()
    })

    /**
     * Advanced Mode
     */

    ipcMain.on(
      ElectronAPIEventKeys.HomeFetchPlayerRequest,
      async (_, config: AlertsDoneSearchPlayerConfig) => {
        await AlertsDone.fetchPlayerData(config)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.HomeWorldInfoRequest, async () => {
      await WorldInfoManager.requestForHome()
    })

    ipcMain.on(ElectronAPIEventKeys.WorldInfoRequestData, async () => {
      await WorldInfoManager.requestForAdvanceSection()
    })

    ipcMain.on(
      ElectronAPIEventKeys.WorldInfoSaveFile,
      async (_, data: SaveWorldInfoData) => {
        await WorldInfoManager.saveFile(data)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.WorldInfoRequestFiles, async () => {
      await WorldInfoManager.requestFiles()
    })

    ipcMain.on(
      ElectronAPIEventKeys.WorldInfoDeleteFile,
      async (_, data: WorldInfoFileData) => {
        await WorldInfoManager.deleteFile(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.WorldInfoExportFile,
      async (_, data: WorldInfoFileData) => {
        await WorldInfoManager.exportWorldInfoFile(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.WorldInfoOpenFile,
      async (_, data: WorldInfoFileData) => {
        await WorldInfoManager.openWorldInfoFile(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.WorldInfoRenameFile,
      async (_, data: WorldInfoFileData, newFilename: string) => {
        await WorldInfoManager.renameFile(data, newFilename)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.MatchmakingTrackSaveFile,
      async (_, account: AccountData, accountId: string) => {
        await MatchmakingTrack.saveFile(account, accountId)
      },
    )

    /**
     * Automation
     */

    ipcMain.on(
      ElectronAPIEventKeys.AutomationServiceRequestData,
      async () => {
        await Automation.load()
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutomationServiceStart,
      async (_, accountId: string) => {
        await Automation.addAccount(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutomationServiceReload,
      async (_, accountId: string) => {
        await Automation.reload(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutomationServiceRemove,
      async (_, accountId: string) => {
        await Automation.removeAccount(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutomationServiceActionUpdate,
      async (
        _,
        accountId: string,
        config: AutomationServiceActionConfig,
      ) => {
        await Automation.updateAction(accountId, config)
      },
    )

    /**
     * Taxi Service
     */

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceAddAccounts,
      async (_, origin: Array<string>, destination: Array<string>) => {
        await TaxiService.sendRequests(origin, destination)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceRequestData,
      async () => {
        await TaxiService.load()
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceStart,
      async (_, accountId: string) => {
        await TaxiService.addAccount(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceReload,
      async (_, ids: Array<string>) => {
        await TaxiService.reload(ids)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceRemove,
      async (_, accountId: string) => {
        await TaxiService.removeAccount(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.TaxiServiceServiceActionUpdate,
      async (
        _,
        accountId: string,
        config: TaxiServiceServiceActionConfig,
      ) => {
        await TaxiService.updateAction(accountId, config)
      },
    )

    /**
     * Urns
     */

    ipcMain.on(ElectronAPIEventKeys.UrnsServiceRequestData, async () => {
      await AutoPinUrns.load()
    })

    ipcMain.on(
      ElectronAPIEventKeys.UrnsServiceAdd,
      async (_, accountId: string) => {
        await AutoPinUrns.addAccount(accountId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.UrnsServiceUpdate,
      async (
        _,
        accountId: string,
        type: 'mini-bosses' | 'urns',
        value: boolean,
      ) => {
        await AutoPinUrns.updateAccount(accountId, type, value)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.UrnsServiceRemove,
      async (_, accountId: string) => {
        await AutoPinUrns.removeAccount(accountId)
      },
    )

    /**
     * Auto-llamas
     */

    ipcMain.on(
      ElectronAPIEventKeys.AutoLlamasLoadAccountsRequest,
      async () => {
        await AutoLlamas.load()

        ProcessAutoLlamas.start({
          selected: AutoLlamas.getAccounts({
            type: ProcessLlamaType.FreeUpgrade,
          }),
          type: ProcessLlamaType.FreeUpgrade,
        })

        ProcessAutoLlamas.start({
          selected: AutoLlamas.getAccounts({
            type: ProcessLlamaType.Survivor,
          }),
          type: ProcessLlamaType.Survivor,
        })
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutoLlamasAccountAdd,
      async (_, accounts: AutoLlamasAccountAddParams) => {
        await AutoLlamas.addAccount(accounts)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutoLlamasAccountUpdate,
      async (_, data: AutoLlamasAccountUpdateParams) => {
        await AutoLlamas.updateAccounts(data)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.AutoLlamasAccountRemove,
      async (_, data: Array<string> | null) => {
        await AutoLlamas.removeAccounts(data)
      },
    )

    ipcMain.on(ElectronAPIEventKeys.AutoLlamasAccountCheck, async () => {
      await AutoLlamas.check()
    })

    /**
     * V-Bucks Information
     */

    ipcMain.on(
      ElectronAPIEventKeys.VBucksInformationRequest,
      async (_, accounts: Array<AccountData>) => {
        await VBucksInformation.requestBulkInfo(accounts)
      },
    )

    /**
     * Friends Management
     */

    ipcMain.on(
      ElectronAPIEventKeys.GetFriendsSummary,
      async (_, account: AccountData) => {
        await FriendsManagement.getSummary(account)
      }
    )

    ipcMain.on(
      ElectronAPIEventKeys.BlockFriends,
      async (
        _,
        account: AccountData,
        friends: Array<EpicFriend | FriendIncoming | FriendOutgoing>,
        origin?: 'incoming' | 'outgoing'
      ) => {
        await FriendsManagement.blockFriends(account, friends, origin)
      }
    )

    ipcMain.on(
      ElectronAPIEventKeys.UnblockFriends,
      async (
        _,
        account: AccountData,
        unblocklist: 'full' | Array<FriendBlock>
      ) => {
        await FriendsManagement.unblock(account, unblocklist)
      }
    )

    ipcMain.on(
      ElectronAPIEventKeys.AddFriends,
      async (
        _,
        account: AccountData,
        friends: Array<EpicFriend>,
        context?: 'incoming'
      ) => {
        await FriendsManagement.addFriends(account, friends, context)
      }
    )

    ipcMain.on(
      ElectronAPIEventKeys.RemoveFriends,
      async (
        _,
        account: AccountData,
        friends: 'full' | Array<EpicFriend>,
        context?: 'incoming' | 'outgoing'
      ) => {
        await FriendsManagement.removeFriends(account, friends, context)
      }
    )

    /**
     * Redeem Codes
     */

    ipcMain.on(
      ElectronAPIEventKeys.RedeemCodesRedeem,
      async (_, accounts: Array<AccountData>, codes: Array<string>) => {
        await RedeemCodes.redeem(accounts, codes)
      },
    )

    /**
     * Accounts
     */

    ipcMain.on(
      ElectronAPIEventKeys.UpdateAccountBasicInfo,
      async (_, account: AccountBasicInfo) => {
        await AccountsManager.add(account)
        MainWindow.instance.webContents.send(
          ElectronAPIEventKeys.ResponseUpdateAccountBasicInfo,
        )
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.DevicesAuthRequestData,
      async (_, account: AccountData) => {
        await DevicesAuthManager.load(account)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.DevicesAuthRemove,
      async (_, account: AccountData, deviceId: string) => {
        await DevicesAuthManager.remove(account, deviceId)
      },
    )

    ipcMain.on(
      ElectronAPIEventKeys.EULAVerificationRequest,
      async (_, accountIds: Array<string>) => {
        await EULATracking.verify(accountIds)
      },
    )

    /**
     * Schedules
     */

    Schedules.add({
      /**
       * Executes in every reset at time: 00:00:10 AM
       * Hour: 00
       * Minute: 00
       * Second: 10
       */
      cronTime: '10 0 0 * * *',
      onTick: () => {
        WorldInfoManager.requestForHome().catch(() => {})
        WorldInfoManager.requestForAdvanceSection().catch(() => {})
      },
    })

    Schedules.add({
      /**
       * Runs: daily every hour
       * Hour: every hour
       * Minute: 1
       */
      cronTime: '1 * * * *',
      onTick: () => {
        ProcessAutoLlamas.start({
          selected: AutoLlamas.getAccounts({
            type: ProcessLlamaType.FreeUpgrade,
          }),
          type: ProcessLlamaType.FreeUpgrade,
        })
      },
    })

    Schedules.add({
      /**
       * Runs: every reset at time: 00:01:00 AM
       * Hour: 0 AM (midnight)
       * Minute: 1
       */
      cronTime: '1 0 * * *',
      onTick: () => {
        ProcessAutoLlamas.start({
          selected: AutoLlamas.getAccounts({
            type: ProcessLlamaType.Survivor,
          }),
          type: ProcessLlamaType.Survivor,
        })
      },
    })

    /**
     * Daily Quests automation: claim and/or replace unwanted daily quests
     * for the accounts selected in the Daily Quests page
     */

    const runAutoDailyQuests = () => DailyQuestsAutomation.run()

    Schedules.add({
      /**
       * Runs: every reset at time: 00:01:00 AM
       * Hour: 0 AM (midnight)
       * Minute: 1
       * Second: 0
       */
      cronTime: '0 1 0 * * *',
      onTick: runAutoDailyQuests,
    })

    // Startup trigger: run once after accounts have loaded
    setTimeout(runAutoDailyQuests, 30_000)
  })

  // Quit when all windows are closed, except on macOS. There, it's common
  // for applications and their menu bar to stay active until the user quits
  // explicitly with Cmd + Q.
  app.on('window-all-closed', () => {
    if (!SystemTray.isActive) {
      MainWindow.closeApp()
    }
  })
  
  app.on('before-quit', () => {
    void CustomStatus.stopAll()
    KeyboardBindings.unregisterAll()
  })

  app.on('activate', async () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      MainWindow.setInstance(await createWindow())
    }
  })

  // In this file you can include the rest of your app's specific main process
  // code. You can also put them in separate files and import them here.
})()

