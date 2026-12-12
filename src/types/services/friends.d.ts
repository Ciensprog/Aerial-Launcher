import type { StringUnion } from '../utils'

export type EpicAddFriend = {
  accountId: string
  displayName?: string
}

export type EpicFriend = {
  accountId: string
  displayName?: string
  groups: Array<unknown>
  alias: string
  mutual: number
  note: string
  favorite: boolean
  created: string
}

export type FriendIncoming = {
  accountId: string
  displayName?: string
  mutual: number
  favorite: boolean
  created: string
}

export type FriendOutgoing = {
  accountId: string
  displayName?: string
  mutual: number
  favorite: boolean
  created: string
}

export type FriendBlock = {
  accountId: string
  displayName?: string
  created: string
}

export type FriendSuggested = Record<string, unknown>

export type AccountSettings = {
  acceptInvites: StringUnion<'public'>
  mutualPrivacy: StringUnion<'ALL', 'NONE'>
}

export type AccountLimitsReached = {
  incoming: boolean
  outgoing: boolean
  accepted: boolean
}

export type FriendsSummary = {
  friends: Array<EpicFriend>
  incoming: Array<FriendIncoming>
  outgoing: Array<FriendOutgoing>
  blocklist: Array<FriendBlock>
  suggested: Array<FriendSuggested>
  settings: AccountSettings | null
  limitsReached: AccountLimitsReached | null
}

export type PlayerRelationStatus =
  | 'self'
  | 'friend'
  | 'incoming'
  | 'outgoing'
  | 'blocked'
  | 'none'

export type PlayerRelation = {
  status: PlayerRelationStatus
  created: string | null
  alias: string | null
  note: string | null
  mutual: number | null
  favorite: boolean | null
}

export type PlayerLookupResult = {
  error: string | null
  player: {
    accountId: string
    displayName: string | null
    platforms: Array<{ type: string; name: string }>
  } | null
  relation: PlayerRelation | null
}

export type PlayerAction =
  | 'add'
  | 'accept'
  | 'decline'
  | 'cancel'
  | 'remove'
  | 'block'
  | 'unblock'

export type PlayerActionResult = {
  ok: boolean
  error: string | null
  relation: PlayerRelation | null
}

export type FriendsBulkAction =
  | 'remove-friends'
  | 'cancel-outgoing'
  | 'unblock-all'
