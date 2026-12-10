import type { AutomationStatusType } from '../config/constants/automation'

export type CustomStatusBackend = 'xmpp' | 'eos'

export type CustomStatusOnlineType = 'online' | 'away'

export type CustomStatusPlatform =
  | 'NONE'
  | 'WIN'
  | 'PSN'
  | 'XBL'
  | 'SWT'
  | 'AND'

export type CustomStatusFileEntry = {
  accountId: string
  statusText: string
  onlineType: CustomStatusOnlineType
  platform: CustomStatusPlatform
  autoOverwrite: boolean
  backend: CustomStatusBackend
}

export type CustomStatusFileRecord = Record<string, CustomStatusFileEntry>

export type CustomStatusUpdatePatch = Partial<{
  statusText: string
  onlineType: CustomStatusOnlineType
  platform: CustomStatusPlatform
  autoOverwrite: boolean
  backend: CustomStatusBackend
}>

export type CustomStatusAccountState = CustomStatusFileEntry & {
  status: AutomationStatusType
  lastError?: string | null
}

export type CustomStatusSnapshot = {
  accounts: Record<string, CustomStatusAccountState>
}