import type { SelectOption } from '../../../components/ui/third-party/extended/input-tags'
import type { XpTrackerAccount } from '../../../kernel/core/xp-tracker'

import { CheckIcon, UpdateIcon } from '@radix-ui/react-icons'
import { createRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'

import { images } from '../../../images'

import { Route as RootRoute } from '../../__root'

import { GoToTop } from '../../../components/go-to-top'
import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import { AccountSelectors } from '../../../components/selectors/accounts'
import { useAccountSelectorData } from '../../../components/selectors/accounts/hooks'
import { Badge } from '../../../components/ui/badge'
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
  CardFooter,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'

import { useGetAccounts } from '../../../hooks/accounts'

import { toast } from '../../../lib/notifications'
import { cn, parseCustomDisplayName } from '../../../lib/utils'

const XP_LIMITS = {
  br: 4_000_000,
  creative: 4_000_000,
  stw: 3_200_000,
} as const

const useXpTrackerStore = create<{
  results: Record<string, XpTrackerAccount>
  setResults: (list: Array<XpTrackerAccount>) => void
}>((set) => ({
  results: {},
  setResults: (list) =>
    set((state) => ({
      results: {
        ...state.results,
        ...Object.fromEntries(list.map((item) => [item.accountId, item])),
      },
    })),
}))

function readList(key: string): Array<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

function getNextResetDate(dayOfWeek: number, hourUTC: number): Date {
  const now = new Date()
  const target = new Date(now)
  target.setUTCHours(hourUTC, 0, 0, 0)

  let daysUntil = dayOfWeek - now.getUTCDay()
  if (daysUntil < 0) {
    daysUntil += 7
  } else if (daysUntil === 0 && target <= now) {
    daysUntil = 7
  }

  target.setUTCDate(target.getUTCDate() + daysUntil)
  return target
}

function formatResetDate(date: Date): string {
  return date.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/account-management/xp-tracker',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('account-management.title')}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>
                {t('account-management.options.xp-tracker')}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <Content />
      </>
    )
  },
})

function formatCompactXp(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`
  }

  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}k`
  }

  return `${value}`
}

