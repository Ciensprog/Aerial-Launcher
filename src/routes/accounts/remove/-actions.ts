import type { AccountData } from '../../../types/accounts'
import type { GroupRecord } from '../../../types/groups'

import { useNavigate } from '@tanstack/react-router'
import { useShallow } from 'zustand/react/shallow'
import { useTranslation } from 'react-i18next'

import { useGetAutomationActions } from '../../../hooks/stw-operations/automation'
import {
  useGetSaveQuestsActions,
  useGetSaveQuestsData,
} from '../../../hooks/stw-operations/save-quests'
import { useGetAutoPinUrnActions } from '../../../hooks/stw-operations/urns'
import {
  useGetSelectedAccount,
  useRemoveSelectedAccount,
} from '../../../hooks/accounts'
import { useGetGroups } from '../../../hooks/groups'

import { useHomebaseNameStore } from '../../../state/stw-operations/homebase-name'
import { useDailyQuestsStore } from '../../../state/stw-operations/daily-quests'
import {
  useClaimRewardsSelectorStore,
  useKickAllPartySelectorStore,
  useLeavePartySelectorStore,
  usePartyActionsStore,
} from '../../../state/stw-operations/party'
import { useSaveQuestsStore } from '../../../state/stw-operations/save-quests'
import { useXPBoostsFormStore } from '../../../state/stw-operations/xpboosts/forms/consume-personal'

import { toast } from '../../../lib/notifications'
import { parseCustomDisplayName } from '../../../lib/utils'

function useClearForms() {
  const homebaseNameForm = useHomebaseNameStore(
    useShallow((state) => ({
      accounts: state.accounts,
      updateAccounts: state.updateAccounts,
    }))
  )
  const saveQuestsForm = useSaveQuestsStore(
    useShallow((state) => ({
      accounts: state.accounts,
      updateAccounts: state.updateAccounts,
    }))
  )
  const dailyQuestsForm = useDailyQuestsStore(
    useShallow((state) => ({
      accounts: state.accounts,
      updateAccounts: state.updateAccounts,
    }))
  )
  const xpBoostsForm = useXPBoostsFormStore(
    useShallow((state) => ({
      accounts: state.accounts,
      updateAccounts: state.updateAccounts,
    }))
  )
  const partyKickForm = usePartyActionsStore(
    useShallow((state) => ({
      accounts: state.sections.kick.accounts,
      updateAccounts: (accounts: Array<string>) =>
        state.updateAccounts('kick', accounts),
    }))
  )
  const partyClaimForm = usePartyActionsStore(
    useShallow((state) => ({
      accounts: state.sections.claim.accounts,
      updateAccounts: (accounts: Array<string>) =>
        state.updateAccounts('claim', accounts),
    }))
  )
  const partyLeaveForm = usePartyActionsStore(
    useShallow((state) => ({
      accounts: state.sections.leaveParty.accounts,
      updateAccounts: (accounts: Array<string>) =>
        state.updateAccounts('leaveParty', accounts),
    }))
  )
  const partyLeaveMissionForm = usePartyActionsStore(
    useShallow((state) => ({
      accounts: state.sections.leaveMission.accounts,
      updateAccounts: (accounts: Array<string>) =>
        state.updateAccounts('leaveMission', accounts),
    }))
  )

  return [
    homebaseNameForm,
    saveQuestsForm,
    dailyQuestsForm,
    xpBoostsForm,
    partyKickForm,
    partyClaimForm,
    partyLeaveForm,
    partyLeaveMissionForm,
  ]
}

function useClearPartySelectors() {
  const kickAllPartySelector = useKickAllPartySelectorStore(
    useShallow((state) => ({
      accounts: state.value,
      updateAccounts: state.setValue,
    }))
  )
  const claimRewardsSelector = useClaimRewardsSelectorStore(
    useShallow((state) => ({
      accounts: state.value,
      updateAccounts: state.setValue,
    }))
  )
  const leavePartySelector = useLeavePartySelectorStore(
    useShallow((state) => ({
      accounts: state.value,
      updateAccounts: state.setValue,
    }))
  )

  return [kickAllPartySelector, claimRewardsSelector, leavePartySelector]
}

export function useHandleRemove() {
  const { t } = useTranslation(['accounts'], {
    keyPrefix: 'remove-account',
  })

  const navigate = useNavigate()
  const { selected } = useGetSelectedAccount()
  const { removeAccount } = useRemoveSelectedAccount()

  const { groupList, registerGroups } = useGetGroups()

  const { selectedAccounts } = useGetSaveQuestsData()
  const { rawSaveQuestsUpdateAccounts } = useGetSaveQuestsActions()

  // Clear forms
  const clearPartySelectors = useClearPartySelectors()
  const clearForms = useClearForms()
  const { removeAccount: removeAccountFromAutoKick } =
    useGetAutomationActions()
  const { removeAccount: removeAccountFromUrns } =
    useGetAutoPinUrnActions()

  const handleRemove = (config?: {
    defaultRedirect?: boolean
    /** Account to remove; the selected account when left out */
    account?: AccountData
  }) => {
    const target = config?.account ?? selected

    if (!target) {
      return
    }

    const newGroups = Object.entries(groupList).reduce(
      (accumulator, [accountId, tags]) => {
        if (target.accountId !== accountId) {
          accumulator[accountId] = tags
        }

        return accumulator
      },
      {} as GroupRecord
    )

    clearPartySelectors.forEach((currentForm) => {
      currentForm.updateAccounts(
        currentForm.accounts.filter(
          (option) => option.value !== target.accountId
        )
      )
    })
    clearForms.forEach((currentForm) => {
      currentForm.updateAccounts(
        currentForm.accounts.filter(
          (accountId) => accountId !== target.accountId
        )
      )
    })

    removeAccountFromAutoKick(target.accountId)
    removeAccountFromUrns(target.accountId)
    registerGroups(newGroups)
    rawSaveQuestsUpdateAccounts(
      selectedAccounts.filter(
        (accountId) => accountId !== target.accountId
      )
    )

    window.electronAPI.autoPinUrnsRemove(target.accountId)
    window.electronAPI.onRemoveAccount(target.accountId)
    window.electronAPI.updateGroups(newGroups)

    const total = Object.values(removeAccount(target.accountId)).length

    toast(
      t('notifications.remove.success', {
        name: parseCustomDisplayName(target),
      })
    )

    const withRedirect = config?.defaultRedirect ?? true

    if (total <= 0 && withRedirect) {
      navigate({ to: '/' })
    }
  }

  return {
    handleRemove,
  }
}
