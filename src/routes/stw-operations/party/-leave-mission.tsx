import { UpdateIcon } from '@radix-ui/react-icons'
import { useTranslation } from 'react-i18next'

import { Combobox } from '../../../components/ui/extended/combobox'
import { Button } from '../../../components/ui/button'
import { Card, CardContent } from '../../../components/ui/card'
import { Switch } from '../../../components/ui/switch'

import { useGetAccounts } from '../../../hooks/accounts'
import {
  useCustomizableMenuSettingsVisibility,
  useHelperAccountSettings,
} from '../../../hooks/settings'
import { useLeaveMissionForm } from '../../../hooks/stw-operations/party'
import { useComboboxAccounts, useKickActions } from './-hooks'

import { cn } from '../../../lib/utils'

/**
 * Leaves the current mission (solo or as a member/leader of a party) using
 * the persistent helper: the account force-joins the helper party and is
 * kicked right after, landing alone in the lobby. Other party members are
 * not affected (use "Kick All" for that).
 */
export function LeaveMissionCard() {
  const { t } = useTranslation(['stw-operations', 'general'])

  const { changeClaimState, claimState, setValue, value } =
    useLeaveMissionForm()
  const { accountList } = useGetAccounts()
  const { helperAccountId } = useHelperAccountSettings()

  const hasHelperAccount = Boolean(
    helperAccountId && accountList[helperAccountId]
  )

  const { customFilter, hasValues, options } = useComboboxAccounts({
    value,
  })
  const { isPending, onKick } = useKickActions({
    claimState,
    requestInvite: true,
    value,
    callbackName: 'notificationLeaveMission',
  })
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()

  const isDisabled = !hasValues || !hasHelperAccount

  return (
    <Card
      className="flex flex-col flex-shrink-0 h-36 justify-center max-w-72 w-full"
      title={
        hasHelperAccount ? undefined : t('party.leave-mission.no-helper')
      }
    >
      <CardContent className="block pt-6 space-y-4">
        <div className="flex items-center justify-between">
          <span className="pr-5">{t('party.claim.title')}</span>
          <Switch
            onCheckedChange={changeClaimState}
            checked={claimState}
            disabled={isDisabled}
          />
        </div>
        <div className="flex gap-4">
          <Combobox
            className="max-w-40"
            placeholder={t('form.accounts.select', {
              ns: 'general',
            })}
            placeholderSearch={t('form.accounts.placeholder', {
              ns: 'general',
              context: !getMenuOptionVisibility('showTotalAccounts')
                ? 'private'
                : undefined,
              total: options.length,
            })}
            emptyContent={t('form.accounts.search-empty', {
              ns: 'general',
            })}
            options={options}
            value={value}
            customFilter={customFilter}
            onChange={setValue}
          />
          <Button
            className="leading-none"
            size="sm"
            onClick={onKick(true)}
            disabled={isDisabled}
          >
            <span className={cn('absolute', { hidden: !isPending })}>
              <UpdateIcon className="animate-spin" />
            </span>
            <span
              className={cn('max-w-14 text-balance', {
                'opacity-0 select-none': isPending,
              })}
            >
              {t('party.leave-mission.form.submit-button')}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
