import type { ComboboxOption } from '../../../components/ui/extended/combobox/hooks'

import { UpdateIcon } from '@radix-ui/react-icons'
import { createRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AutomationStatusType } from '../../../config/constants/automation'

import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import { Combobox } from '../../../components/ui/extended/combobox'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '../../../components/ui/card'
import { Switch } from '../../../components/ui/switch'
import { GoToTop } from '../../../components/go-to-top'

import { Route as RootRoute } from '../../__root'

import { useGetAccounts } from '../../../hooks/accounts'
import { useGetGroups } from '../../../hooks/groups'
import {
  useCustomizableMenuSettingsVisibility,
  useHelperAccountSettings,
} from '../../../hooks/settings'
import { useAutomationData } from './-hooks'

import { useSettingsStore } from '../../../state/settings/main'

import { checkIfCustomDisplayNameIsValid } from '../../../lib/validations/properties'
import { cn, parseCustomDisplayName } from '../../../lib/utils'
import { buildSettingsSnapshot } from '../../../lib/settings/snapshot'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/stw-operations/automation',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('stw-operations.title')}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>
                {t('stw-operations.options.auto-kick')}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <Content />
      </>
    )
  },
})

type HelperStatusInfo = Awaited<
  ReturnType<typeof window.electronAPI.getHelperStatus>
>

function useHelperStatus(helperAccountId: string) {
  const [helperStatus, setHelperStatus] = useState<HelperStatusInfo | null>(
    null,
  )
  const [restartingHelper, setRestartingHelper] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      window.electronAPI
        .getHelperStatus()
        .then((status) => {
          if (!cancelled) {
            setHelperStatus(status)
          }
        })
        .catch(() => {})
    }

    load()
    const timer = setInterval(load, 5_000)

    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [helperAccountId])

  const handleRestartHelper = () => {
    setRestartingHelper(true)
    window.electronAPI
      .restartHelper()
      .then(setHelperStatus)
      .catch(() => {})
      .finally(() => setRestartingHelper(false))
  }

  return { helperStatus, restartingHelper, handleRestartHelper }
}

function StatusItem({
  status,
  title,
}: {
  status: AutomationStatusType
  title: string
}) {
  return (
    <span
      className={cn(
        'flex gap-2 items-center',
        'before:content-[""] before:block before:size-2 before:rounded-full',
        {
          'before:bg-green-600': status === AutomationStatusType.LISTENING,
          // 'before:bg-gray-600': status === AutomationStatusType.LOADING,
          'before:bg-gray-600':
            status === AutomationStatusType.DISCONNECTED,
          'before:bg-red-400': status === AutomationStatusType.ERROR,
          // 'before:bg-yellow-600': status === AutomationStatusType.ISSUE,
        },
      )}
    >
      {title}
    </span>
  )
}

