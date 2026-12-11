import type {
  ComboboxOption,
  ComboboxProps,
} from '../../../components/ui/extended/combobox/hooks'
import type { PartyCommonSelectorState } from '../../../state/stw-operations/party'
import type { AccountData } from '../../../types/accounts'
import type { InviteTagsRecord } from '../../../types/friends'

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BulkTags, getBulkTags } from '../../../config/constants/tags'

import { useGetAccounts } from '../../../hooks/accounts'
import { useGetGroups } from '../../../hooks/groups'
import { useClaimedRewards } from '../../../hooks/stw-operations/claimed-rewards'
import {
  useInviteFriendsForm,
  usePartyFriendsForm,
  usePartyInviteTagsForm,
} from '../../../hooks/stw-operations/party'
import { useGetTags } from '../../../hooks/tags'
import { useInviteFriendsSelectorStore } from '../../../state/stw-operations/party'

import { checkIfCustomDisplayNameIsValid } from '../../../lib/validations/properties'
import { toast } from '../../../lib/notifications'
import { parseCustomDisplayName } from '../../../lib/utils'

export function useComboboxAccounts({
  value,
}: Pick<PartyCommonSelectorState, 'value'>) {
  const { accountsArray } = useGetAccounts()
  const { getGroupTagsByAccountId } = useGetGroups()

  const hasValues = value.length > 0

  const options: Array<ComboboxOption> = accountsArray.map((account) => {
    const _keys: Array<string> = [account.displayName]
    const provider = account.provider ?? ''
    const tags = getGroupTagsByAccountId(account.accountId)

    if (checkIfCustomDisplayNameIsValid(account.customDisplayName)) {
      _keys.push(account.customDisplayName)
    }

    if (provider !== '') {
      _keys.push(provider)
    }

    if (tags.length > 0) {
      tags.forEach((tagName) => {
        _keys.push(tagName)
      })
    }

    return {
      label: parseCustomDisplayName(account)!,
      value: account.accountId,
      keywords: _keys,
    }
  })

  const customFilter: ComboboxProps['customFilter'] = (
    _value,
    search,
    keywords,
  ) => {
    const _search = search.toLowerCase().trim()
    const _keys =
      keywords &&
      keywords.some((keyword) =>
        keyword.toLowerCase().trim().includes(_search),
      )

    return _keys ? 1 : 0
  }

  return {
    hasValues,
    options,

    customFilter,
  }
}

export function useKickActions({
  callbackName,
  claimState,
  requestInvite = false,
  value,
}: {
  callbackName:
    | 'notificationKick'
    | 'notificationLeave'
    | 'notificationLeaveMission'
  claimState: boolean
  requestInvite?: boolean
  value: Array<ComboboxOption>
}) {
  const { t } = useTranslation(['stw-operations'])

  const { accountsArray, accountList } = useGetAccounts()
  const [isPending, setIsPending] = useState(false)

  useEffect(() => {
    const listener = window.electronAPI[callbackName](async (total) => {
      setIsPending(false)

      const section =
        callbackName === 'notificationLeave'
          ? 'leave'
          : callbackName === 'notificationLeaveMission'
            ? 'leave-mission'
            : 'kick'

      toast(
        total === 0
          ? t(`party.${section}.notifications.nothing`)
          : t(`party.${section}.notifications.success`, {
              total,
            }),
      )
    })

    return () => {
      listener.removeListener()
    }
  }, [])

  const onKick = (isLeave?: true) => () => {
    if (isPending) {
      return
    }

    const accounts = value
      .map((option) => accountList[option.value])
      .filter((account) => account !== undefined)

    if (accounts.length > 0) {
      setIsPending(true)

      if (isLeave) {
        window.electronAPI.leaveParty(
          accounts,
          accountsArray,
          claimState,
          requestInvite,
        )
      } else {
        window.electronAPI.kickPartyMembers(
          accounts[0],
          accountsArray,
          claimState,
        )
      }
    }
  }

  return {
    isPending,

    onKick,
  }
}

