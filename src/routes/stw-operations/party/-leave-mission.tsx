import { UpdateIcon } from '@radix-ui/react-icons'
import { useTranslation } from 'react-i18next'

import { Combobox } from '../../../components/ui/extended/combobox'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'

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

  const { setValue, value } = useLeaveMissionForm()
  const { accountList } = useGetAccounts()
  const { helperAccountId } = useHelperAccountSettings()

  const hasHelperAccount = Boolean(
    helperAccountId && accountList[helperAccountId],
  )

  const { customFilter, hasValues, options } = useComboboxAccounts({
    value,
  })
  const { isPending, onKick } = useKickActions({
    claimState: false,
    requestInvite: true,
    value,
    callbackName: 'notificationLeaveMission',
  })
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()

  const isDisabled = !hasValues || !hasHelperAccount

  return (
    <Card className="flex flex-col h-full w-full">
      <CardHeader className="pb-0 space-y-1.5">
        <CardTitle className="text-base">
          {t('party.leave-mission.title')}
        </CardTitle>
        <CardDescription>
          {t('party.leave-mission.description')}
          {!hasHelperAccount && (
            <span className="block mt-1 text-amber-500">
              {t('party.leave-mission.no-helper')}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col flex-grow gap-4 pt-4">
        <div className="flex gap-4 items-center mt-auto">
          <Combobox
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
            className="relative shrink-0"
            size="sm"
            onClick={onKick(true)}
            disabled={isDisabled}
          >
            <span className={cn('absolute', { hidden: !isPending })}>
              <UpdateIcon className="animate-spin" />
            </span>
            <span
              className={cn(
                'leading-4 whitespace-nowrap',
                {
                  'opacity-0 select-none': isPending,
                },
              )}
            >
              {t('party.leave-mission.form.submit-button')}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
