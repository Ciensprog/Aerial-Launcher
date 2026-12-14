import type { ComboboxOption } from '../../components/ui/extended/combobox/hooks'
import type { FriendRecord, InviteTagsRecord } from '../../types/friends'

import { create } from 'zustand'

import { localeCompareForSorting } from '../../lib/utils'

export type PartyActionKey = 'kick' | 'claim' | 'leaveParty' | 'leaveMission'

export type PartyActionSectionState = {
  accounts: Array<string>
  tags: Array<string>
  claimState: boolean
}

export type PartyActionsState = {
  sections: Record<PartyActionKey, PartyActionSectionState>

  updateAccounts: (key: PartyActionKey, accounts: Array<string>) => void
  updateTags: (key: PartyActionKey, tags: Array<string>) => void
  changeClaimState: (key: PartyActionKey, claimState: boolean) => void
  removeAccountFromAll: (accountId: string) => void
}

export type PartyCommonSelectorState = {
  value: Array<ComboboxOption>

  setValue: (value: Array<ComboboxOption>) => void
}

export type PartyWithClaimState = PartyCommonSelectorState & {
  claimState: boolean

  changeClaimState: (claimState: boolean) => void
}

export type PartyLeaveState = PartyWithClaimState & {
  requestInvite: boolean

  changeRequestInvite: (requestInvite: boolean) => void
}

export type PartyInviteSelectorState = PartyCommonSelectorState & {
  sender: Array<ComboboxOption>
  launcherTags: Array<ComboboxOption>
  inviteTags: Array<ComboboxOption>

  setSender: (sender: Array<ComboboxOption>) => void
  setLauncherTags: (launcherTags: Array<ComboboxOption>) => void
  setInviteTags: (inviteTags: Array<ComboboxOption>) => void
}

export type PartyFriends = {
  friends: FriendRecord

  increaseInvitations: (accountIds: Array<string>) => void
  syncFriends: (friends: FriendRecord) => void
}

export type PartyInviteTagsState = {
  inviteTagsRecord: InviteTagsRecord

  syncInviteTags: (inviteTags: InviteTagsRecord) => void
}

const defaultPartyActionSection = (): PartyActionSectionState => ({
  accounts: [],
  tags: [],
  claimState: false,
})

export const usePartyActionsStore = create<PartyActionsState>()((set) => ({
  sections: {
    kick: defaultPartyActionSection(),
    claim: defaultPartyActionSection(),
    leaveParty: defaultPartyActionSection(),
    leaveMission: defaultPartyActionSection(),
  },

  updateAccounts: (key, accounts) =>
    set((state) => ({
      sections: {
        ...state.sections,
        [key]: { ...state.sections[key], accounts },
      },
    })),
  updateTags: (key, tags) =>
    set((state) => ({
      sections: {
        ...state.sections,
        [key]: { ...state.sections[key], tags },
      },
    })),
  changeClaimState: (key, claimState) =>
    set((state) => ({
      sections: {
        ...state.sections,
        [key]: { ...state.sections[key], claimState },
      },
    })),
  removeAccountFromAll: (accountId) =>
    set((state) => {
      const next = { ...state.sections }
      ;(Object.keys(next) as Array<PartyActionKey>).forEach((key) => {
        if (next[key].accounts.includes(accountId)) {
          next[key] = {
            ...next[key],
            accounts: next[key].accounts.filter((id) => id !== accountId),
          }
        }
      })
      return { sections: next }
    }),
}))

export const useClaimRewardsSelectorStore =
  create<PartyCommonSelectorState>()((set) => ({
    value: [],

    setValue: (value) => set({ value }),
  }))

export const useKickAllPartySelectorStore = create<PartyWithClaimState>()(
  (set) => ({
    claimState: false,
    value: [],

    changeClaimState: (claimState) => set({ claimState }),
    setValue: (value) => set({ value }),
  }),
)

export const useInviteFriendsSelectorStore =
  create<PartyInviteSelectorState>()((set) => ({
    sender: [],
    launcherTags: [],
    inviteTags: [],
    value: [],

    setSender: (sender) => set({ sender }),
    setLauncherTags: (launcherTags) => set({ launcherTags }),
    setInviteTags: (inviteTags) => set({ inviteTags }),
    setValue: (value) => set({ value }),
  }))

export const useLeaveMissionSelectorStore = create<PartyWithClaimState>()(
  (set) => ({
    claimState: false,
    value: [],

    changeClaimState: (claimState) => set({ claimState }),
    setValue: (value) => set({ value }),
  }),
)

export const useLeavePartySelectorStore = create<PartyLeaveState>()(
  (set) => ({
    claimState: false,
    requestInvite: false,
    value: [],

    changeClaimState: (claimState) => set({ claimState }),
    changeRequestInvite: (requestInvite) => set({ requestInvite }),
    setValue: (value) => set({ value }),
  }),
)

export const usePartyFriendsStore = create<PartyFriends>()((set, get) => ({
  friends: {},

  increaseInvitations: (accountIds) => {
    const friends = get().friends
    const toIncrease: FriendRecord = {}

    accountIds.forEach((accountId) => {
      const current = friends[accountId]

      if (current) {
        toIncrease[accountId] = {
          ...current,
          invitations: current.invitations + 1,
        }
      }
    })

    if (Object.keys(toIncrease).length <= 0) {
      return
    }

    const newValue = {
      ...friends,
      ...toIncrease,
    }

    set({ friends: newValue })
  },
  syncFriends: (newList) => {
    const newValue = Object.entries(newList)
      .toSorted(([, itemA], [, itemB]) =>
        localeCompareForSorting(itemA.displayName, itemB.displayName),
      )
      .reduce((accumulator, [accountId, data]) => {
        accumulator[accountId] = data

        return accumulator
      }, {} as FriendRecord)

    set({ friends: newValue })
  },
}))

export const usePartyInviteTagsStore = create<PartyInviteTagsState>()(
  (set) => ({
    inviteTagsRecord: {},

    syncInviteTags: (newTags) => {
      const ordered = Object.entries(newTags)
        .toSorted(([tagA], [tagB]) => localeCompareForSorting(tagA, tagB))
        .reduce((accumulator, [tagName, entry]) => {
          accumulator[tagName] = {
            color: entry.color ?? null,
            members: entry.members ?? [],
          }

          return accumulator
        }, {} as InviteTagsRecord)

      set({ inviteTagsRecord: ordered })
    },
  }),
)