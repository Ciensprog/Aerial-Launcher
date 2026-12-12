import type { SelectOption } from '../../../components/ui/third-party/extended/input-tags'
import type { DeviceAuthCheckResult } from '../../../kernel/core/device-auth-check'
import type { AccountData } from '../../../types/accounts'

import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { InputTags } from '../../../components/ui/third-party/extended/input-tags'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'

import { cn } from '../../../lib/utils'

import { useInputPaddingButton } from '../../../hooks/ui/inputs'
import { useHandleRemove } from '../../accounts/remove/-actions'
import {
  useActions,
  useDisplayNameInputField,
  useTagsInputField,
} from './-hooks'

export function AccountItem({
  account,
  checkResult,
  isPendingSubmitCustomDisplayName,
  tags,
  onSubmitCustomDisplayName,
}: {
  account: AccountData
  checkResult?: DeviceAuthCheckResult
  tags: Array<SelectOption>
} & ReturnType<typeof useActions>) {
  const { t } = useTranslation(['general', 'settings'])
  const { handleRemove } = useHandleRemove()
  const [removeArmed, setRemoveArmed] = useState(false)

  useEffect(() => {
    if (!removeArmed) return
    const timeout = setTimeout(() => setRemoveArmed(false), 4_000)
    return () => clearTimeout(timeout)
  }, [removeArmed])

  const onRemove = () => {
    if (!removeArmed) {
      setRemoveArmed(true)
      return
    }

    setRemoveArmed(false)
    handleRemove({ account, defaultRedirect: false })
  }

  const { customDisplayName, onChangeInputDisplayNameValue } =
    useDisplayNameInputField({
      defaultValue: account.customDisplayName,
    })
  const { currentTags, onChangeInputTagsValue } = useTagsInputField({
    account,
  })

  const [$updateInput, $updateButton] = useInputPaddingButton()

  return (
    <div className="flex flex-col flex-grow gap-1">
      <div className="flex gap-1 items-center">
        <form
          className="flex flex-1 items-center relative rounded-md"
          onSubmit={onSubmitCustomDisplayName({
            account,
            value: customDisplayName,
          })}
        >
          <Input
            className="pr-[var(--pr-button-width)]"
            placeholder={account.displayName}
            value={customDisplayName}
            onChange={onChangeInputDisplayNameValue}
            disabled={isPendingSubmitCustomDisplayName}
            ref={$updateInput}
          />
          <Button
            type="submit"
            variant="secondary"
            className="absolute h-8 px-2 right-1 w-auto"
            disabled={isPendingSubmitCustomDisplayName}
            ref={$updateButton}
          >
            {t('actions.change')}
          </Button>
        </form>
        <Button
          type="button"
          variant={removeArmed ? 'destructive' : 'ghost'}
          className={cn(
            'flex-shrink-0 h-10',
            removeArmed
              ? 'px-3'
              : 'px-0 w-10 text-muted-foreground hover:text-destructive',
          )}
          onClick={onRemove}
          title={t('account-customization.remove', { ns: 'settings' })}
          aria-label={t('account-customization.remove', { ns: 'settings' })}
        >
          {removeArmed ? (
            t('account-customization.remove-confirm', { ns: 'settings' })
          ) : (
            <Trash2 className="size-4" />
          )}
        </Button>
      </div>

      <InputTags
        placeholder="Select some tags..."
        options={tags}
        value={currentTags}
        onChange={onChangeInputTagsValue}
      />

      {checkResult && (
        <p
          className={cn(
            'flex gap-1.5 items-center text-xs',
            checkResult.status === 'ok' && 'text-green-500',
            checkResult.status === 'invalid' && 'font-semibold text-red-500',
            checkResult.status === 'error' && 'text-yellow-500',
          )}
          title={checkResult.message ?? undefined}
        >
          <span className="bg-current inline-block rounded-full shrink-0 size-2" />
          {checkResult.status === 'ok'
            ? t('account-customization.status-ok', { ns: 'settings' })
            : checkResult.status === 'invalid'
              ? t('account-customization.status-invalid', { ns: 'settings' })
              : t('account-customization.status-error', {
                  ns: 'settings',
                  message: checkResult.message ?? '',
                })}
        </p>
      )}
      {checkResult?.status === 'invalid' && checkResult.message && (
        <p className="pl-3.5 text-muted-foreground text-xs">
          Epic: {checkResult.message}
        </p>
      )}
    </div>
  )
}
