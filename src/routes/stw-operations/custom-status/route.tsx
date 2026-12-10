import type {
  ComboboxOption,
  ComboboxProps,
} from '../../../components/ui/extended/combobox/hooks'
import type {
  CustomStatusAccountState,
  CustomStatusBackend,
  CustomStatusOnlineType,
  CustomStatusPlatform,
  CustomStatusUpdatePatch,
} from '../../../types/custom-status'

import { useDebouncedCallback } from '@mantine/hooks'
import { UpdateIcon } from '@radix-ui/react-icons'
import { createRoute } from '@tanstack/react-router'
import { LogOut, Trash2 } from 'lucide-react'
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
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
import { Input } from '../../../components/ui/input'
import { Switch } from '../../../components/ui/switch'
import { GoToTop } from '../../../components/go-to-top'

import { Route as RootRoute } from '../../__root'

import { useGetAccounts } from '../../../hooks/accounts'
import { useGetGroups } from '../../../hooks/groups'
import { useCustomizableMenuSettingsVisibility } from '../../../hooks/settings'

import { checkIfCustomDisplayNameIsValid } from '../../../lib/validations/properties'
import { cn, parseCustomDisplayName } from '../../../lib/utils'

const SHOW_DEBUG_CONTROLS: boolean = false

const ONLINE_TYPE_OPTIONS: Array<{
  value: CustomStatusOnlineType
  label: string
  dotClass: string
}> = [
  { value: 'online', label: 'Online', dotClass: 'bg-green-500' },
  { value: 'away', label: 'Away', dotClass: 'bg-yellow-500' },
]

const BACKEND_OPTIONS: Array<{
  value: CustomStatusBackend
  label: string
}> = [
  { value: 'xmpp', label: 'XMPP' },
  { value: 'eos', label: 'EOS' },
]

const PLATFORM_OPTIONS: Array<{
  value: CustomStatusPlatform
  label: string
}> = [
  { value: 'NONE', label: 'None' },
  { value: 'WIN', label: 'PC' },
  { value: 'PSN', label: 'PlayStation' },
  { value: 'XBL', label: 'Xbox' },
  { value: 'SWT', label: 'Nintendo Switch' },
  { value: 'AND', label: 'Android' },
]

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/stw-operations/custom-status',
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
              <BreadcrumbPage>Custom Status</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <Content />
      </>
    )
  },
})

function StatusLegendItem({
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
          'before:bg-gray-600':
            status === AutomationStatusType.DISCONNECTED,
          'before:bg-red-400': status === AutomationStatusType.ERROR,
        },
      )}
    >
      {title}
    </span>
  )
}

function StatusMessageInput({
  defaultValue,
  disabled,
  onCommit,
}: {
  defaultValue: string
  disabled: boolean
  onCommit: (value: string) => void
}) {
  const [text, setText] = useState(defaultValue)
  const lastCommittedRef = useRef(defaultValue)

  useEffect(() => {
    setText(defaultValue)
    lastCommittedRef.current = defaultValue
  }, [defaultValue])

  const commitIfChanged = (value: string) => {
    const normalized = value.replace(/\s+/g, ' ').trim()
    if (normalized === lastCommittedRef.current) {
      return
    }
    lastCommittedRef.current = normalized
    onCommit(normalized)
  }

  const debouncedCommit = useDebouncedCallback((value: string) => {
    commitIfChanged(value)
  }, 500)

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.currentTarget.value.replace(/\s+/g, ' ')
    setText(next)
    debouncedCommit(next)
  }

  return (
    <Input
      placeholder="Custom status message..."
      className="h-8 text-xs"
      value={text}
      disabled={disabled}
      onChange={handleChange}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commitIfChanged(text)
        }
      }}
    />
  )
}

