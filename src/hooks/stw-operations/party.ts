import type { SelectOption } from '../../components/ui/third-party/extended/input-tags'
import type { PartyActionKey } from '../../state/stw-operations/party'

import { useShallow } from 'zustand/react/shallow'

import {
  useClaimRewardsSelectorStore,
  useInviteFriendsSelectorStore,
  useKickAllPartySelectorStore,
  useLeaveMissionSelectorStore,
  useLeavePartySelectorStore,
  usePartyActionsStore,
  usePartyFriendsStore,
  usePartyInviteTagsStore,
} from '../../state/stw-operations/party'

export function usePartyActionSection(key: PartyActionKey) {
  const {
    accounts: selectedAccounts,
    tags: selectedTags,
    claimState,
    updateAccounts,
    updateTags,
    changeClaimState,
  } = usePartyActionsStore(
    useShallow((state) => ({
      accounts: state.sections[key].accounts,
      tags: state.sections[key].tags,
      claimState: state.sections[key].claimState,
      updateAccounts: state.updateAccounts,
      updateTags: state.updateTags,
      changeClaimState: state.changeClaimState,
    })),
  )

  const partyUpdateAccounts = (value: Array<SelectOption>) => {
    updateAccounts(
      key,
      value.map(({ value }) => value),
    )
  }

  const partyUpdateTags = (value: Array<SelectOption>) => {
    updateTags(
      key,
      value.map(({ value }) => value),
    )
  }

  const partyChangeClaimState = (next: boolean) => {
    changeClaimState(key, next)
  }

  return {
    claimState,
    selectedAccounts,
    selectedTags,

    changeClaimState: partyChangeClaimState,
    partyUpdateAccounts,
    partyUpdateTags,
  }
}

export function useClaimRewardsForm() {
  const { setValue, value } = useClaimRewardsSelectorStore()

  return {
    value,

    setValue,
  }
}

export function useKickAllPartyForm() {
  const { changeClaimState, claimState, setValue, value } =
    useKickAllPartySelectorStore()

  return {
    claimState,
    value,

    changeClaimState,
    setValue,
  }
}

export function useInviteFriendsForm() {
  const {
    inviteTags,
    launcherTags,
    sender,
    setInviteTags,
    setLauncherTags,
    setSender,
    setValue,
    value,
  } = useInviteFriendsSelectorStore()
  const hasValues =
    value.length > 0 || launcherTags.length > 0 || inviteTags.length > 0

  return {
    hasValues,
    inviteTags,
    launcherTags,
    sender,
    value,

    setInviteTags,
    setLauncherTags,
    setSender,
    setValue,
  }
}

export function useLeaveMissionForm() {
  const { changeClaimState, claimState, setValue, value } =
    useLeaveMissionSelectorStore()

  return {
    claimState,
    value,

    changeClaimState,
    setValue,
  }
}

export function useLeavePartyForm() {
  const {
    changeClaimState,
    changeRequestInvite,
    claimState,
    requestInvite,
    setValue,
    value,
  } = useLeavePartySelectorStore()

  return {
    claimState,
    requestInvite,
    value,

    changeClaimState,
    changeRequestInvite,
    setValue,
  }
}

export function usePartyFriendsForm() {
  const { friends, increaseInvitations, syncFriends } =
    usePartyFriendsStore()

  return {
    friends,

    increaseInvitations,
    syncFriends,
  }
}

export function usePartyInviteTagsForm() {
  const { inviteTagsRecord, syncInviteTags } = usePartyInviteTagsStore()

  return {
    inviteTagsRecord,

    syncInviteTags,
  }
}