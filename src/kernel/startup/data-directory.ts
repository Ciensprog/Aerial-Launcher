import type { AccountList } from '../../types/accounts'
import type { AutoLlamasRecord } from '../../types/auto-llamas'
import type { AutomationAccountFileDataList } from '../../types/automation'
import type { DailyQuestsAutomationConfig } from '../../types/daily-quests'
import type { FriendRecord, InviteTagsRecord } from '../../types/friends'
import type { GroupRecord } from '../../types/groups'
import type {
  AppLanguageSettings,
  CustomizableMenuSettings,
  DevSettings,
  Settings,
} from '../../types/settings'
import type { TagRecord } from '../../types/tags'
import type { TaxiServiceAccountFileDataList } from '../../types/taxi-service'
import type { AutoPinUrnDataList } from '../../types/urns'

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { defaultMissionInterval } from '../../config/constants/automation'
import { defaultClaimingRewardsDelay } from '../../config/constants/mcp'

import { accountListSchema } from '../../lib/validations/schemas/accounts'
import { autoLlamasDataRecordSchema } from '../../lib/validations/schemas/auto-llamas'
import { autoPinUrnsDataSchema } from '../../lib/validations/schemas/auto-pin-urns-data'
import { automationFileSchema } from '../../lib/validations/schemas/automation'
import {
  friendsSchema,
  inviteTagsSchema,
} from '../../lib/validations/schemas/friends'
import { groupsSchema } from '../../lib/validations/schemas/groups'
import { matchmakingsSchema } from '../../lib/validations/schemas/matchmaking'
import {
  appLanguageSchema,
  customizableMenuSettingsSchema,
  devSettingsSchema,
  settingsSchema,
} from '../../lib/validations/schemas/settings'
import { tagsSchema } from '../../lib/validations/schemas/tags'
import { taxiServiceFileSchema } from '../../lib/validations/schemas/taxi-service'

export class DataDirectory {
  private static devPrefix = 'dev-'

  /**
   * Folders
   */

  private static dataDirectoryPath = path.join(
    `${process.env.APPDATA}`,
    'aerial-launcher-data',
  )

  private static worldInfoDirectoryPath = path.join(
    DataDirectory.dataDirectoryPath,
    'world-info',
  )

  /**
   * Files
   */

  private static accountsFilePath = MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? path.join(
        DataDirectory.dataDirectoryPath,
        `${DataDirectory.devPrefix}accounts.json`,
      )
    : path.join(DataDirectory.dataDirectoryPath, 'accounts.json')
  private static accountsDefaultData: AccountList = []