export function useClaimActions({
  value,
}: {
  value: Array<ComboboxOption>
}) {
  const { t } = useTranslation(['stw-operations'])

  const { accountList } = useGetAccounts()
  const [isPending, setIsPending] = useState(false)

  useEffect(() => {
    const listener = window.electronAPI.notificationClaimRewards(
      async () => {
        setIsPending(false)

        toast(t('party.claim.notifications.success'))
      }
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  const onClaim = () => {
    if (isPending) {
      return
    }

    const accounts = value
      .map((option) => accountList[option.value])
      .filter((account) => account !== undefined)

    if (accounts.length > 0) {
      setIsPending(true)

      window.electronAPI.claimRewards(accounts)
    }
  }

  return {
    isPending,

    onClaim,
  }
}

export function useClaimedRewardsNotifications() {
  const { updateData } = useClaimedRewards()

  useEffect(() => {
    const listener = window.electronAPI.notificationClaimedRewards(
      async (notifications) => {
        updateData(notifications)
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])
}

export type FriendMetaInfo = {
  accountId: string
  displayName: string
  nickname: string
  effectiveLabel: string
  inviteTags: Array<string>
}

export type ResolvedRecipient = {
  accountId: string
  label: string
}

export function useInviteActions({
  senderAccount,
}: {
  senderAccount: AccountData | null
}) {
  const { t } = useTranslation(['stw-operations'])

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isInviting, setIsInviting] = useState(false)
  const [inputSearchValue, setInputSearchValue] = useState('')
  const { accountList, accountsArray } = useGetAccounts()
  const { getGroupTagsByAccountId } = useGetGroups()
  const { tagsArray } = useGetTags()
  const { friends } = usePartyFriendsForm()
  const { inviteTagsRecord, syncInviteTags } = usePartyInviteTagsForm()
  const {
    inviteTags: selectedInviteTagOptions,
    launcherTags: selectedLauncherTagOptions,
    setInviteTags: setSelectedInviteTagOptions,
    setValue,
    value,
  } = useInviteFriendsForm()

  const bulkTags = useMemo(() => getBulkTags(), [])

  // Load independent invite-tags.json on mount and subscribe to updates
  useEffect(() => {
    const listener = window.electronAPI.notificationLoadInviteTags(
      async (loadedTags) => {
        syncInviteTags(loadedTags)

        const currentSelected =
          useInviteFriendsSelectorStore.getState().inviteTags
        const filtered = currentSelected.filter(
          (item) => loadedTags[item.value] !== undefined,
        )
        if (filtered.length !== currentSelected.length) {
          setSelectedInviteTagOptions(filtered)
        }
      },
    )

    window.electronAPI.loadInviteTags()

    return () => {
      listener.removeListener()
    }
  }, [])

  // Resolve a member string (accountId, displayName, or nickname) against friends.json
  const friendLookup = useMemo(() => {
    const byKey = new Map<string, string>()

    Object.values(friends).forEach((friend) => {
      byKey.set(friend.accountId.trim().toLowerCase(), friend.accountId)
      byKey.set(friend.displayName.trim().toLowerCase(), friend.accountId)
      if (friend.nickname?.trim()) {
        byKey.set(friend.nickname.trim().toLowerCase(), friend.accountId)
      }
    })

    return byKey
  }, [friends])

  // Independent invite tags resolved to friend accountIds
  const { inviteTagMembersByName, inviteTagOptions, inviteTagsByFriendId } =
    useMemo(() => {
      const membersMap: Record<string, Array<string>> = {}
      const friendTagsMap: Record<string, Array<string>> = {}

      const options: Array<ComboboxOption> = Object.entries(
        inviteTagsRecord,
      ).map(([tagName, entry]) => {
        const resolvedIds = [
          ...new Set(
            (entry.members ?? [])
              .map((raw) => friendLookup.get(raw.trim().toLowerCase()))
              .filter((id): id is string => Boolean(id)),
          ),
        ]

        membersMap[tagName] = resolvedIds

        resolvedIds.forEach((accountId) => {
          const list = friendTagsMap[accountId] ?? []
          if (!list.includes(tagName)) {
            list.push(tagName)
          }
          friendTagsMap[accountId] = list
        })

        return {
          label: `${tagName} (${resolvedIds.length})`,
          value: tagName,
          keywords: [tagName],
        }
      })

      return {
        inviteTagMembersByName: membersMap,
        inviteTagOptions: options,
        inviteTagsByFriendId: friendTagsMap,
      }
    }, [inviteTagsRecord, friendLookup])

  // Launcher tags resolved to registered launcher accounts (excluding sender)
  const { launcherTagAccountsByName, launcherTagOptions } = useMemo(() => {
    const accountsMap: Record<string, Array<AccountData>> = {}

    const options: Array<ComboboxOption> = tagsArray.map(([tagName]) => {
      const normalized = tagName.trim().toLowerCase() as BulkTags
      const isBulk = bulkTags.includes(normalized)

      const matchedAccounts = accountsArray.filter((account) => {
        if (senderAccount && account.accountId === senderAccount.accountId) {
          return false
        }

        if (isBulk) {
          return true
        }

        const accTags = getGroupTagsByAccountId(account.accountId)
        return accTags.includes(tagName)
      })

      accountsMap[tagName] = matchedAccounts

      return {
        label: `${tagName} (${matchedAccounts.length})`,
        value: tagName,
        keywords: [tagName],
      }
    })

    return {
      launcherTagAccountsByName: accountsMap,
      launcherTagOptions: options,
    }
  }, [
    tagsArray,
    bulkTags,
    accountsArray,
    senderAccount,
    getGroupTagsByAccountId,
  ])

  const { friendMetaById, friendOptions } = useMemo(() => {
    const metaMap: Record<string, FriendMetaInfo> = {}

    const options: Array<ComboboxOption> = Object.values(friends)
      .toSorted((itemA, itemB) => itemB.invitations - itemA.invitations)
      .map((item) => {
        const linkedAccount = accountList[item.accountId]
        const inheritedNick =
          linkedAccount &&
          checkIfCustomDisplayNameIsValid(linkedAccount.customDisplayName)
            ? linkedAccount.customDisplayName.trim()
            : ''
        const explicitNick = item.nickname?.trim() ?? ''
        const effectiveLabel =
          explicitNick || inheritedNick || item.displayName

        const assignedInviteTags = inviteTagsByFriendId[item.accountId] ?? []

        metaMap[item.accountId] = {
          accountId: item.accountId,
          displayName: item.displayName,
          nickname: explicitNick,
          effectiveLabel,
          inviteTags: assignedInviteTags,
        }

        const keywords = [item.displayName]
        if (explicitNick) {
          keywords.push(explicitNick)
        }
        if (inheritedNick && inheritedNick !== explicitNick) {
          keywords.push(inheritedNick)
        }
        assignedInviteTags.forEach((tag) => keywords.push(tag))

        return {
          keywords,
          label: effectiveLabel,
          value: item.accountId,
        }
      })

    return {
      friendMetaById: metaMap,
      friendOptions: options,
    }
  }, [friends, accountList, inviteTagsByFriendId])

  // Final deduplicated recipients combining: Friends + Launcher Tags + Invite Tags
  const resolvedRecipients = useMemo<Array<ResolvedRecipient>>(() => {
    const map = new Map<string, string>()
    const senderId = senderAccount?.accountId

    // 1) Individually selected friends
    value.forEach((option) => {
      if (option.value !== senderId) {
        const meta = friendMetaById[option.value]
        map.set(option.value, meta?.effectiveLabel ?? option.label)
      }
    })

    // 2) Registered accounts from selected Launcher Tags
    selectedLauncherTagOptions.forEach((tagOpt) => {
      const matched = launcherTagAccountsByName[tagOpt.value] ?? []
      matched.forEach((account) => {
        if (account.accountId !== senderId && !map.has(account.accountId)) {
          map.set(
            account.accountId,
            parseCustomDisplayName(account) ?? account.displayName,
          )
        }
      })
    })

    // 3) Friends from selected Independent Invite Tags
    selectedInviteTagOptions.forEach((tagOpt) => {
      const memberIds = inviteTagMembersByName[tagOpt.value] ?? []
      memberIds.forEach((accountId) => {
        if (accountId !== senderId && !map.has(accountId)) {
          const meta = friendMetaById[accountId]
          map.set(accountId, meta?.effectiveLabel ?? accountId)
        }
      })
    })

    return [...map.entries()].map(([accountId, label]) => ({
      accountId,
      label,
    }))
  }, [
    senderAccount,
    value,
    selectedLauncherTagOptions,
    selectedInviteTagOptions,
    friendMetaById,
    launcherTagAccountsByName,
    inviteTagMembersByName,
  ])

  useEffect(() => {
    const listener = window.electronAPI.notificationAddNewFriend(
      async ({ data, displayName, errorMessage, success }) => {
        if (success) {
          setInputSearchValue('')

          if (data) {
            const currentValue =
              useInviteFriendsSelectorStore.getState().value
            if (!currentValue.some((item) => item.value === data.accountId)) {
              setValue([
                ...currentValue,
                {
                  keywords: [data.displayName],
                  label: data.displayName,
                  value: data.accountId,
                },
              ])
            }
          }
        }

        setIsSubmitting(false)

        toast(
          success
            ? t('party.friends.notifications.added.success', {
                name: displayName,
              })
            : errorMessage
              ? errorMessage
              : t('party.friends.notifications.added.default-error', {
                  name: displayName,
                }),
        )
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  useEffect(() => {
    const listener = window.electronAPI.notificationUpdateFriend(
      async ({ accountId, displayName, nickname, status, tags }) => {
        setIsSubmitting(false)

        if (status) {
          const currentValue =
            useInviteFriendsSelectorStore.getState().value
          const nextLabel = nickname || displayName

          if (currentValue.some((item) => item.value === accountId)) {
            setValue(
              currentValue.map((item) =>
                item.value === accountId
                  ? {
                      ...item,
                      label: nextLabel,
                      keywords: [displayName, nickname, ...tags].filter(
                        Boolean,
                      ),
                    }
                  : item,
              ),
            )
          }

          toast(`Updated: ${nextLabel}`)
        } else {
          toast('Failed to update friend.')
        }
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  useEffect(() => {
    const listener = window.electronAPI.notificationRemoveFriend(
      async ({ accountId, displayName, status }) => {
        if (status && accountId) {
          const currentValue =
            useInviteFriendsSelectorStore.getState().value
          setValue(
            currentValue.filter((item) => item.value !== accountId),
          )
        }

        setIsSubmitting(false)

        toast(
          status
            ? t('party.friends.notifications.remove.success', {
                name: displayName,
              })
            : t('party.friends.notifications.remove.default-error', {
                name: displayName,
              }),
        )
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  useEffect(() => {
    const listener = window.electronAPI.notificationInvite(
      async (response) => {
        setIsInviting(false)

        if (response.length <= 0) {
          toast(t('party.friends.notifications.invite.error'))
        } else {
          const totalInvitations = response.filter(
            (item) => item.type === 'invite',
          ).length
          const totalFriendRequests = response.filter(
            (item) => item.type === 'friend-request',
          ).length
          const messages: Array<string> = []

          if (totalInvitations > 0) {
            messages.push(
              t('party.friends.notifications.invite.sent', {
                count: totalInvitations,
              }),
            )
          }

          if (totalFriendRequests > 0) {
            messages.push(
              t('party.friends.notifications.request.sent', {
                count: totalFriendRequests,
              }),
            )
          }

          toast(messages.join('. '))
        }
      },
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  const handleAddNewFriend = (displayName: string) => () => {
    const cleanName = displayName.trim()
    const lookupAccount = senderAccount ?? accountsArray[0] ?? null
    if (isSubmitting || !lookupAccount || !cleanName) {
      return
    }

    setIsSubmitting(true)

    window.electronAPI.addNewFriend(lookupAccount, cleanName)
  }

  const handleUpdateFriend = (data: {
    accountId: string
    nickname: string
    tags: Array<string>
  }) => {
    if (isSubmitting) {
      return
    }

    setIsSubmitting(true)

    window.electronAPI.updateFriend(data)
  }

  const handleSaveInviteTag = ({
    color,
    name,
    previousName,
  }: {
    name: string
    color: string | null
    previousName?: string | null
  }) => {
    const cleanName = name.trim()
    if (!cleanName) {
      return
    }

    const next: InviteTagsRecord = { ...inviteTagsRecord }
    const existingMembers = previousName
      ? (next[previousName]?.members ?? [])
      : (next[cleanName]?.members ?? [])

    if (previousName && previousName !== cleanName) {
      delete next[previousName]
    }

    next[cleanName] = {
      color: color?.trim() ? color.trim() : null,
      members: existingMembers,
    }

    window.electronAPI.updateInviteTags(next)

    if (previousName && previousName !== cleanName) {
      const currentSelected =
        useInviteFriendsSelectorStore.getState().inviteTags
      setSelectedInviteTagOptions(
        currentSelected.map((item) =>
          item.value === previousName
            ? {
                ...item,
                label: `${cleanName} (${existingMembers.length})`,
                value: cleanName,
                keywords: [cleanName],
              }
            : item,
        ),
      )
    }

    toast(`Tag saved: ${cleanName}`)
  }

  const handleDeleteInviteTag = (tagName: string) => {
    const next: InviteTagsRecord = { ...inviteTagsRecord }
    delete next[tagName]

    window.electronAPI.updateInviteTags(next)

    const currentSelected =
      useInviteFriendsSelectorStore.getState().inviteTags
    setSelectedInviteTagOptions(
      currentSelected.filter((item) => item.value !== tagName),
    )

    toast(`Tag deleted: ${tagName}`)
  }

  const handleOpenInviteTagsFile = () => {
    window.electronAPI.openInviteTagsFile()
  }

  const handleReloadInviteTags = () => {
    window.electronAPI.loadFriends()
    window.electronAPI.loadInviteTags()
    toast('Tags and friends reloaded from JSON')
  }

  const handleInvite = () => {
    if (resolvedRecipients.length <= 0 || !senderAccount || isInviting) {
      return
    }

    const accountIds = resolvedRecipients.map(({ accountId }) => accountId)

    setIsInviting(true)

    window.electronAPI.invite(senderAccount, accountIds)
  }

  const handleRemoveFriend =
    (data: { accountId: string; displayName: string }) => () => {
      if (isSubmitting) {
        return
      }

      setIsSubmitting(true)

      window.electronAPI.removeFriend(data)
    }

  const customFilter: ComboboxProps['customFilter'] = (
    _value,
    search,
    keywords,
  ) => {
    const _search = search.toLowerCase().trim()
    const _keys =
      keywords &&
      keywords.some((keyword) =>
        keyword.toLowerCase().trim().includes(_search),
      )

    return _keys ? 1 : 0
  }

  return {
    friendMetaById,
    friendOptions,
    inputSearchValue,
    inviteTagOptions,
    inviteTagsRecord,
    isInviting,
    isSubmitting,
    launcherTagOptions,
    resolvedRecipients,

    customFilter,
    handleAddNewFriend,
    handleDeleteInviteTag,
    handleInvite,
    handleOpenInviteTagsFile,
    handleReloadInviteTags,
    handleRemoveFriend,
    handleSaveInviteTag,
    handleUpdateFriend,
    setInputSearchValue,
  }
}