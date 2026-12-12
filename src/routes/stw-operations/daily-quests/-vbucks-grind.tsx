import type { CSSProperties } from 'react'
import type { SelectOption } from '../../../components/ui/third-party/extended/input-tags'
import type { WorldInfoMission } from '../../../types/data/advanced-mode/world-info'
import type {
  VBucksGrindAccount,
  VBucksGrindQuest,
} from '../../../kernel/core/vbucks-grind'

import { CheckIcon, UpdateIcon } from '@radix-ui/react-icons'
import { domToBlob } from 'modern-screenshot'
import {
  Copy,
  EyeOff,
  LayoutGrid,
  SquareCheckBigIcon,
  SquareIcon,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'

import dailyQuestsTotal from '../../../data/dailiy-quests.json'
import questRewards from '../../../data/quest-rewards.json'

import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'


import {
  MissionItem,
  MissionsContainer,
  Modifiers,
} from '../../-index/-components/-missions'

import { AccountSelectors } from '../../../components/selectors/accounts'
import { useAccountSelectorData } from '../../../components/selectors/accounts/hooks'

import { useGetAccounts } from '../../../hooks/accounts'
import { useWorldInfo } from '../../../hooks/advanced-mode/world-info'

import { toast } from '../../../lib/notifications'
import { assets } from '../../../lib/repository'
import { cn, parseCustomDisplayName } from '../../../lib/utils'

type VBucksAlert = {
  alertId: string
  quantity: number
  mission: WorldInfoMission
}

/**
 * Results stay while the app is open, also after leaving the page
 */
const useGrindStore = create<{
  results: Record<string, VBucksGrindAccount>
  setResults: (list: Array<VBucksGrindAccount>) => void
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

type QuestReward = { quantity: number; templateId: string }

function questMtx(templateId: string) {
  const rewards =
    (questRewards as unknown as Record<string, Array<QuestReward>>)[
      templateId
    ] ?? []

  return (
    rewards.find(
      (reward) =>
        reward.templateId.toLowerCase() === 'accountresource:currency_mtxswap',
    )?.quantity ?? 0
  )
}

function questTotal(templateId: string) {
  const key = templateId.replace(/^Quest:/i, '').toLowerCase()

  return (dailyQuestsTotal as Record<string, number>)[key] ?? null
}

/**
 * Keeps the first and last letter: ImNotWak -> I***k
 */
function maskName(name: string) {
  const letters = [...name.trim()]

  if (letters.length <= 2) {
    return `${letters[0] ?? ''}***`
  }

  return `${letters[0]}***${letters[letters.length - 1]}`
}

function readList(key: string): Array<string> {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]')

    return Array.isArray(value)
      ? value.filter((item) => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

const vbucksIcon = assets('currency_mtxswap')
const xrayIcon = assets('currency_xrayllama')

type GrindSummary = {
  vbucksDone: number
  vbucksLeft: number
  xrayDone: number
  xrayLeft: number
}

function summarize(
  result: VBucksGrindAccount | undefined,
  alerts: Array<VBucksAlert>,
): GrindSummary | null {
  if (!result?.available) {
    return null
  }

  const claimed = new Set(result.claimedAlertIds)
  const summary: GrindSummary = {
    vbucksDone: 0,
    vbucksLeft: 0,
    xrayDone: 0,
    xrayLeft: 0,
  }

  alerts.forEach((alert) => {
    if (claimed.has(alert.alertId)) {
      summary.vbucksDone += alert.quantity
    } else {
      summary.vbucksLeft += alert.quantity
    }
  })

  result.quests.forEach((quest) => {
    const reward = questMtx(quest.templateId)
    const done = quest.state === 'claimed'

    // Founders get V-Bucks from dailies, everyone else X-Ray Tickets
    if (result.founder) {
      summary[done ? 'vbucksDone' : 'vbucksLeft'] += reward
    } else {
      summary[done ? 'xrayDone' : 'xrayLeft'] += reward
    }
  })

  return summary
}

function Amount({
  icon,
  value,
  className,
}: {
  icon: string
  value: number
  className?: string
}) {
  return (
    <span className={cn('flex gap-1 items-center', className)}>
      <img
        src={icon}
        alt=""
        className="size-4"
      />
      <span className="font-bold">{value.toLocaleString()}</span>
    </span>
  )
}

function SummaryLine({ summary }: { summary: GrindSummary }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 items-center text-xs">
      <span className="flex gap-1.5 items-center text-green-500">
        Done today:
        <Amount
          icon={vbucksIcon}
          value={summary.vbucksDone}
        />
        {summary.xrayDone > 0 && (
          <Amount
            icon={xrayIcon}
            value={summary.xrayDone}
          />
        )}
      </span>
      <span className="flex gap-1.5 items-center text-muted-foreground">
        Left today:
        <Amount
          icon={vbucksIcon}
          value={summary.vbucksLeft}
          className="text-white"
        />
        {summary.xrayLeft > 0 && (
          <Amount
            icon={xrayIcon}
            value={summary.xrayLeft}
            className="text-white"
          />
        )}
      </span>
    </span>
  )
}

export function VBucksGrind() {
  const { accountsArray: allAccounts } = useGetAccounts()
  const [selectedAccounts, setSelectedAccounts] = useState<Array<string>>(
    () => readList('vbucks-grind:accounts'),
  )
  const [selectedTags, setSelectedTags] = useState<Array<string>>(() =>
    readList('vbucks-grind:tags'),
  )
  const {
    accounts: accountOptions,
    isSelectedEmpty,
    parsedSelectedAccounts,
    parsedSelectedTags,
    tags: tagOptions,
    getAccounts,
  } = useAccountSelectorData({ selectedAccounts, selectedTags })
  const accountsArray = isSelectedEmpty ? [] : getAccounts()

  const updateAccounts = (value: Array<string>) => {
    setSelectedAccounts(value)
    localStorage.setItem('vbucks-grind:accounts', JSON.stringify(value))
  }
  const updateTags = (value: Array<string>) => {
    setSelectedTags(value)
    localStorage.setItem('vbucks-grind:tags', JSON.stringify(value))
  }
  const onUpdateAccounts = (value: Array<SelectOption>) =>
    updateAccounts(value.map((item) => item.value))
  const onUpdateTags = (value: Array<SelectOption>) =>
    updateTags(value.map((item) => item.value))
  const { data: worldInfo, isFetching } = useWorldInfo()
  const { results, setResults } = useGrindStore()
  const [checkingAll, setCheckingAll] = useState(false)
  const [compact, setCompact] = useState(
    () => localStorage.getItem('vbucks-grind:compact') === '1',
  )

  const checkedFounders = allAccounts.filter(
    (account) => results[account.accountId]?.founder,
  )
  const checkedNonFounders = accountsArray.filter(
    (account) =>
      results[account.accountId]?.available &&
      !results[account.accountId]?.founder,
  )

  const handleFoundersOnly = () => {
    const keep = accountsArray
      .filter((account) => results[account.accountId]?.founder)
      .map((account) => account.accountId)

    updateAccounts(keep)
    updateTags([])
    toast(`${keep.length} founder accounts kept`)
  }

  const gridRef = useRef<HTMLDivElement>(null)
  const [copying, setCopying] = useState(false)

  const handleCopyImage = async () => {
    if (!gridRef.current || copying) return

    setCopying(true)

    try {
      const blob = await domToBlob(gridRef.current, {
        backgroundColor: 'hsl(240 3% 6%)',
        type: 'image/png',
        scale: 2,
        // Leave the reload buttons out of the shared image
        filter: (node) =>
          !(node instanceof HTMLElement && node.dataset.noCapture),
      })

      await window.navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ])
      toast('Image copied: paste it anywhere')
    } catch {
      toast('Could not copy the image')
    } finally {
      setCopying(false)
    }
  }

  const [hideNames, setHideNames] = useState(
    () => localStorage.getItem('vbucks-grind:hide-names') === '1',
  )

  const toggleHideNames = () => {
    setHideNames((prev) => {
      localStorage.setItem('vbucks-grind:hide-names', prev ? '0' : '1')

      return !prev
    })
  }

  const toggleCompact = () => {
    setCompact((prev) => {
      localStorage.setItem('vbucks-grind:compact', prev ? '0' : '1')

      return !prev
    })
  }
  const [checking, setChecking] = useState<Array<string>>([])

  const alerts = useMemo(() => {
    const list: Array<VBucksAlert> = []

    worldInfo.forEach((missions) => {
      missions.forEach((mission) => {
        const alertId = mission.raw.alert?.missionAlertGuid
        const quantity = mission.ui.alert.rewards
          .filter((reward) => reward.itemId.includes('currency_mtxswap'))
          .reduce((total, reward) => total + reward.quantity, 0)

        if (alertId && quantity > 0) {
          list.push({ alertId, quantity, mission })
        }
      })
    })

    return list.sort(
      (a, b) => a.mission.ui.powerLevel - b.mission.ui.powerLevel,
    )
  }, [worldInfo])

  const alertsTotal = alerts.reduce((total, item) => total + item.quantity, 0)
  const overall = accountsArray.reduce<GrindSummary | null>(
    (accumulator, account) => {
      const summary = summarize(results[account.accountId], alerts)

      if (!summary) {
        return accumulator
      }

      const base = accumulator ?? {
        vbucksDone: 0,
        vbucksLeft: 0,
        xrayDone: 0,
        xrayLeft: 0,
      }

      return {
        vbucksDone: base.vbucksDone + summary.vbucksDone,
        vbucksLeft: base.vbucksLeft + summary.vbucksLeft,
        xrayDone: base.xrayDone + summary.xrayDone,
        xrayLeft: base.xrayLeft + summary.xrayLeft,
      }
    },
    null,
  )

  const runCheck = async (accountIds: Array<string>) => {
    setChecking((prev) => [...new Set([...prev, ...accountIds])])

    try {
      const list = await window.electronAPI.vbucksGrindCheck(accountIds)

      setResults(list)

      return list
    } finally {
      setChecking((prev) => prev.filter((id) => !accountIds.includes(id)))
    }
  }

  const handleCheckAll = async () => {
    if (checkingAll || accountsArray.length === 0) return

    setCheckingAll(true)

    try {
      const list = await runCheck(accountsArray.map((item) => item.accountId))
      const failed = list.filter((item) => !item.available).length

      toast(
        failed > 0
          ? `${list.length - failed} accounts checked, ${failed} failed`
          : `${list.length} accounts checked`,
      )
    } catch (error) {
      toast((error as Error)?.message ?? 'Error')
    } finally {
      setCheckingAll(false)
    }
  }

  const handleCheckOne = async (accountId: string) => {
    try {
      const [result] = await runCheck([accountId])

      if (result && !result.available) {
        toast(result.errorMessage ?? 'Could not check this account')
      }
    } catch (error) {
      toast((error as Error)?.message ?? 'Error')
    }
  }

  return (
    <Card className="w-full">
      <CardHeader className="border-b">
        <CardTitle className="flex gap-2 items-center text-lg">
          <img
            src={vbucksIcon}
            alt=""
            className="size-6"
          />
          V-Bucks Grind
        </CardTitle>
        <CardDescription>
          How many V-Bucks every account can still get today: the V-Bucks
          mission alerts and the daily quests, with a check on the ones
          already done.
        </CardDescription>
        <div className="flex flex-wrap gap-3 items-center pt-2">
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            onClick={handleCheckAll}
            disabled={checkingAll || accountsArray.length === 0}
          >
            {checkingAll && <UpdateIcon className="animate-spin size-4" />}
            Check all accounts ({accountsArray.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={compact ? 'default' : 'secondary'}
            className="gap-1.5"
            onClick={toggleCompact}
            title="Grid of accounts"
          >
            <LayoutGrid className="size-4" />
            Compact
          </Button>
          {compact && accountsArray.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={handleCopyImage}
              disabled={copying}
              title="Copy the grid as an image to share it"
            >
              {copying ? (
                <UpdateIcon className="animate-spin size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              Copy image
            </Button>
          )}
          {accountsArray.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={hideNames ? 'default' : 'secondary'}
              className="gap-1.5"
              onClick={toggleHideNames}
              title="Hide the account names except the first and last letter (for screenshots)"
            >
              <EyeOff className="size-4" />
              Hide names
            </Button>
          )}
          {checkedNonFounders.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleFoundersOnly}
              title="Daily quests only give V-Bucks to founder accounts"
            >
              Founders only ({checkedFounders.length})
            </Button>
          )}
          <span className="flex gap-1.5 items-center text-muted-foreground text-xs">
            Today: {alerts.length} V-Bucks alerts ·
            <img
              src={vbucksIcon}
              alt=""
              className="size-4"
            />
            {alertsTotal.toLocaleString()}
            {isFetching && alerts.length === 0 && (
              <UpdateIcon className="animate-spin size-3.5" />
            )}
          </span>
          <details
            className="basis-full text-sm"
            open={isSelectedEmpty}
          >
            <summary className="cursor-pointer select-none text-muted-foreground text-xs w-fit hover:text-foreground">
              Accounts ({accountsArray.length}/{allAccounts.length})
            </summary>
            <div className="grid gap-3 mt-2">
              <AccountSelectors
                accounts={{
                  options: accountOptions,
                  value: parsedSelectedAccounts,
                }}
                tags={{
                  options: tagOptions,
                  value: parsedSelectedTags,
                }}
                onUpdateAccounts={onUpdateAccounts}
                onUpdateTags={onUpdateTags}
              />
            </div>
          </details>
          {overall && (
            <span className="basis-full flex gap-2 items-center">
              <span className="font-semibold text-xs">All accounts:</span>
              <SummaryLine summary={overall} />
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-6 space-y-3">
        {accountsArray.length === 0 && (
          <p className="text-muted-foreground text-sm">
            Choose above the accounts you want to follow, usually your founder
            accounts: daily quests only give V-Bucks to founders.
          </p>
        )}
        {compact && accountsArray.length > 0 ? (
          <div
            ref={gridRef}
            className="p-3 rounded-lg space-y-3"
          >
            <div className="flex flex-wrap gap-x-6 gap-y-2 items-end justify-between">
              <div>
                <span className="flex gap-2 items-center font-semibold text-sm">
                  <img
                    src={vbucksIcon}
                    alt=""
                    className="size-4"
                  />
                  V-Bucks Grind ·{' '}
                  {new Date().toLocaleDateString([], {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}{' '}
                  · {accountsArray.length} accounts
                </span>
                {overall && (
                  <span className="flex gap-1.5 items-center mt-1 text-muted-foreground text-xs">
                    Left today:
                    <Amount
                      icon={vbucksIcon}
                      value={overall.vbucksLeft}
                      className="text-white"
                    />
                    {overall.xrayLeft > 0 && (
                      <Amount
                        icon={xrayIcon}
                        value={overall.xrayLeft}
                        className="text-white"
                      />
                    )}
                  </span>
                )}
              </div>
              {overall && (
                <div className="flex flex-col items-end">
                  <span className="text-green-500 text-xs uppercase tracking-wide">
                    Farmed today
                  </span>
                  <span className="flex gap-2 items-center">
                    <img
                      src={vbucksIcon}
                      alt=""
                      className="size-9"
                    />
                    <span className="font-extrabold text-4xl text-green-500">
                      {overall.vbucksDone.toLocaleString()}
                    </span>
                  </span>
                  {overall.xrayDone > 0 && (
                    <span className="flex gap-1 items-center text-muted-foreground text-xs">
                      +
                      <img
                        src={xrayIcon}
                        alt=""
                        className="size-3.5"
                      />
                      {overall.xrayDone.toLocaleString()} X-Ray tickets
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="gap-1.5 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]">
                {accountsArray.map((account) => {
                  const result = results[account.accountId]
                  const isChecking = checking.includes(account.accountId)

                  return (
                    <AccountRow
                      key={account.accountId}
                      compact={compact}
                      name={
                        hideNames
                          ? maskName(parseCustomDisplayName(account))
                          : parseCustomDisplayName(account)
                      }
                      result={result}
                      alerts={alerts}
                      isChecking={isChecking}
                      onCheck={() => handleCheckOne(account.accountId)}
                    />
                  )
                })}
            </div>
            <p className="text-[10px] text-muted-foreground text-right">
              Aerial Launcher
            </p>
          </div>
        ) : (
          accountsArray.map((account) => {
            const result = results[account.accountId]
            const isChecking = checking.includes(account.accountId)

            return (
              <AccountRow
                key={account.accountId}
                compact={compact}
                name={
                  hideNames
                    ? maskName(parseCustomDisplayName(account))
                    : parseCustomDisplayName(account)
                }
                result={result}
                alerts={alerts}
                isChecking={isChecking}
                onCheck={() => handleCheckOne(account.accountId)}
              />
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

function AccountRow({
  alerts,
  compact,
  isChecking,
  name,
  result,
  onCheck,
}: {
  alerts: Array<VBucksAlert>
  compact: boolean
  isChecking: boolean
  name: string
  result?: VBucksGrindAccount
  onCheck: () => void
}) {
  const claimed = new Set(result?.claimedAlertIds ?? [])
  const alertsDone = alerts.filter((alert) => claimed.has(alert.alertId))
  const quests = result?.quests ?? []
  const summary = summarize(result, alerts)
  const isDone =
    !!summary && summary.vbucksLeft === 0 && summary.xrayLeft === 0

  if (compact) {
    return (
      <div
        className={cn(
          'bg-muted/10 border flex flex-col gap-1 p-1.5 rounded-md',
          isDone && 'bg-green-500/10 border-green-500/50',
        )}
      >
        <div className="flex gap-1 items-center">
          <span
            className="flex-1 font-semibold min-w-0 text-xs truncate"
            title={name}
          >
            {name}
          </span>
          <button
            type="button"
            data-no-capture="true"
            className="shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-50"
            onClick={onCheck}
            disabled={isChecking}
            title="Reload this account"
            aria-label="Reload this account"
          >
            <UpdateIcon className={cn('size-3.5', isChecking && 'animate-spin')} />
          </button>
        </div>

        {!result ? (
          <span className="py-1.5 text-center text-muted-foreground text-[10px]">
            Not checked
          </span>
        ) : !result.available ? (
          <span
            className="py-1.5 text-center text-red-400 text-[10px]"
            title={result.errorMessage ?? undefined}
          >
            Could not check
          </span>
        ) : (
          <>
            <div className="flex flex-col items-center">
              {isDone ? (
                <span className="flex gap-1 items-center font-bold text-green-500 text-sm">
                  <CheckIcon className="size-4" />
                  Done
                </span>
              ) : (
                <span className="flex gap-1.5 items-center">
                  <img
                    src={vbucksIcon}
                    alt=""
                    className="size-4"
                  />
                  <span className="font-bold text-base">
                    {(summary?.vbucksLeft ?? 0).toLocaleString()}
                  </span>
                </span>
              )}
              <span className="text-[10px] text-muted-foreground">
                {isDone ? (
                  <>
                    {(summary?.vbucksDone ?? 0).toLocaleString()} V-Bucks today
                  </>
                ) : (
                  <>
                    left ·{' '}
                    <span className="text-green-500">
                      {(summary?.vbucksDone ?? 0).toLocaleString()} done
                    </span>
                  </>
                )}
              </span>
              {!result.founder && (
                <span
                  className="mt-0.5 text-[9px] text-muted-foreground uppercase whitespace-nowrap"
                  title={`Not a founder: daily quests give X-Ray tickets (${summary?.xrayLeft ?? 0} left)`}
                >
                  No founder
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-0.5 justify-center">
              {alerts.map((alert) => {
                const done = claimed.has(alert.alertId)
                const zone = alert.mission.ui.mission.zone

                return (
                  <span
                    key={alert.alertId}
                    className={cn(
                      'border flex font-bold items-center justify-center rounded size-4 text-[9px] uppercase',
                      done
                        ? 'bg-green-500/20 border-green-500 text-green-500'
                        : 'border-[color:var(--zone-color)] text-[color:var(--zone-color)]',
                    )}
                    style={{ '--zone-color': zone.color } as CSSProperties}
                    title={`⚡${alert.mission.ui.powerLevel} · ${alert.quantity} V-Bucks · ${done ? 'done' : 'not done'}`}
                  >
                    {done ? <CheckIcon className="size-3" /> : zone.letter}
                  </span>
                )
              })}
              {quests.length > 0 && alerts.length > 0 && (
                <span className="bg-border mx-1 w-px" />
              )}
              {quests.map((quest) => (
                <span
                  key={quest.questId}
                  className={cn(
                    'border flex items-center justify-center rounded-full size-4',
                    quest.state === 'claimed'
                      ? 'bg-green-500/20 border-green-500 text-green-500'
                      : 'border-muted-foreground/40 text-muted-foreground',
                  )}
                  title={`${quest.name} · ${quest.state === 'claimed' ? 'done' : 'not done'}`}
                >
                  {quest.state === 'claimed' ? (
                    <CheckIcon className="size-3" />
                  ) : (
                    <span className="text-[7px]">D</span>
                  )}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="bg-muted/10 border rounded-lg">
      <div className="border-b flex flex-wrap gap-2 items-center px-3 py-2">
        <h4 className="font-semibold min-w-0 text-sm truncate">{name}</h4>
        {result?.available && !result.founder && (
          <span className="border px-1.5 rounded text-[10px] text-muted-foreground uppercase">
            No founder
          </span>
        )}
        {summary &&
          (isDone ? (
            <span className="flex gap-1 items-center ml-1 text-green-500 text-xs">
              <CheckIcon className="size-4" />
              All done today
              <Amount
                icon={vbucksIcon}
                value={summary.vbucksDone}
              />
            </span>
          ) : (
            <span className="ml-1">
              <SummaryLine summary={summary} />
            </span>
          ))}
        <span className="flex-1" />
        {result && (
          <span className="text-[11px] text-muted-foreground">
            {new Date(result.checkedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 px-2"
          onClick={onCheck}
          disabled={isChecking}
          title="Reload this account"
          aria-label="Reload this account"
        >
          <UpdateIcon className={cn('size-3.5', isChecking && 'animate-spin')} />
        </Button>
      </div>

      <div className="p-3 space-y-3 text-xs">
        {!result ? (
          <p className="text-muted-foreground">
            Not checked yet: press the reload button or Check all accounts.
          </p>
        ) : !result.available ? (
          <p className="text-red-400">{result.errorMessage}</p>
        ) : (
          <>
            <div>
              <p className="font-semibold mb-1.5 text-muted-foreground">
                V-Bucks alerts ({alertsDone.length}/{alerts.length})
              </p>
              {alerts.length === 0 ? (
                <p className="text-muted-foreground">
                  No V-Bucks alerts today.
                </p>
              ) : (
                <MissionsContainer>
                  {alerts.map((alert) => {
                    const done = claimed.has(alert.alertId)

                    return (
                      <div
                        key={alert.alertId}
                        className={cn(
                          'flex gap-1 items-center rounded',
                          done && 'bg-[rgb(52_211_117_/_10%)]',
                        )}
                        title={done ? 'Completed today' : 'Not done yet'}
                      >
                        <span
                          className={cn(
                            'flex items-center justify-center shrink-0 size-7',
                            done
                              ? 'text-[var(--zone-color-stonewood)]'
                              : 'text-muted-foreground/40',
                          )}
                        >
                          {done ? (
                            <SquareCheckBigIcon size={14} />
                          ) : (
                            <SquareIcon size={14} />
                          )}
                        </span>
                        <div className="flex-1 min-w-0">
                          <MissionItem
                            data={alert.mission}
                            hideCompletedCheck
                            hideScreenshotButton
                          >
                            <img
                              src={vbucksIcon}
                              className="img-type"
                            />
                            {alert.quantity.toLocaleString()}
                            <Modifiers
                              data={alert.mission.ui.mission.modifiers}
                            />
                          </MissionItem>
                        </div>
                      </div>
                    )
                  })}
                </MissionsContainer>
              )}
            </div>

            <div>
              <p className="font-semibold mb-1.5 text-muted-foreground">
                Daily quests
              </p>
              {quests.length === 0 ? (
                <p className="text-muted-foreground">No daily quests.</p>
              ) : (
                <div className="space-y-1">
                  {quests.map((quest) => (
                    <QuestRow
                      key={quest.questId}
                      quest={quest}
                      founder={result.founder}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function QuestRow({
  founder,
  quest,
}: {
  founder: boolean
  quest: VBucksGrindQuest
}) {
  const { t } = useTranslation(['stw-operations'])
  const done = quest.state === 'claimed'
  const key = quest.templateId.replace(/^Quest:/i, '').toLowerCase()
  const total = questTotal(quest.templateId)
  const reward = questMtx(quest.templateId)

  return (
    <div
      className={cn(
        'flex gap-2 items-center px-1.5 py-1 rounded',
        done && 'bg-green-500/10 text-green-500',
      )}
    >
      {done ? (
        <CheckIcon className="shrink-0 size-4" />
      ) : (
        <span className="border inline-block rounded-full shrink-0 size-3.5" />
      )}
      <span
        className="flex-1 min-w-0 truncate"
        title={quest.templateId}
      >
        {t(`daily-quests.quests.${key}`, { defaultValue: quest.name })}
      </span>
      {!done && total !== null && (
        <span className="shrink-0 text-muted-foreground">
          {Math.min(quest.progress, total)}/{total}
        </span>
      )}
      {reward > 0 && (
        <span className="flex gap-1 items-center shrink-0">
          <img
            src={founder ? vbucksIcon : xrayIcon}
            alt=""
            className="size-4"
          />
          {reward}
        </span>
      )}
    </div>
  )
}
