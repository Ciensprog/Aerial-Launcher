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

import { useCustomizableMenuSettingsVisibility } from '../../../hooks/settings'
import { useLeavePartyForm } from '../../../hooks/stw-operations/party'
import { useComboboxAccounts, useKickActions } from './-hooks'

import { cn } from '../../../lib/utils'

export function LeavePartyCard() {
  const { t } = useTranslation(['stw-operations', 'general'])

  const { setValue, value } = useLeavePartyForm()

  const { customFilter, hasValues, options } = useComboboxAccounts({
    value,
  })
  const { isPending, onKick } = useKickActions({
    claimState: false,
    value,
    callbackName: 'notificationLeave',
  })
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()

  return (
    <Card className="flex flex-col h-full w-full">
      <CardHeader className="pb-0 space-y-1.5">
        <CardTitle className="text-base">{t('party.leave.title')}</CardTitle>
        <CardDescription>{t('party.leave.description')}</CardDescription>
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
            disabled={!hasValues}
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
              {t('party.leave.form.submit-button')}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}