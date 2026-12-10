import type { ComboboxOption } from '../../../components/ui/extended/combobox/hooks'
import type { AccountInspectorResult } from '../../../kernel/core/account-inspector'
import type { SoloExitResult } from '../../../kernel/startup/helper'

import { UpdateIcon } from '@radix-ui/react-icons'
import { createRoute } from '@tanstack/react-router'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Route as RootRoute } from '../../__root'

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

import { useGetAccounts } from '../../../hooks/accounts'

import { cn, parseCustomDisplayName } from '../../../lib/utils'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/advanced-mode/account-inspector',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('advanced-mode.title')}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Account Inspector</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <Content />
      </>
    )
  },
})

type CommanderSample = {
  at: string
  signature: string
  level: number
  xp: number
  xpOverflow: number
  postMaxLevel: number
}

const AUTO_REFRESH_MS = 5_000
const MAX_HISTORY = 50

function Row({
  label,
  value,
  highlight,
}: {
  label: string
  value: ReactNode
  highlight?: boolean
}) {
  return (
    <div className="flex justify-between gap-4 py-1 text-sm border-b last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn('font-mono text-right break-all', {
          'text-amber-500 font-semibold': highlight,
        })}
      >
        {value}
      </span>
    </div>
  )
}

function SectionCard({
  title,
  error,
  children,
  raw,
}: {
  title: string
  error?: string | null
  children?: ReactNode
  raw?: unknown
}) {
  return (
    <Card className="w-full">
      <CardHeader className="border-b py-3">
        <CardDescription className="font-semibold text-foreground">
          {title}
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-3 space-y-2">
        {error ? (
          <p className="text-sm text-red-400 font-mono">{error}</p>
        ) : (
          children
        )}
        {raw !== undefined && !error && (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Raw (redacted)
            </summary>
            <pre className="bg-muted/40 max-h-96 mt-2 overflow-auto p-2 rounded text-[11px]">
              {JSON.stringify(raw, null, 2)}
            </pre>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

function Content() {
  const { accountsArray, accountList } = useGetAccounts()

  const [accountId, setAccountId] = useState<string>('')
  const [result, setResult] = useState<AccountInspectorResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(false)
  const [history, setHistory] = useState<Array<CommanderSample>>([])


  const [soloTest, setSoloTest] = useState<SoloExitResult | null>(null)
  const [soloTesting, setSoloTesting] = useState(false)

  const handleTestSoloExit = async () => {
    if (!accountId) {
      return
    }

    setSoloTesting(true)
    setSoloTest(null)

    try {
      setSoloTest(await window.electronAPI.testHelperSoloExit(accountId))
      inspect()
    } catch (err) {
      setSoloTest({
        ok: false,
        steps: [err instanceof Error ? err.message : String(err)],
      })
    } finally {
      setSoloTesting(false)
    }
  }

  const inFlight = useRef(false)

  const options = useMemo<Array<ComboboxOption>>(
    () =>
      accountsArray.map((account) => ({
        keywords: [account.displayName, account.accountId],
        label: parseCustomDisplayName(account)!,
        value: account.accountId,
      })),
    [accountsArray],
  )

  const selectedAccount = accountId ? (accountList[accountId] ?? null) : null

  const inspect = useCallback(async () => {
    if (!accountId || inFlight.current) {
      return
    }

    inFlight.current = true
    setIsLoading(true)

    try {
      const response = await window.electronAPI.inspectAccount(accountId)

      setResult(response)
      setError(null)

      if (response.commander.ok) {
        const commander = response.commander.data

        setHistory((current) => {
          if (current[0]?.signature === commander.signature) {
            return current
          }

          return [
            {
              at: response.fetchedAt,
              signature: commander.signature,
              level: commander.level,
              xp: commander.xp,
              xpOverflow: commander.xpOverflow,
              postMaxLevel: commander.postMaxLevel,
            },
            ...current,
          ].slice(0, MAX_HISTORY)
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      inFlight.current = false
      setIsLoading(false)
    }
  }, [accountId])

  useEffect(() => {
    setResult(null)
    setHistory([])
    setError(null)

    if (accountId) {
      inspect()
    }
  }, [accountId])

  useEffect(() => {
    if (!autoRefresh || !accountId) {
      return
    }

    const timer = setInterval(() => {
      inspect()
    }, AUTO_REFRESH_MS)

    return () => clearInterval(timer)
  }, [autoRefresh, accountId, inspect])

  const handleCopy = () => {
    if (result) {
      navigator.clipboard
        .writeText(JSON.stringify({ result, history }, null, 2))
        .catch(() => {})
    }
  }

  const resolveName = (id: string) =>
    accountList[id]
      ? parseCustomDisplayName(accountList[id])
      : `${id.slice(0, 8)}…`

  return (
    <div className="flex flex-grow">
      <div className="flex flex-col gap-4 items-center max-w-[1680px] mx-auto px-4 md:px-6 py-4 w-full">
        <Card className="max-w-3xl w-full">
          <CardHeader className="border-b">
            <CardDescription>
              Inspect an account&apos;s live data (commander progress, party
              state, invites and join requests). Tokens and connection ids
              are redacted, so the output can be copied and shared.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <div className="flex-1 min-w-0">
                <Combobox
                  className="max-w-full"
                  emptyPlaceholder="No accounts"
                  emptyContent="No matches"
                  placeholder={
                    selectedAccount
                      ? parseCustomDisplayName(selectedAccount)!
                      : 'Select an account'
                  }
                  placeholderSearch="Search account"
                  options={options}
                  value={[]}
                  onChange={() => {}}
                  onSelectItem={setAccountId}
                  emptyContentClassname="py-6 text-center text-sm"
                  disabled={options.length <= 0}
                  hideInputSearchWhenOnlyOneOptionIsAvailable
                  hideSelectorOnSelectItem
                />
              </div>
              <div className="flex gap-2 items-center shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => inspect()}
                  disabled={!accountId || isLoading}
                >
                  <UpdateIcon
                    className={cn('mr-1.5', isLoading && 'animate-spin')}
                  />
                  Refresh
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleCopy}
                  disabled={!result}
                >
                  Copy JSON
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span>
                Auto refresh every {AUTO_REFRESH_MS / 1_000}s (use it during
                a mission to see when the commander values change)
              </span>
              <Switch
                checked={autoRefresh}
                onCheckedChange={setAutoRefresh}
                disabled={!accountId}
              />
            </div>
            {error && (
              <p className="text-sm text-red-400 font-mono">{error}</p>
            )}
          </CardContent>
        </Card>

        {result && (
          <div className="gap-4 grid grid-cols-1 lg:grid-cols-2 max-w-6xl w-full">
            <SectionCard
              title="Commander progress (Auto-Kick trigger)"
              error={result.commander.ok ? null : result.commander.error}
              raw={result.commander.ok ? result.commander.data.attributes : undefined}
            >
              {result.commander.ok && (
                <>
                  <Row label="level" value={result.commander.data.level} />
                  <Row label="xp" value={result.commander.data.xp} />
                  <Row
                    label="xp_overflow"
                    value={result.commander.data.xpOverflow}
                  />
                  <Row
                    label="rewards_claimed_post_max_level (not used)"
                    value={result.commander.data.postMaxLevel}
                  />
                  <Row
                    label="signature (level:xp:xp_overflow)"
                    value={result.commander.data.signature}
                    highlight
                  />
                  <Row
                    label="profile revision"
                    value={result.commander.data.profileRevision ?? '—'}
                  />
                  <div className="pt-2">
                    <p className="text-xs text-muted-foreground mb-1">
                      Changes seen in this session (newest first)
                    </p>
                    <div className="max-h-48 overflow-auto">
                      {history.map((item, index) => (
                        <div
                          className="flex justify-between font-mono text-[11px] py-0.5"
                          key={`${item.at}-${index}`}
                        >
                          <span>
                            {new Date(item.at).toLocaleTimeString()}
                          </span>
                          <span>{item.signature}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </SectionCard>

            <SectionCard
              title="Persistent helper"
              raw={result.helper}
            >
              <Row
                label="status"
                value={result.helper.status}
                highlight={result.helper.status !== 'ready'}
              />
              <Row
                label="account"
                value={result.helper.displayName ?? '—'}
              />
              <Row label="EOS party" value={result.helper.partyId ?? '—'} />
              <Row
                label="ready since"
                value={
                  result.helper.readySince
                    ? new Date(result.helper.readySince).toLocaleTimeString()
                    : '—'
                }
              />
              <Row
                label="last error"
                value={result.helper.lastError ?? '—'}
              />
              <Row
                label="installed game (Epic launcher)"
                value={result.gameVersion?.installed ?? 'not found'}
                highlight={!result.gameVersion?.installed}
              />
              <Row
                label="build id in use"
                value={result.gameVersion?.buildId ?? '—'}
              />
              <div className="pt-2 space-y-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleTestSoloExit}
                  disabled={
                    soloTesting ||
                    !result.helper.accountId ||
                    result.helper.accountId === accountId
                  }
                >
                  <UpdateIcon
                    className={cn('mr-1.5', soloTesting && 'animate-spin')}
                  />
                  Test: full solo exit (force-join + kick)
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Try it from the lobby first: if it works you will see this
                  account join the helper party and then end up alone again.
                </p>
                {soloTest && (
                  <div className="font-mono text-[11px] space-y-0.5">
                    <div
                      className={cn(
                        soloTest.ok ? 'text-green-500' : 'text-red-400',
                      )}
                    >
                      {soloTest.ok ? 'Solo exit OK' : 'Solo exit failed'}
                    </div>
                    {soloTest.steps.map((step, index) => (
                      <div key={`${index}-${step}`}>{step}</div>
                    ))}
                  </div>
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="Party (legacy / MCP lobby)"
              error={result.legacyParty.ok ? null : result.legacyParty.error}
              raw={result.legacyParty.ok ? result.legacyParty.data : undefined}
            >
              {result.legacyParty.ok && (
                <>
                  <Row
                    label="party id"
                    value={result.legacyParty.data.partyId ?? '—'}
                  />
                  <Row
                    label="PartyState_s"
                    value={result.legacyParty.data.partyState ?? '—'}
                    highlight
                  />
                  <Row
                    label="members"
                    value={
                      result.legacyParty.data.members
                        .map(
                          (member) =>
                            `${resolveName(member.accountId)} (${member.role})`,
                        )
                        .join(', ') || '—'
                    }
                  />
                  <Row
                    label="intentions"
                    value={result.legacyParty.data.intentions.length}
                  />
                  <Row
                    label="invites / pending / pings"
                    value={`${result.legacyParty.data.invites.length} / ${result.legacyParty.data.pending.length} / ${result.legacyParty.data.pings.length}`}
                  />
                </>
              )}
            </SectionCard>

            <SectionCard
              title="Party v2 (EOS)"
              error={result.epicParty.ok ? null : result.epicParty.error}
              raw={result.epicParty.ok ? result.epicParty.data.raw : undefined}
            >
              {result.epicParty.ok && (
                <>
                  <Row
                    label="party id"
                    value={result.epicParty.data.partyId ?? '—'}
                  />
                  <Row
                    label="members"
                    value={
                      result.epicParty.data.members
                        .map(resolveName)
                        .join(', ') || '—'
                    }
                  />
                  <Row
                    label="invites"
                    value={result.epicParty.data.invites.length}
                  />
                  <Row
                    label="join_requests"
                    value={result.epicParty.data.joinRequests.length}
                    highlight={result.epicParty.data.joinRequests.length > 0}
                  />
                </>
              )}
            </SectionCard>

            <SectionCard
              title="Matchmaking"
              error={result.matchmaking.ok ? null : result.matchmaking.error}
              raw={result.matchmaking.ok ? result.matchmaking.data.raw : undefined}
            >
              {result.matchmaking.ok && (
                <Row
                  label="in mission (started)"
                  value={String(result.matchmaking.data.started)}
                />
              )}
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  )
}
