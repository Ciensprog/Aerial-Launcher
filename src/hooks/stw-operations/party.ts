import {
  useClaimRewardsSelectorStore,
  useInviteFriendsSelectorStore,
  useKickAllPartySelectorStore,
  useLeaveMissionSelectorStore,
  useLeavePartySelectorStore,
  usePartyFriendsStore,
  usePartyInviteTagsStore,
} from '../../state/stw-operations/party'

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