function XpBarRow({
  label,
  xp,
  limit,
}: {
  label: string
  xp: number
  limit: number
}) {
  const clamped = Math.max(0, xp)
  const percent = Math.min(100, Math.round((clamped / limit) * 100))
  const isComplete = clamped >= limit

  return (
    <div className="space-y-1">
      <div className="flex gap-2 items-center justify-between text-xs">
        <span className="font-medium truncate">{label}</span>
        <span
          className="flex gap-1 items-center shrink-0 tabular-nums text-[11px] text-muted-foreground"
          title={`${clamped.toLocaleString()} / ${limit.toLocaleString()} XP`}
        >
          <img
            src={images.brxp}
            alt=""
            className="size-3.5"
          />
          <span className={cn(isComplete && 'font-medium text-green-500')}>
            {formatCompactXp(clamped)}
          </span>
          <span>/ {formatCompactXp(limit)}</span>
          <span>({percent}%)</span>
          {isComplete && <CheckIcon className="size-3.5 text-green-500" />}
        </span>
      </div>
      <div className="bg-muted h-1.5 overflow-hidden rounded-full w-full">
        <div
          className={cn(
            'h-full rounded-full transition-all',
            isComplete ? 'bg-green-500' : 'bg-primary',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

function Content() {
  const { accountList } = useGetAccounts()
  const [selectedAccounts, setSelectedAccounts] = useState<Array<string>>(() =>
    readList('xp-tracker:accounts'),
  )
  const [selectedTags, setSelectedTags] = useState<Array<string>>(() =>
    readList('xp-tracker:tags'),
  )

  const {
    accounts: accountOptions,
    areThereAccounts,
    isSelectedEmpty,
    parsedSelectedAccounts,
    parsedSelectedTags,
    tags: tagOptions,
    getAccounts,
  } = useAccountSelectorData({ selectedAccounts, selectedTags })

  const resolvedAccounts = isSelectedEmpty ? [] : getAccounts()
  const { results, setResults } = useXpTrackerStore()
  const [isLoading, setIsLoading] = useState(false)
  const [reloadingIds, setReloadingIds] = useState<Array<string>>([])

  const updateAccounts = (value: Array<SelectOption>) => {
    const ids = value.map((item) => item.value)
    setSelectedAccounts(ids)
    localStorage.setItem('xp-tracker:accounts', JSON.stringify(ids))
  }

  const updateTags = (value: Array<SelectOption>) => {
    const next = value.map((item) => item.value)
    setSelectedTags(next)
    localStorage.setItem('xp-tracker:tags', JSON.stringify(next))
  }

  const checkAccounts = async (accountIds: Array<string>) => {
    setReloadingIds((prev) => [...new Set([...prev, ...accountIds])])
    try {
      const list = await window.electronAPI.xpTrackerCheck(accountIds)
      setResults(list)
      return list
    } finally {
      setReloadingIds((prev) => prev.filter((id) => !accountIds.includes(id)))
    }
  }

  const handleCheck = async () => {
    if (isLoading || resolvedAccounts.length === 0) return
    setIsLoading(true)
    try {
      const list = await checkAccounts(
        resolvedAccounts.map((account) => account.accountId),
      )
      const failed = list.filter((item) => !item.available).length
      if (failed > 0) {
        toast(`${list.length - failed}/${list.length} accounts checked`)
      }
    } catch (error) {
      toast((error as Error)?.message ?? 'Failed to fetch XP data')
    } finally {
      setIsLoading(false)
    }
  }

  const handleReloadOne = async (accountId: string) => {
    if (reloadingIds.includes(accountId)) return
    try {
      const [item] = await checkAccounts([accountId])
      if (item && !item.available) {
        toast(item.errorMessage ?? 'Could not check this account')
      }
    } catch (error) {
      toast((error as Error)?.message ?? 'Failed to fetch XP data')
    }
  }

  const thursdayReset = formatResetDate(getNextResetDate(4, 13))
  const tuesdayReset = formatResetDate(getNextResetDate(2, 14))
  const checkedAccounts = resolvedAccounts.filter(
    (account) => results[account.accountId],
  )

  return (
    <>
      <div className="flex flex-grow mb-10">
        <div
          className={cn(
            'flex flex-col gap-4 items-center w-full',
            checkedAccounts.length === 0 && 'justify-center',
          )}
        >
          <Card
            className="max-w-lg w-full"
            id="xp-tracker-selector-card"
          >
            <CardHeader className="border-b">
              <CardDescription>
                Check season level and weekly XP progress for the selected
                accounts.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 pt-6">
              <AccountSelectors
                accounts={{
                  options: accountOptions,
                  value: parsedSelectedAccounts,
                }}
                tags={{
                  options: tagOptions,
                  value: parsedSelectedTags,
                }}
                onUpdateAccounts={updateAccounts}
                onUpdateTags={updateTags}
                isDisabled={!areThereAccounts}
              />
            </CardContent>
            <CardFooter>
              <Button
                className="w-full"
                onClick={handleCheck}
                disabled={
                  isLoading || resolvedAccounts.length === 0 || !areThereAccounts
                }
              >
                {isLoading ? (
                  <UpdateIcon className="animate-spin" />
                ) : (
                  'Check XP'
                )}
              </Button>
            </CardFooter>
          </Card>

          {checkedAccounts.length > 0 && (
            <div className="max-w-lg space-y-3 w-full">
              <p className="text-center text-muted-foreground text-xs">
                BR & Creative reset {thursdayReset} · STW resets {tuesdayReset}
              </p>
              <div className="gap-3 grid grid-cols-2 w-full">
                {checkedAccounts.map((account) => {
                  const data = results[account.accountId]
                  const isReloading = reloadingIds.includes(account.accountId)
                  const accountData = accountList[account.accountId]
                  const displayName = accountData
                    ? parseCustomDisplayName(accountData)
                    : account.displayName

                  return (
                    <Card
                      key={account.accountId}
                      className="w-full"
                    >
                      <CardHeader className="border-b px-3 py-2">
                        <div className="flex gap-1.5 items-center justify-between">
                          <div className="flex flex-wrap gap-1.5 items-center min-w-0">
                            <CardTitle className="text-sm truncate">
                              {displayName}
                            </CardTitle>
                            {data.seasonLevel !== null && (
                              <Badge
                                variant="secondary"
                                className="font-normal px-1.5 py-0 shrink-0 text-[11px]"
                                title={`Season Level ${data.seasonLevel}`}
                              >
                                Lvl {data.seasonLevel}
                              </Badge>
                            )}
                            {data.hasCrewXpBoost && (
                              <Badge
                                variant="secondary"
                                className="font-normal px-1.5 py-0 shrink-0 text-[11px] text-green-500"
                                title="Fortnite Crew +20% XP Boost active"
                              >
                                +20% Crew
                              </Badge>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="shrink-0 size-7"
                            title="Reload this account"
                            disabled={isReloading}
                            onClick={() => handleReloadOne(account.accountId)}
                          >
                            <UpdateIcon
                              className={cn(
                                'size-3.5',
                                isReloading && 'animate-spin',
                              )}
                            />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-3 space-y-2.5">
                        {!data.available ? (
                          <p className="text-red-400 text-xs">
                            {data.errorMessage ?? 'Could not fetch XP data'}
                          </p>
                        ) : (
                          <>
                            <XpBarRow
                              label="Battle Royale"
                              xp={data.brXp}
                              limit={XP_LIMITS.br}
                            />
                            <XpBarRow
                              label="Creative"
                              xp={data.creativeXp}
                              limit={XP_LIMITS.creative}
                            />
                            <XpBarRow
                              label="Save the World"
                              xp={data.stwXp}
                              limit={XP_LIMITS.stw}
                            />
                          </>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <GoToTop containerId="xp-tracker-selector-card" />
    </>
  )
}
