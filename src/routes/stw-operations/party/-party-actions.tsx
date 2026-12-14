import type { PartyActionKey } from '../../../state/stw-operations/party'
import type { AccountDataList } from '../../../types/accounts'

import { UpdateIcon } from '@radix-ui/react-icons'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountSelectors } from '../../../components/selectors/accounts'
import { useAccountSelectorData } from '../../../components/selectors/accounts/hooks'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
} from '../../../components/ui/card'
import { Switch } from '../../../components/ui/switch'

import { useGetAccounts } from '../../../hooks/accounts'
import { useHelperAccountSettings } from '../../../hooks/settings'
import { usePartyActionSection } from '../../../hooks/stw-operations/party'

import { toast } from '../../../lib/notifications'
import { cn } from '../../../lib/utils'

function PartyActionCard({
  actionKey,
  buttonLabel,
  buttonTitle,
  extraDisabled = false,
  isPending,
  showClaimToggle = false,
  onSubmit,
}: {
  actionKey: PartyActionKey
  buttonLabel: string
  buttonTitle?: string
  extraDisabled?: boolean
  isPending: boolean
  showClaimToggle?: boolean
  onSubmit: (accounts: AccountDataList, claimState: boolean) => void
}) {
  const { t } = useTranslation(['stw-operations'])

  const {
    claimState,
    selectedAccounts,
    selectedTags,
    changeClaimState,
    partyUpdateAccounts,
    partyUpdateTags,
  } = usePartyActionSection(actionKey)

  const {
    accounts,
    areThereAccounts,
    isSelectedEmpty,
    parsedSelectedAccounts,
    parsedSelectedTags,
    tags,
    getAccounts,
  } = useAccountSelectorData({
    selectedAccounts,
    selectedTags,
  })

  const resolvedAccounts = getAccounts()
  const resolvedCount = resolvedAccounts.length
  const isDisabled =
    isSelectedEmpty || resolvedCount <= 0 || !areThereAccounts || extraDisabled

  const handleClick = () => {
    if (isDisabled || isPending) {
      return
    }
    onSubmit(resolvedAccounts, claimState)
  }

  return (
    <Card className="flex flex-col w-full">
      <CardContent className="content-start flex-1 grid gap-3 pb-3 pt-4">
        <AccountSelectors
          accounts={{
            options: accounts,
            value: parsedSelectedAccounts,
          }}
          tags={{
            options: tags,
            value: parsedSelectedTags,
          }}
          onUpdateAccounts={partyUpdateAccounts}
          onUpdateTags={partyUpdateTags}
          isDisabled={!areThereAccounts}
        />

        {showClaimToggle && (
          <div className="flex items-center justify-between">
            <span className="pr-5 text-sm">{t('party.claim.title')}</span>
            <Switch
              checked={claimState}
              onCheckedChange={changeClaimState}
              disabled={isDisabled}
            />
          </div>
        )}
      </CardContent>
      <CardFooter className="pb-4">
        <span
          className="w-full"
          title={buttonTitle}
        >
          <Button
            size="sm"
            className="justify-center relative w-full"
            onClick={handleClick}
            disabled={isDisabled || isPending}
          >
            <span className={cn('absolute', { hidden: !isPending })}>
              <UpdateIcon className="animate-spin size-4" />
            </span>
            <span
              className={cn('truncate', {
                'opacity-0 select-none': isPending,
              })}
            >
              {buttonLabel}
            </span>
          </Button>
        </span>
      </CardFooter>
    </Card>
  )
}

export function PartyActionsGrid() {
  const { t } = useTranslation(['stw-operations'])

  const { accountList, accountsArray } = useGetAccounts()
  const { helperAccountId } = useHelperAccountSettings()

  const [isKicking, setIsKicking] = useState(false)
  const [isClaiming, setIsClaiming] = useState(false)
  const [isLeavingParty, setIsLeavingParty] = useState(false)
  const [isLeavingMission, setIsLeavingMission] = useState(false)

  useEffect(() => {
    const kickListener = window.electronAPI.notificationKick(
      async (total) => {
        setIsKicking(false)
        toast(
          total === 0
            ? t('party.kick.notifications.nothing')
            : t('party.kick.notifications.success', { total }),
        )
      },
    )

    const claimListener = window.electronAPI.notificationClaimRewards(
      async () => {
        setIsClaiming(false)
        toast(t('party.claim.notifications.success'))
      },
    )

    const leaveListener = window.electronAPI.notificationLeave(
      async (total) => {
        setIsLeavingParty(false)
        toast(
          total === 0
            ? t('party.leave.notifications.nothing')
            : t('party.leave.notifications.success', { total }),
        )
      },
    )

    const leaveMissionListener = window.electronAPI.notificationLeaveMission(
      async (total) => {
        setIsLeavingMission(false)
        toast(
          total === 0
            ? t('party.leave-mission.notifications.nothing')
            : t('party.leave-mission.notifications.success', { total }),
        )
      },
    )

    return () => {
      kickListener.removeListener()
      claimListener.removeListener()
      leaveListener.removeListener()
      leaveMissionListener.removeListener()
    }
  }, [t])

  const hasHelperAccount = Boolean(
    helperAccountId && accountList[helperAccountId],
  )

  return (
    <div className="gap-4 grid grid-cols-1 md:grid-cols-2 w-full">
      <PartyActionCard
        actionKey="claim"
        buttonLabel={t('party.claim.form.submit-button')}
        isPending={isClaiming}
        onSubmit={(accounts) => {
          setIsClaiming(true)
          window.electronAPI.claimRewards(accounts)
        }}
      />

      <PartyActionCard
        actionKey="kick"
        buttonLabel={t('party.kick.form.submit-button')}
        buttonTitle={t('party.kick.description')}
        isPending={isKicking}
        showClaimToggle
        onSubmit={(accounts, claimState) => {
          setIsKicking(true)
          window.electronAPI.kickPartyMembers(
            accounts,
            accountsArray,
            claimState,
          )
        }}
      />

      <PartyActionCard
        actionKey="leaveParty"
        buttonLabel={t('party.leave.form.submit-button')}
        buttonTitle={t('party.leave.description')}
        isPending={isLeavingParty}
        showClaimToggle
        onSubmit={(accounts, claimState) => {
          setIsLeavingParty(true)
          window.electronAPI.leaveParty(
            accounts,
            accountsArray,
            claimState,
            false,
          )
        }}
      />

      <PartyActionCard
        actionKey="leaveMission"
        buttonLabel={t('party.leave-mission.form.submit-button')}
        buttonTitle={
          hasHelperAccount
            ? t('party.leave-mission.description')
            : t('party.leave-mission.no-helper')
        }
        extraDisabled={!hasHelperAccount}
        isPending={isLeavingMission}
        showClaimToggle
        onSubmit={(accounts, claimState) => {
          setIsLeavingMission(true)
          window.electronAPI.leaveParty(
            accounts,
            accountsArray,
            claimState,
            true,
          )
        }}
      />
    </div>
  )
}
