// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts

import { contextBridge } from 'electron'

import * as accountsActions from './preload-actions/accounts'
import * as accountInspectorActions from './preload-actions/account-inspector'
import * as alertsActions from './preload-actions/alerts'
import * as authenticationActions from './preload-actions/authentication'
import * as autoLlamasActions from './preload-actions/auto-llamas'
import * as autoPinUrnsActions from './preload-actions/auto-pin-urns'
import * as automationsActions from './preload-actions/automation'
import * as customizableMenuActions from './preload-actions/customizable-menu'
import * as devicesAuthActions from './preload-actions/devices-auth'
import * as eventActions from './preload-actions/events'
import * as deviceAuthCheckActions from './preload-actions/device-auth-check'
import * as xpTrackerActions from './preload-actions/xp-tracker'
import * as vbucksGrindActions from './preload-actions/vbucks-grind'
import * as keyboardBindingsActions from './preload-actions/keyboard-bindings'
import * as explorerProfilesActions from './preload-actions/explorer-profiles'
import * as friendsActions from './preload-actions/friends'
import * as gamesLauncherActions from './preload-actions/games-launcher'
import * as generalActions from './preload-actions/general'
import * as launcherActions from './preload-actions/launcher'
import * as matchmakingActions from './preload-actions/matchmaking'
import * as mcpActions from './preload-actions/mcp'
import * as partyActions from './preload-actions/party'
import * as redeemCodesActions from './preload-actions/redeem-codes'
import * as requestActions from './preload-actions/requests'
import * as scheduleActions from './preload-actions/schedules'
import * as settingsActions from './preload-actions/settings'
import * as taxiservicesActions from './preload-actions/taxi-service'
import * as vbucksInformationActions from './preload-actions/vbucks-information'
import * as xpBoostsActions from './preload-actions/xpboosts'
import * as worldInfoActions from './preload-actions/world-info'
import * as stwShopGetData from './preload-actions/stw-shop'
import * as customStatusActions from './preload-actions/custom-status'

export const availableElectronAPIs = {
  ...accountsActions,
  ...accountInspectorActions,
  ...alertsActions,
  ...authenticationActions,
  ...autoLlamasActions,
  ...automationsActions,
  ...customizableMenuActions,
  ...autoPinUrnsActions,
  ...devicesAuthActions,
  ...eventActions,
  ...deviceAuthCheckActions,
  ...xpTrackerActions,
  ...vbucksGrindActions,
  ...keyboardBindingsActions,
  ...explorerProfilesActions,
  ...friendsActions,
  ...gamesLauncherActions,
  ...generalActions,
  ...launcherActions,
  ...partyActions,
  ...redeemCodesActions,
  ...matchmakingActions,
  ...mcpActions,
  ...requestActions,
  ...scheduleActions,
  ...settingsActions,
  ...taxiservicesActions,
  ...vbucksInformationActions,
  ...xpBoostsActions,
  ...worldInfoActions,
  ...stwShopGetData,
  ...customStatusActions,
} as const

contextBridge.exposeInMainWorld('electronAPI', availableElectronAPIs)