  private static appLanguageFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'i18n.json',
  )

  private static settingsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'settings.json',
  )
  private static settingsDefaultData: Settings = {
    autoDailyQuests: true,
    claimingRewards: `${defaultClaimingRewardsDelay}`,
    clearBrXpRewards: true,
    customProcess: 'FortniteClient-Win64-Shipping.exe',
    helperAccountId: '',
    missionInterval: `${defaultMissionInterval}`,
    path: 'C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Binaries\\Win64',
    epicGamesDir: 'C:\\Program Files\\Epic Games',
    epicGamesExtraDirs: [],
    systemTray: false,
    userAgent: 'Fortnite/++Fortnite+Release-43.10-CL-60118918-Windows',
  }

  private static devSettingsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'dev-settings.json',
  )
  private static devSettingsDefaultData: DevSettings = {}

  private static customizableMenuSettingsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'customizable-menu.json',
  )
  private static customizableMenuSettingsDefaultData: CustomizableMenuSettings =
    {}

  private static tagsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'tags.json',
  )
  private static tagsDefaultData: TagRecord = {}

  private static groupsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'groups.json',
  )
  private static groupsDefaultData: GroupRecord = {}

  private static friendsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'friends.json',
  )
  private static friendsDefaultData: FriendRecord = {}
  
  static inviteTagsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'invite-tags.json',
  )
  private static inviteTagsDefaultData: InviteTagsRecord = {}

  static matchmakingFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'matchmaking.json',
  )
  private static matchmakingDefaultData: Array<unknown> = []

  static automationFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'automation.json',
  )
  private static automationDefaultData: AutomationAccountFileDataList = {}

  static taxiServiceFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'taxi-service.json',
  )
  private static taxiServiceDefaultData: TaxiServiceAccountFileDataList =
    {}

  static urnsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'urns.json',
  )
  private static urnsDefaultData: AutoPinUrnDataList = {}

  static autoLlamasFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'auto-llamas.json',
  )
  private static autoLlamasDefaultData: AutoLlamasRecord = {}

  static dailyQuestsFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'daily-quests.json',
  )
  private static dailyQuestsDefaultData: DailyQuestsAutomationConfig = {
    autoClaim: false,
    autoReplace: false,
    accounts: [],
    tags: [],
    accountIds: [],
    replaceQuests: [],
  }

  static miniBossesFilePath = path.join(
    DataDirectory.dataDirectoryPath,
    'mini-bosses.json',
  )
  private static miniBossesDefaultData: AutoPinUrnDataList = {}

  /**
   * Get default values
   */

  static getSettingsDefaultData() {
    return DataDirectory.settingsDefaultData
  }

  static getDevSettingsDefaultData() {
    return DataDirectory.devSettingsDefaultData
  }

  static getCustomizableMenuSettingsDefaultData() {
    return DataDirectory.customizableMenuSettingsDefaultData
  }

  /**
   * Get Path
   */

  static getDataDirectoryPath() {
    return DataDirectory.dataDirectoryPath
  }

  static getAppLanguageDirectoryPath() {
    return DataDirectory.appLanguageFilePath
  }

  static getWorldInfoDirectoryPath() {
    return DataDirectory.worldInfoDirectoryPath
  }

  /**
   * Create data directory and accounts.json
   */
  static async createDataResources() {
    await DataDirectory.checkOrCreateDataDirectory()
    await DataDirectory.checkOrCreateWorldInfoDirectory()
    await DataDirectory.getOrCreateAccountsJsonFile()
    await DataDirectory.getOrCreateSettingsJsonFile()
    await DataDirectory.getOrCreateCustomizableMenuSettingsJsonFile()
    await DataDirectory.getOrCreateTagsJsonFile()
    await DataDirectory.getOrCreateGroupsJsonFile()
    await DataDirectory.getOrCreateFriendsJsonFile()
	await DataDirectory.getOrCreateInviteTagsJsonFile()
    await DataDirectory.getOrCreateMatchmakingJsonFile()
    await DataDirectory.getOrCreateAutomationJsonFile()
    await DataDirectory.getOrCreateTaxiServiceJsonFile()
    await DataDirectory.getOrCreateUrnsJsonFile()
    await DataDirectory.getOrCreateAutoLlamasJsonFile()
    await DataDirectory.getOrCreateMiniBossesJsonFile()
    await DataDirectory.getOrCreateDailyQuestsJsonFile()
  }

  /**
   * Get data from accounts.json
   */
  static async getAccountsFile(): Promise<{ accounts: AccountList }> {
    const result = await DataDirectory.getOrCreateAccountsJsonFile()

    try {
      const list = accountListSchema.safeParse(JSON.parse(result))
      const accounts = list.success ? list.data : []

      return { accounts }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { accounts: DataDirectory.accountsDefaultData }
  }

  /**
   * Get data from i18n.json
   */
  static async getAppLanguageFile(): Promise<AppLanguageSettings | null> {
    const checkFile = () =>
      readFile(DataDirectory.appLanguageFilePath, {
        encoding: 'utf8',
      })
    let data: AppLanguageSettings | null = null

    try {
      const result = await checkFile()
      const settings = appLanguageSchema.safeParse(JSON.parse(result))

      if (settings.success) {
        data = settings.data
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return data
  }

  /**
   * Get data from settings.json
   */
  static async getSettingsFile(): Promise<{ settings: Settings }> {
    const result = await DataDirectory.getOrCreateSettingsJsonFile()

    try {
      const list = settingsSchema.safeParse(JSON.parse(result))
      const settings = list.success
        ? list.data
        : DataDirectory.settingsDefaultData

      return { settings }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { settings: DataDirectory.settingsDefaultData }
  }

  /**
   * Get data from dev-settings.json
   */
  static async getDevSettingsFile(): Promise<{
    devSettings: DevSettings
  }> {
    try {
      const result = await readFile(DataDirectory.devSettingsFilePath, {
        encoding: 'utf8',
      })
      const list = devSettingsSchema.safeParse(JSON.parse(result))
      const devSettings = list.success
        ? list.data
        : DataDirectory.devSettingsDefaultData

      return { devSettings }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { devSettings: DataDirectory.devSettingsDefaultData }
  }

  /**
   * Get data from customizable-menu.json
   */
  static async getCustomizableMenuSettingsFile(): Promise<{
    customizableMenu: CustomizableMenuSettings
  }> {
    const result =
      await DataDirectory.getOrCreateCustomizableMenuSettingsJsonFile()

    try {
      const list = customizableMenuSettingsSchema.safeParse(
        JSON.parse(result),
      )
      const customizableMenu = list.success
        ? list.data
        : DataDirectory.customizableMenuSettingsDefaultData

      return { customizableMenu }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return {
      customizableMenu: DataDirectory.customizableMenuSettingsDefaultData,
    }
  }

  /**
   * Get data from tags.json
   */
  static async getTagsFile(): Promise<{ tags: TagRecord }> {
    const result = await DataDirectory.getOrCreateTagsJsonFile()

    try {
      const list = tagsSchema.safeParse(JSON.parse(result))
      const tags = list.success ? list.data : DataDirectory.tagsDefaultData

      return { tags }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { tags: DataDirectory.tagsDefaultData }
  }

  /**
   * Get data from groups.json
   */
  static async getGroupsFile(): Promise<{ groups: GroupRecord }> {
    const result = await DataDirectory.getOrCreateGroupsJsonFile()

    try {
      const list = groupsSchema.safeParse(JSON.parse(result))
      const groups = list.success
        ? list.data
        : DataDirectory.groupsDefaultData

      return { groups }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { groups: DataDirectory.groupsDefaultData }
  }

  /**
   * Get data from friends.json
   */
  static async getFriendsFile(): Promise<{ friends: FriendRecord }> {
    const result = await DataDirectory.getOrCreateFriendsJsonFile()

    try {
      const list = friendsSchema.safeParse(JSON.parse(result))
      const friends = list.success
        ? list.data
        : DataDirectory.friendsDefaultData

      return { friends }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { friends: DataDirectory.friendsDefaultData }
  }
  
  /**
   * Get data from invite-tags.json
   */
  static async getInviteTagsFile(): Promise<{
    inviteTags: InviteTagsRecord
  }> {
    const result = await DataDirectory.getOrCreateInviteTagsJsonFile()

    try {
      const list = inviteTagsSchema.safeParse(JSON.parse(result))
      const inviteTags = list.success
        ? list.data
        : DataDirectory.inviteTagsDefaultData

      return { inviteTags }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { inviteTags: DataDirectory.inviteTagsDefaultData }
  }

  /**
   * Get data from matchmaking.json
   */
  static async getMatchmakingFile(): Promise<{
    matchmaking: Array<unknown>
  }> {
    const result = await DataDirectory.getOrCreateMatchmakingJsonFile()

    try {
      const list = matchmakingsSchema.safeParse(JSON.parse(result))
      const matchmaking = list.success
        ? list.data
        : DataDirectory.matchmakingDefaultData

      return { matchmaking }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { matchmaking: DataDirectory.matchmakingDefaultData }
  }

  /**
   * Get data from automation.json
   */
  static async getAutomationFile(): Promise<{
    automation: AutomationAccountFileDataList
  }> {
    const result = await DataDirectory.getOrCreateAutomationJsonFile()

    try {
      const list = automationFileSchema.safeParse(JSON.parse(result))
      const automation = list.success
        ? list.data
        : DataDirectory.automationDefaultData

      return { automation }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { automation: DataDirectory.automationDefaultData }
  }

  /**
   * Get data from taxi-service.json
   */
  static async getTaxiServiceFile(): Promise<{
    taxiService: TaxiServiceAccountFileDataList
  }> {
    const result = await DataDirectory.getOrCreateTaxiServiceJsonFile()

    try {
      const list = taxiServiceFileSchema.safeParse(JSON.parse(result))
      const taxiService = list.success
        ? list.data
        : DataDirectory.taxiServiceDefaultData

      return { taxiService }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { taxiService: DataDirectory.taxiServiceDefaultData }
  }

  /**
   * Get data from urns.json
   */
  static async getUrnsFile(): Promise<{
    urns: AutoPinUrnDataList
  }> {
    const result = await DataDirectory.getOrCreateUrnsJsonFile()

    try {
      const list = autoPinUrnsDataSchema.safeParse(JSON.parse(result))
      const urns = list.success ? list.data : DataDirectory.urnsDefaultData

      return { urns }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { urns: DataDirectory.urnsDefaultData }
  }

  /**
   * Get data from auto-llamas.json
   */
  static async getAutoLlamasFile(): Promise<{
    autoLlamas: AutoLlamasRecord
  }> {
    const result = await DataDirectory.getOrCreateAutoLlamasJsonFile()

    try {
      const list = autoLlamasDataRecordSchema.safeParse(JSON.parse(result))
      const autoLlamas = list.success
        ? list.data
        : DataDirectory.autoLlamasDefaultData

      return { autoLlamas }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { autoLlamas: DataDirectory.autoLlamasDefaultData }
  }

  /**
   * Get data from mini-bosses.json
   */
  static async getMiniBossesFile(): Promise<{
    miniBosses: AutoPinUrnDataList
  }> {
    const result = await DataDirectory.getOrCreateMiniBossesJsonFile()

    try {
      const list = autoPinUrnsDataSchema.safeParse(JSON.parse(result))
      const miniBosses = list.success
        ? list.data
        : DataDirectory.miniBossesDefaultData

      return { miniBosses }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    return { miniBosses: DataDirectory.miniBossesDefaultData }
  }

  /**
   * Update accounts.json
   */
  static async updateAccountsFile(data: AccountList) {
    await DataDirectory.updateJsonFile(
      DataDirectory.accountsFilePath,
      data,
    )
  }

  /**
   * Update settings.json
   */
  static async updateSettingsFile(data: Settings) {
    await DataDirectory.updateJsonFile(
      DataDirectory.settingsFilePath,
      data,
    )
  }

  /**
   * Update settings.json
   */
  static async updateCustomizableMenuSettingsFile(
    data: CustomizableMenuSettings,
  ) {
    await DataDirectory.updateJsonFile(
      DataDirectory.customizableMenuSettingsFilePath,
      data,
    )
  }

  /**
   * Update tags.json
   */
  static async updateTagsFile(data: TagRecord) {
    await DataDirectory.updateJsonFile(DataDirectory.tagsFilePath, data)
  }

  /**
   * Update groups.json
   */
  static async updateGroupsFile(data: GroupRecord) {
    await DataDirectory.updateJsonFile(DataDirectory.groupsFilePath, data)
  }

  /**
   * Update friends.json
   */
  static async updateFriendsFile(data: FriendRecord) {
    await DataDirectory.updateJsonFile(DataDirectory.friendsFilePath, data)
  }
  
  /**
   * Update invite-tags.json
   */
  static async updateInviteTagsFile(data: InviteTagsRecord) {
    await DataDirectory.updateJsonFile(
      DataDirectory.inviteTagsFilePath,
      data,
    )
  }

  /**
   * Update matchmaking.json
   */
  static async updateMatchmakingFile(data: Array<unknown>) {
    await DataDirectory.updateJsonFile(
      DataDirectory.matchmakingFilePath,
      data,
    )
  }

  /**
   * Update automation.json
   */
  static async updateAutomationFile(data: AutomationAccountFileDataList) {
    await DataDirectory.updateJsonFile(
      DataDirectory.automationFilePath,
      data,
    )
  }

  /**
   * Update taxi-service.json
   */
  static async updateTaxiServiceFile(
    data: TaxiServiceAccountFileDataList,
  ) {
    await DataDirectory.updateJsonFile(
      DataDirectory.taxiServiceFilePath,
      data,
    )
  }

  /**
   * Update urns.json
   */
  static async updateUrnsFile(data: AutoPinUrnDataList) {
    await DataDirectory.updateJsonFile(DataDirectory.urnsFilePath, data)
  }

  /**
   * Update auto-llamas.json
   */
  static async updateAutoLlamasFile(data: AutoLlamasRecord) {
    await DataDirectory.updateJsonFile(
      DataDirectory.autoLlamasFilePath,
      data,
    )
  }

  /**
   * Update mini-bosses.json
   */
  static async updateMiniBossesFile(data: AutoPinUrnDataList) {
    await DataDirectory.updateJsonFile(
      DataDirectory.miniBossesFilePath,
      data,
    )
  }

  /**
   * Creating World Info directory
   */
  static async checkOrCreateWorldInfoDirectory() {
    const checkDirectory = () =>
      readdir(DataDirectory.worldInfoDirectoryPath)

    try {
      await checkDirectory()

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      await mkdir(DataDirectory.worldInfoDirectoryPath)
    }

    return DataDirectory.worldInfoDirectoryPath
  }

  /**
   * Creating data directory
   */
  private static async checkOrCreateDataDirectory() {
    const checkDirectory = () => readdir(DataDirectory.dataDirectoryPath)

    try {
      await checkDirectory()

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      await mkdir(DataDirectory.dataDirectoryPath)
    }

    return DataDirectory.dataDirectoryPath
  }

  /**
   * Creating accounts.json
   */
  private static async getOrCreateAccountsJsonFile() {
    const initialData = DataDirectory.accountsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.accountsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating settings.json
   */
  private static async getOrCreateSettingsJsonFile() {
    const initialData = DataDirectory.settingsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.settingsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating customizable-menu.json
   */
  private static async getOrCreateCustomizableMenuSettingsJsonFile() {
    const initialData = DataDirectory.customizableMenuSettingsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.customizableMenuSettingsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating tags.json
   */
  private static async getOrCreateTagsJsonFile() {
    const initialData = DataDirectory.tagsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.tagsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating groups.json
   */
  private static async getOrCreateGroupsJsonFile() {
    const initialData = DataDirectory.groupsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.groupsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating friends.json
   */
  private static async getOrCreateFriendsJsonFile() {
    const initialData = DataDirectory.friendsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.friendsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }
  
  /**
   * Creating invite-tags.json
   */
  private static async getOrCreateInviteTagsJsonFile() {
    const initialData = DataDirectory.inviteTagsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.inviteTagsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating matchmaking.json
   */
  private static async getOrCreateMatchmakingJsonFile() {
    const initialData = DataDirectory.matchmakingDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.matchmakingFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating automation.json
   */
  private static async getOrCreateAutomationJsonFile() {
    const initialData = DataDirectory.automationDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.automationFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating taxi-service.json
   */
  private static async getOrCreateTaxiServiceJsonFile() {
    const initialData = DataDirectory.taxiServiceDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.taxiServiceFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating urns.json
   */
  private static async getOrCreateUrnsJsonFile() {
    const initialData = DataDirectory.urnsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.urnsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating auto-llamas.json
   */
  private static async getOrCreateAutoLlamasJsonFile() {
    const initialData = DataDirectory.autoLlamasDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.autoLlamasFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating daily-quests.json
   */
  private static async getOrCreateDailyQuestsJsonFile() {
    const initialData = DataDirectory.dailyQuestsDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.dailyQuestsFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Get data from daily-quests.json (Daily Quests automation)
   */
  static async getDailyQuestsFile(): Promise<DailyQuestsAutomationConfig> {
    const defaults = DataDirectory.dailyQuestsDefaultData

    try {
      const result = await DataDirectory.getOrCreateDailyQuestsJsonFile()
      const data = JSON.parse(result) as Partial<DailyQuestsAutomationConfig>
      const toStrings = (value: unknown) =>
        Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string')
          : []

      return {
        autoClaim: data.autoClaim === true,
        autoReplace: data.autoReplace === true,
        accounts: toStrings(data.accounts),
        tags: toStrings(data.tags),
        accountIds: toStrings(data.accountIds),
        replaceQuests: toStrings(data.replaceQuests),
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return { ...defaults }
    }
  }

  /**
   * Update daily-quests.json
   */
  static async updateDailyQuestsFile(data: DailyQuestsAutomationConfig) {
    await DataDirectory.updateJsonFile(DataDirectory.dailyQuestsFilePath, data)
  }

  /**
   * Creating mini-bosses.json
   */
  private static async getOrCreateMiniBossesJsonFile() {
    const initialData = DataDirectory.miniBossesDefaultData

    return await DataDirectory.getOrCreateJsonFile(
      DataDirectory.miniBossesFilePath,
      {
        defaults: {
          rawString: JSON.stringify(initialData),
          value: initialData,
        },
      },
    )
  }

  /**
   * Creating json file
   */
  private static async getOrCreateJsonFile(
    currentPath: string,
    config: {
      defaults: {
        rawString: string
        value: unknown
      }
    },
  ) {
    const checkFile = () =>
      readFile(currentPath, {
        encoding: 'utf8',
      })
    let result: string | undefined

    try {
      result = await checkFile()

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      await writeFile(
        currentPath,
        JSON.stringify(config.defaults.value, null, 2),
        {
          encoding: 'utf8',
        },
      )
      result = await checkFile()
    }

    return result ?? config.defaults.rawString
  }

  /**
   * Update json file
   */
  private static async updateJsonFile<Data>(
    currentPath: string,
    data: Data,
  ) {
    if (!data) {
      return
    }

    try {
      await writeFile(currentPath, JSON.stringify(data ?? [], null, 2), {
        encoding: 'utf8',
      })

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }
  }
}
