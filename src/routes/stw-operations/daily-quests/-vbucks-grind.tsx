import type { WorldInfoMission } from '../../../types/data/advanced-mode/world-info'
import type {
  VBucksGrindAccount,
  VBucksGrindQuest,
} from '../../../kernel/core/vbucks-grind'

import { CheckIcon, UpdateIcon } from '@radix-ui/react-icons'
import { SquareCheckBigIcon, SquareIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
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
  const { accountsArray } = useGetAccounts()
  const { data: worldInfo, isFetching } = useWorldInfo()
  const { results, setResults } = useGrindStore()
  const [checkingAll, setCheckingAll] = useState(false)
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
          {overall && (
            <span className="basis-full flex gap-2 items-center">
              <span className="font-semibold text-xs">All accounts:</span>
              <SummaryLine summary={overall} />
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-6 space-y-3">
        {accountsArray.map((account) => {
          const result = results[account.accountId]
          const isChecking = checking.includes(account.accountId)

          return (
            <AccountRow
              key={account.accountId}
              name={parseCustomDisplayName(account)}
              result={result}
              alerts={alerts}
              isChecking={isChecking}
              onCheck={() => handleCheckOne(account.accountId)}
            />
          )
        })}
      </CardContent>
    </Card>
  )
}

function AccountRow({
  alerts,
  isChecking,
  name,
  result,
  onCheck,
}: {
  alerts: Array<VBucksAlert>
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

  return (
    <div className="bg-muted/10 border rounded-lg">
      <div className="border-b flex flex-wrap gap-2 items-center px-3 py-2">
        <h4 className="font-semibold min-w-0 text-sm truncate">{name}</h4>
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
