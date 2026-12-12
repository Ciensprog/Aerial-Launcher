import type { PropsWithChildren } from 'react'
import type { DeviceAuthCheckResult } from '../../../kernel/core/device-auth-check'

import { DndContext } from '@dnd-kit/core'
import { restrictToFirstScrollableAncestor } from '@dnd-kit/modifiers'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { UpdateIcon } from '@radix-ui/react-icons'
import { GripVertical } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '../../../components/ui/card'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { AccountItem } from './-item'

import { useRegisterAccounts } from '../../../hooks/accounts'
import { useCustomizableMenuSettingsVisibility } from '../../../hooks/settings'
import { useGetTags } from '../../../hooks/tags'
import { useAccounts, useActions, useOrdering } from './-hooks'

import { toast } from '../../../lib/notifications'
import { cn, tagsArrayToSelectOptions } from '../../../lib/utils'

export function AccountCustomization() {
  const { t } = useTranslation(['settings', 'general'])

  const { tagsArray } = useGetTags()
  const { accounts, accountsArray, onChangeSearchValue, searchValue } =
    useAccounts()
  const { isPendingSubmitCustomDisplayName, onSubmitCustomDisplayName } =
    useActions()
  const tags = tagsArrayToSelectOptions(tagsArray)

  const { idsList, reorderAccounts } = useRegisterAccounts()
  const { getMenuOptionVisibility } = useCustomizableMenuSettingsVisibility()

  const [checking, setChecking] = useState(false)
  const [checkResults, setCheckResults] = useState<
    Record<string, DeviceAuthCheckResult>
  >({})

  const handleCheck = async () => {
    if (checking) return

    setChecking(true)

    try {
      const results = await window.electronAPI.checkAccountsDeviceAuth()
      const count = { ok: 0, invalid: 0, error: 0 }

      setCheckResults(
        Object.fromEntries(
          results.map((result) => {
            count[result.status] += 1
            return [result.accountId, result]
          }),
        ),
      )

      toast(t('account-customization.summary', count))
    } catch (error) {
      toast((error as Error)?.message ?? 'Error')
    } finally {
      setChecking(false)
    }
  }

  return (
    <Card className="w-full">
      <CardHeader className="border-b">
        <CardDescription>
          {t('account-customization.description')}
        </CardDescription>
        <CardDescription className="text-muted-foreground/60">
          {t('account-customization.note')}
        </CardDescription>
        {accountsArray.length > 0 && (
          <div className="flex flex-wrap gap-3 items-center pt-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={handleCheck}
              disabled={checking}
            >
              {checking && <UpdateIcon className="animate-spin size-4" />}
              {checking
                ? t('account-customization.checking')
                : t('account-customization.check')}
            </Button>
            <span className="text-muted-foreground text-xs">
              {t('account-customization.check-hint')}
            </span>
          </div>
        )}
      </CardHeader>
      <CardContent className="grid gap-4 pt-6">
        {accountsArray.length > 1 && (
          <div className="mb-5">
            <Input
              className="pr-20"
              placeholder={t('form.accounts.placeholder', {
                ns: 'general',
                context: !getMenuOptionVisibility('showTotalAccounts')
                  ? 'private'
                  : undefined,
                total: accountsArray.length,
              })}
              value={searchValue}
              onChange={onChangeSearchValue}
            />
          </div>
        )}
        {accounts.length > 0 ? (
          <DndContext
            modifiers={[restrictToFirstScrollableAncestor]}
            onDragEnd={reorderAccounts}
          >
            <SortableContext
              items={idsList}
              strategy={verticalListSortingStrategy}
            >
              {accounts.map((account) => {
                return (
                  <SortableItem id={account.accountId} key={account.accountId}>
                    <AccountItem
                      tags={tags}
                      account={account}
                      isPendingSubmitCustomDisplayName={
                        isPendingSubmitCustomDisplayName
                      }
                      onSubmitCustomDisplayName={onSubmitCustomDisplayName}
                      checkResult={checkResults[account.accountId]}
                    />
                  </SortableItem>
                )
              })}
            </SortableContext>
          </DndContext>
        ) : (
          <div className="text-center text-muted-foreground">
            {t('form.accounts.search-empty', {
              ns: 'general',
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SortableItem({
  children,
  className,
  id,
}: PropsWithChildren<{ className?: string; id: string }>) {
  const { attributes, data, listeners, setNodeRef, style } = useOrdering({
    id,
  })

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'bg-background flex gap-1 items-center outline-muted-foreground/20 rounded',
        data?.className,
        className,
      )}
      style={style}
      {...attributes}
    >
      <div
        className={cn(
          'bg-muted-foreground/5 cursor-grab flex flex-shrink-0 h-full items-center px-2 rounded',
          data?.handleClassName,
        )}
        {...listeners}
      >
        <div>
          <GripVertical />
        </div>
      </div>
      {children}
    </div>
  )
}