function Content() {
  const { t } = useTranslation(['general'])
  const { accountsArray, accountList } = useGetAccounts()
  const { getGroupTagsByAccountId } = useGetGroups()
  const { getMenuOptionVisibility } =
    useCustomizableMenuSettingsVisibility()

  const [statusMap, setStatusMap] = useState<
    Record<string, CustomStatusAccountState>
  >({})

  useEffect(() => {
    window.electronAPI
      .customStatusGetState()
      .then((snapshot) => setStatusMap(snapshot.accounts))
      .catch(() => {})

    return window.electronAPI.onCustomStatusUpdated((snapshot) => {
      setStatusMap(snapshot.accounts)
    })
  }, [accountsArray.length])

  const options = useMemo<Array<ComboboxOption>>(() => {
    return accountsArray
      .filter((account) => !statusMap[account.accountId])
      .map((account) => {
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
  }, [accountsArray, statusMap, getGroupTagsByAccountId])

  const activeAccounts = useMemo(
    () =>
      Object.keys(statusMap)
        .filter((accountId) => accountList[accountId])
        .map((accountId) => accountList[accountId]),
    [statusMap, accountList],
  )

  const customFilter: ComboboxProps['customFilter'] = (
    _value,
    search,
    keywords,
  ) => {
    const query = search.toLowerCase().trim()
    const matched =
      keywords &&
      keywords.some((keyword) =>
        keyword.toLowerCase().trim().includes(query),
      )

    return matched ? 1 : 0
  }

  const handleSelectAccount = (accountId: string) => {
    void window.electronAPI.customStatusAddAccount(
      accountId,
      '',
      'online',
      'WIN',
      true,
      'eos',
    )
  }

  const handleReload = (ids: Array<string>) => () => {
    if (ids.length === 0) {
      return
    }
    void window.electronAPI.customStatusReload(ids)
  }

  const handleKillOtherSessions = (accountId: string) => () => {
    void window.electronAPI.customStatusKillOtherSessions(accountId)
  }

  const handleRemove = (accountId: string) => () => {
    void window.electronAPI.customStatusRemoveAccount(accountId)
  }

  const handleRemoveAll = () => {
    if (activeAccounts.length === 0) {
      return
    }
    void window.electronAPI.customStatusRemoveAll()
  }

  const handleUpdateConfig = (
    accountId: string,
    patch: CustomStatusUpdatePatch,
  ) => {
    void window.electronAPI.customStatusUpdateConfig(accountId, patch)
  }

  const selectorDisabled = options.length <= 0

  return (
    <>
      <div className="flex flex-grow">
        <div className="flex flex-col items-center max-w-[1680px] mx-auto px-4 md:px-6 py-4 w-full">
          <Card
            className="max-w-2xl w-full"
            id="custom-status-selector-card"
          >
            <CardHeader className="border-b">
              <CardDescription className="bg-[rgb(223_161_42_/_10%)] border-[rgb(223_161_42_/_10%)] border border-l-8 font-bold mb-3 pl-3 py-1 rounded">
                NOTE: Using Periodic Re-publish may interfere with the Auto-Kick
                system.
              </CardDescription>
              <CardDescription>
                Keep selected accounts online with a custom status message and
                platform in Fortnite without opening a party or game client.
              </CardDescription>
              <CardDescription className="flex flex-wrap gap-3 pt-1">
                <StatusLegendItem
                  status={AutomationStatusType.LISTENING}
                  title="Connected"
                />
                <StatusLegendItem
                  status={AutomationStatusType.ERROR}
                  title="Connection Error"
                />
                <StatusLegendItem
                  status={AutomationStatusType.DISCONNECTED}
                  title="Disconnected"
                />
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <div className="flex-1 min-w-0">
                  <Combobox
                    className="max-w-full"
                    emptyPlaceholder={t('form.accounts.no-options')}
                    emptyContent={t('form.accounts.search-empty')}
                    placeholder={t('form.accounts.select')}
                    placeholderSearch={t('form.accounts.placeholder', {
                      context: !getMenuOptionVisibility('showTotalAccounts')
                        ? 'private'
                        : undefined,
                      total: options.length,
                    })}
                    options={options}
                    value={[]}
                    customFilter={customFilter}
                    onChange={() => {}}
                    onSelectItem={handleSelectAccount}
                    emptyContentClassname="py-6 text-center text-sm"
                    disabled={selectorDisabled}
                    disabledItem={selectorDisabled}
                    inputSearchIsDisabled={selectorDisabled}
                    hideInputSearchWhenOnlyOneOptionIsAvailable
                    hideSelectorOnSelectItem
                  />
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleReload(
                      activeAccounts.map(({ accountId }) => accountId),
                    )}
                    disabled={activeAccounts.length <= 0}
                  >
                    Restart All
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleRemoveAll}
                    disabled={activeAccounts.length <= 0}
                  >
                    Remove All
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="gap-4 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] mt-6 w-full">
            {activeAccounts.map((account) => {
              const current = statusMap[account.accountId]
              const isLoading =
                current.status === AutomationStatusType.LOADING
              const isListening =
                current.status === AutomationStatusType.LISTENING
              const isDisconnected =
                current.status === AutomationStatusType.DISCONNECTED
              const isError = current.status === AutomationStatusType.ERROR
              const currentBackend = current.backend ?? 'eos'
              const currentPlatform = PLATFORM_OPTIONS.some(
                (option) => option.value === current.platform,
              )
                ? current.platform
                : 'WIN'

              return (
                <article
                  className="border rounded min-w-0"
                  key={account.accountId}
                >
                  <div className="bg-muted-foreground/5 flex items-center min-h-8 px-0.5 py-0.5 text-muted-foreground text-xs">
                    <span
                      className={cn(
                        'flex gap-1.5 items-center min-w-0 px-2 truncate',
                        {
                          'before:content-[""] before:block before:shrink-0 before:size-2 before:rounded-full':
                            !isLoading,
                          'before:bg-green-600': isListening,
                          'before:bg-gray-600': isDisconnected,
                          'before:bg-red-400': isError,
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
                        title="Reconnect"
                        onClick={
                          !isLoading
                            ? handleReload([account.accountId])
                            : undefined
                        }
                        disabled={isLoading}
                      >
                        <UpdateIcon
                          className={cn(
                            'size-3.5',
                            isLoading && 'animate-spin',
                          )}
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
                        title="Remove"
                        onClick={
                          !isLoading
                            ? handleRemove(account.accountId)
                            : undefined
                        }
                        disabled={isLoading}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 p-3">
                    {SHOW_DEBUG_CONTROLS && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {BACKEND_OPTIONS.map((option) => {
                          const isSelected = currentBackend === option.value

                          return (
                            <button
                              key={option.value}
                              type="button"
                              disabled={isLoading}
                              onClick={() =>
                                handleUpdateConfig(account.accountId, {
                                  backend: option.value,
                                })
                              }
                              className={cn(
                                'border py-1 rounded text-[11px] transition-colors',
                                isSelected
                                  ? 'bg-secondary border-primary/50 text-foreground font-medium'
                                  : 'bg-background border-border hover:bg-muted text-muted-foreground',
                                isLoading && 'opacity-50 cursor-not-allowed',
                              )}
                            >
                              {option.label}
                            </button>
                          )
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      {ONLINE_TYPE_OPTIONS.map((option) => {
                        const isSelected =
                          current.onlineType === option.value

                        return (
                          <button
                            key={option.value}
                            type="button"
                            disabled={isLoading}
                            onClick={() =>
                              handleUpdateConfig(account.accountId, {
                                onlineType: option.value,
                              })
                            }
                            className={cn(
                              'border flex gap-1.5 items-center justify-center py-1 rounded text-xs transition-colors',
                              isSelected
                                ? 'bg-primary border-primary text-primary-foreground font-medium'
                                : 'bg-background border-border hover:bg-muted text-muted-foreground',
                              isLoading && 'opacity-50 cursor-not-allowed',
                            )}
                          >
                            <span
                              className={cn(
                                'rounded-full size-2',
                                option.dotClass,
                              )}
                            />
                            <span>{option.label}</span>
                          </button>
                        )
                      })}
                    </div>

                    <select
                      aria-label="Platform"
                      value={currentPlatform}
                      disabled={isLoading}
                      onChange={(event) =>
                        handleUpdateConfig(account.accountId, {
                          platform: event.currentTarget
                            .value as CustomStatusPlatform,
                        })
                      }
                      className={cn(
                        'bg-background border border-input h-8 px-2.5 rounded-md text-xs text-foreground w-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        isLoading && 'opacity-50 cursor-not-allowed',
                      )}
                    >
                      {PLATFORM_OPTIONS.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <StatusMessageInput
                      defaultValue={current.statusText}
                      disabled={isLoading}
                      onCommit={(statusText) =>
                        handleUpdateConfig(account.accountId, {
                          statusText,
                        })
                      }
                    />

                    <div className="flex items-center justify-between pt-0.5 text-xs">
                      <span
                        className="text-muted-foreground"
                        title={
                          currentBackend === 'xmpp'
                            ? 'Experimental: sends a future XMPP delay timestamp so this status takes precedence over other sessions'
                            : 'Re-publishes your EOS status every 30 seconds'
                        }
                      >
                        {currentBackend === 'xmpp'
                          ? 'Force Priority (Delay)'
                          : 'Periodic Re-publish'}
                      </span>
                      <Switch
                        checked={current.autoOverwrite ?? true}
                        disabled={isLoading}
                        onCheckedChange={(checked) =>
                          handleUpdateConfig(account.accountId, {
                            autoOverwrite: checked,
                          })
                        }
                      />
                    </div>

                    {SHOW_DEBUG_CONTROLS && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 h-7 text-xs w-full"
                        title="Closes all other active OAuth sessions on this account without deleting Device Auths"
                        disabled={isLoading}
                        onClick={handleKillOtherSessions(account.accountId)}
                      >
                        <LogOut className="size-3" />
                        <span>Kill Other Sessions</span>
                      </Button>
                    )}

                    {current.lastError && (
                      <div className="bg-destructive/10 border border-destructive/30 px-2 py-1 rounded text-[11px] text-destructive truncate">
                        {current.lastError}
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </div>

      <GoToTop containerId="custom-status-selector-card" />
    </>
  )
}