export function Content() {
  const { t } = useTranslation(['stw-operations', 'general'])

  const {
    accounts,
    accountSelectorIsDisabled,
    options,
    selectedAccounts,

    customFilter,
    handleReloadAccount,
    handleReloadAll,
    handleRemoveAccount,
    handleRemoveAll,
    handleToggleActionForAll,
    handleUpdateClaimAction,
    isActionEnabledForAll,
    onSelectItem,
  } = useAutomationData()
  const clearBrXpRewards = useSettingsStore(
    (state) => state.clearBrXpRewards,
  )

  const handleClearBrXpRewardsChange = (checked: boolean) => {
    const state = useSettingsStore.getState()
    const updated = buildSettingsSnapshot(state, {
      clearBrXpRewards: checked,
    })

    state.updateSettings({ clearBrXpRewards: checked })
    window.electronAPI.updateSettings(updated)
  }

  const allAccountsOptions = [
    { type: 'kick', label: t('auto-kick.options.kick') },
    { type: 'claim', label: t('auto-kick.options.claim') },
    {
      type: 'transferMats',
      label: t('auto-kick.options.transfer-mats'),
    },
  ] as const
  const { accountsArray, accountList } = useGetAccounts()
  const { getGroupTagsByAccountId } = useGetGroups()
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()
  const { helperAccountId, setHelperAccountId } =
    useHelperAccountSettings()

  const helperAccount = helperAccountId
    ? (accountList[helperAccountId] ?? null)
    : null

  const helperOptions = useMemo<Array<ComboboxOption>>(() => {
    return accountsArray.map((account) => {
      const keywords: Array<string> = [account.displayName]
      const tags = getGroupTagsByAccountId(account.accountId)

      if (checkIfCustomDisplayNameIsValid(account.customDisplayName)) {
        keywords.push(account.customDisplayName)
      }

      tags.forEach((tagName) => keywords.push(tagName))

      return {
        keywords,
        label: parseCustomDisplayName(account)!,
        value: account.accountId,
      }
    })
  }, [accountsArray, getGroupTagsByAccountId])

  const helperSelectorIsDisabled = helperOptions.length <= 0
  const { helperStatus, restartingHelper, handleRestartHelper } =
    useHelperStatus(helperAccountId)

  return (
    <>
      <div className="flex flex-grow">
        <div className="flex flex-col items-center max-w-[1680px] mx-auto px-4 md:px-6 py-4 w-full">
          <Card
            className="max-w-2xl w-full"
            id="selector-card"
          >
            <CardHeader className="border-b">
              <CardDescription className="bg-[rgb(223_161_42_/_10%)] border-[rgb(223_161_42_/_10%)] border border-l-8 font-bold mb-3 pl-3 py-1 rounded">
                {t('auto-kick.note')}
              </CardDescription>
              <CardDescription>
                {t('auto-kick.description1')}
              </CardDescription>
              <CardDescription>
                {t('auto-kick.description2')}
              </CardDescription>
              <CardDescription className="flex flex-wrap gap-3 pt-1">
                <StatusItem
                  status={AutomationStatusType.LISTENING}
                  title={t('auto-kick.statuses.listening')}
                />
                {/* <StatusItem
                  status={AutomationStatusType.ISSUE}
                  title="Issue"
                /> */}
                <StatusItem
                  status={AutomationStatusType.ERROR}
                  title={t('auto-kick.statuses.credential-error')}
                />
                <StatusItem
                  status={AutomationStatusType.DISCONNECTED}
                  title={t('auto-kick.statuses.disconnected')}
                />
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <div className="flex-1 min-w-0">
                  <Combobox
                    className="max-w-full"
                    emptyPlaceholder={t('form.accounts.no-options', {
                      ns: 'general',
                    })}
                    emptyContent={t('form.accounts.search-empty', {
                      ns: 'general',
                    })}
                    placeholder={t('form.accounts.select', {
                      ns: 'general',
                    })}
                    placeholderSearch={t('form.accounts.placeholder', {
                      ns: 'general',
                      context: !getMenuOptionVisibility(
                        'showTotalAccounts',
                      )
                        ? 'private'
                        : undefined,
                      total: options.length,
                    })}
                    options={options}
                    value={[]}
                    customFilter={customFilter}
                    onChange={() => {}}
                    onSelectItem={onSelectItem}
                    emptyContentClassname="py-6 text-center text-sm"
                    disabled={accountSelectorIsDisabled}
                    disabledItem={accountSelectorIsDisabled}
                    inputSearchIsDisabled={accountSelectorIsDisabled}
                    hideInputSearchWhenOnlyOneOptionIsAvailable
                    hideSelectorOnSelectItem
                  />
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleReloadAll}
                    disabled={accounts.length <= 0}
                  >
                    {t('stw-operations:auto-kick.actions.restart-all')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleRemoveAll}
                    disabled={accounts.length <= 0}
                  >
                    {t('stw-operations:auto-kick.actions.remove-all')}
                  </Button>
                </div>
              </div>

              <div className="border-t pt-4">
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="relative inline-flex group">
                    <button
                      type="button"
                      aria-label="Helper account information"
                      title="The Helper account pulls your accounts out of finished missions: when playing solo, and the party leader after kicking everyone else. It is also used by Leave Mission in the Party section. Without a Helper, the other party members are still kicked, but the leader and solo players stay in the mission. NOTE: use a new account as Helper; it stays connected while the launcher is open."
                      className="inline-flex items-center justify-center size-4 rounded-full border border-muted-foreground/50 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
                    >
                      ?
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 rounded-md border bg-popover px-2.5 py-2 text-[11px] leading-snug text-popover-foreground shadow-md z-50"
                    >
                      <span>
                        The Helper account pulls your accounts out of
                        finished missions: when playing solo, and the party
                        leader after kicking everyone else. It is also used
                        by Leave Mission in the Party section.
                      </span>
                      <span className="mt-1.5 block">
                        Without a Helper, the other party members are still
                        kicked, but the leader and solo players stay in the
                        mission.
                      </span>
                      <span className="mt-1.5 block font-medium text-amber-500">
                        NOTE: use a new account as Helper. It stays connected
                        while the launcher is open.
                      </span>
                    </span>
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <div className="flex-1 min-w-0">
                    <Combobox
                      className="max-w-full"
                      emptyPlaceholder={t('form.accounts.no-options', {
                        ns: 'general',
                      })}
                      emptyContent={t('form.accounts.search-empty', {
                        ns: 'general',
                      })}
                      placeholder={
                        helperAccount
                          ? parseCustomDisplayName(helperAccount)!
                          : 'None (Select helper account)'
                      }
                      placeholderSearch={t('form.accounts.placeholder', {
                        ns: 'general',
                        context: !getMenuOptionVisibility(
                          'showTotalAccounts',
                        )
                          ? 'private'
                          : undefined,
                        total: helperOptions.length,
                      })}
                      options={helperOptions}
                      value={[]}
                      customFilter={customFilter}
                      onChange={() => {}}
                      onSelectItem={setHelperAccountId}
                      emptyContentClassname="py-6 text-center text-sm"
                      disabled={helperSelectorIsDisabled}
                      disabledItem={helperSelectorIsDisabled}
                      inputSearchIsDisabled={helperSelectorIsDisabled}
                      hideInputSearchWhenOnlyOneOptionIsAvailable
                      hideSelectorOnSelectItem
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="shrink-0"
                    onClick={() => setHelperAccountId('')}
                    disabled={!helperAccount}
                  >
                    Clear
                  </Button>
                </div>
                {helperAccount && (
                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-muted-foreground">
                    <span
                      className={cn(
                        'flex gap-1.5 items-center',
                        'before:content-[""] before:block before:size-2 before:rounded-full',
                        {
                          'before:bg-green-600':
                            helperStatus?.status === 'ready' ||
                            helperStatus?.status === 'busy',
                          'before:bg-gray-600':
                            !helperStatus ||
                            helperStatus.status === 'starting' ||
                            helperStatus.status === 'disabled',
                          'before:bg-red-400':
                            helperStatus?.status === 'error',
                        },
                      )}
                    >
                      Helper: {helperStatus?.status ?? 'unknown'}
                      {helperStatus?.status === 'error' &&
                        helperStatus.lastError &&
                        ` (${helperStatus.lastError})`}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={handleRestartHelper}
                      disabled={restartingHelper}
                    >
                      <UpdateIcon
                        className={cn(
                          'mr-1 size-3',
                          restartingHelper && 'animate-spin',
                        )}
                      />
                      Restart helper
                    </Button>
                  </div>
                )}
                {!helperAccount && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    No helper selected — Auto-Kick will still work in
                    parties of 2+ players, but will not leave solo missions.
                  </p>
                )}
              </div>

              <div className="border-t pt-4 space-y-2">
                <h3 className="font-medium text-sm">
                  {t('auto-kick.all-accounts.title')}
                </h3>
                {allAccountsOptions.map(({ type, label }) => {
                  const allEnabled = isActionEnabledForAll(type)

                  return (
                    <div
                      key={type}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span>{label}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant={allEnabled ? 'outline' : 'secondary'}
                        className="h-7 min-w-28 text-xs"
                        onClick={() => handleToggleActionForAll(type)}
                        disabled={accounts.length <= 0}
                      >
                        {allEnabled
                          ? t('auto-kick.all-accounts.disable-all')
                          : t('auto-kick.all-accounts.enable-all')}
                      </Button>
                    </div>
                  )
                })}
                <div className="flex items-center justify-between gap-4 pt-1 text-sm">
                  <span>
                    {t('auto-kick.all-accounts.hide-br-xp.label')}
                    <span className="block mt-0.5 text-muted-foreground text-xs">
                      {t('auto-kick.all-accounts.hide-br-xp.note')}
                    </span>
                  </span>
                  <Switch
                    checked={clearBrXpRewards}
                    onCheckedChange={handleClearBrXpRewardsChange}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="gap-4 grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] mt-6 w-full">
            {accounts.map((account) => {
              const current = selectedAccounts[account.accountId]
              const isLoading =
                current.status === null ||
                current.status === AutomationStatusType.LOADING ||
                current.submittings.removing
              const disabledActions =
                current.submittings.connecting ||
                current.submittings.removing ||
                isLoading
              const isDisconnected =
                current.status === AutomationStatusType.DISCONNECTED
              const isError = current.status === AutomationStatusType.ERROR
              const isListening =
                current.status === AutomationStatusType.LISTENING

              return (
                <article
                  className="border rounded min-w-0"
                  key={account.accountId}
                >
                  <div className="bg-muted-foreground/5 flex items-center min-h-8 px-0.5 py-0.5 text-center text-muted-foreground text-xs">
                    <span
                      className={cn(
                        'flex gap-1.5 items-center min-w-0 px-2 truncate',
                        {
                          'before:content-[""] before:block before:shrink-0 before:size-2 before:rounded-full':
                            current.status !==
                              AutomationStatusType.LOADING &&
                            current.status !== null,
                          'before:bg-green-600': isListening,
                          // 'before:bg-gray-600':
                          //   current.status === AutomationStatusType.LOADING,
                          'before:bg-gray-600': isDisconnected,
                          'before:bg-red-400': isError,
                          // 'before:bg-yellow-600':
                          //   current.status === AutomationStatusType.ISSUE,
                        },
                      )}
                    >
                      <span className="truncate">
                        {parseCustomDisplayName(account)}
                      </span>
                    </span>
                    <div className="ml-auto shrink-0">
                      <Button
                        type="button"
                        size="icon"
                        className="px-0 size-8"
                        variant="ghost"
                        onClick={
                          !isLoading
                            ? handleReloadAccount(account.accountId)
                            : undefined
                        }
                        disabled={disabledActions}
                      >
                        <UpdateIcon
                          className={cn(isLoading && 'animate-spin')}
                        />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        className={cn('px-0 size-8', {
                          'text-[#ff6868]/60 [&:not(:disabled)]:hover:text-[#ff6868]':
                            !isLoading,
                        })}
                        variant="ghost"
                        onClick={
                          !isLoading
                            ? handleRemoveAccount(account.accountId)
                            : undefined
                        }
                        disabled={disabledActions}
                      >
                        {isLoading ? (
                          <UpdateIcon className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 px-3 py-2 text-sm">
                    <div className="flex flex-grow items-center justify-between">
                      <span>{t('auto-kick.options.kick')}</span>
                      <Switch
                        checked={current.actions.kick}
                        onCheckedChange={
                          !isLoading
                            ? handleUpdateClaimAction(
                                'kick',
                                account.accountId,
                              )
                            : undefined
                        }
                        disabled={disabledActions}
                      />
                    </div>
                    <div className="flex flex-grow items-center justify-between">
                      <span>{t('auto-kick.options.claim')}</span>
                      <Switch
                        checked={current.actions.claim}
                        onCheckedChange={
                          !isLoading
                            ? handleUpdateClaimAction(
                                'claim',
                                account.accountId,
                              )
                            : undefined
                        }
                        disabled={disabledActions}
                      />
                    </div>
                    <div className="flex flex-grow items-center justify-between">
                      <span>{t('auto-kick.options.transfer-mats')}</span>
                      <Switch
                        checked={current.actions.transferMats}
                        onCheckedChange={
                          !isLoading
                            ? handleUpdateClaimAction(
                                'transferMats',
                                account.accountId,
                              )
                            : undefined
                        }
                        disabled={disabledActions}
                      />
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </div>

      <GoToTop containerId="selector-card" />
    </>
  )
}