import type {
  PlayerAction,
  PlayerLookupResult,
  PlayerRelation,
} from '../../../../types/services/friends'

import { CopyIcon, UpdateIcon } from '@radix-ui/react-icons'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '../../../../components/ui/button'
import { Input } from '../../../../components/ui/input'

import { formatFriendsFor } from '../-columns'

import { useFriendsManagementActions } from '../../../../hooks/management/friends'

import { cn } from '../../../../lib/utils'

const STATUS_LABEL: Record<PlayerRelation['status'], string> = {
  self: 'This is the selected account',
  friend: 'Friends',
  incoming: 'Sent you a friend request',
  outgoing: 'Friend request sent, waiting',
  blocked: 'Blocked',
  none: 'Not friends',
}

const STATUS_CLASS: Record<PlayerRelation['status'], string> = {
  self: 'border-muted-foreground text-muted-foreground',
  friend: 'border-green-600 text-green-600',
  incoming: 'border-yellow-600 text-yellow-600',
  outgoing: 'border-yellow-600 text-yellow-600',
  blocked: 'border-red-600 text-red-600',
  none: 'border-muted-foreground text-muted-foreground',
}

const ACTIONS: Record<
  PlayerRelation['status'],
  Array<{ action: PlayerAction; label: string; danger?: boolean }>
> = {
  self: [],
  none: [
    { action: 'add', label: 'Send friend request' },
    { action: 'block', label: 'Block', danger: true },
  ],
  incoming: [
    { action: 'accept', label: 'Accept' },
    { action: 'decline', label: 'Decline', danger: true },
    { action: 'block', label: 'Block', danger: true },
  ],
  outgoing: [
    { action: 'cancel', label: 'Cancel request', danger: true },
    { action: 'block', label: 'Block', danger: true },
  ],
  friend: [
    { action: 'remove', label: 'Remove friend', danger: true },
    { action: 'block', label: 'Block', danger: true },
  ],
  blocked: [{ action: 'unblock', label: 'Unblock' }],
}

const DONE_MESSAGE: Record<PlayerAction, string> = {
  add: 'Friend request sent.',
  accept: 'Friend request accepted.',
  decline: 'Friend request declined.',
  cancel: 'Friend request cancelled.',
  remove: 'Removed from friends.',
  block: 'Blocked.',
  unblock: 'Unblocked.',
}

export function FindPlayer() {
  const { account, updateLoading } = useFriendsManagementActions()
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [result, setResult] = useState<PlayerLookupResult | null>(null)
  const [running, setRunning] = useState<PlayerAction | null>(null)
  const [armed, setArmed] = useState<PlayerAction | null>(null)

  useEffect(() => {
    setResult(null)
    setArmed(null)
  }, [account?.accountId])

  useEffect(() => {
    if (!armed) return
    const timeout = setTimeout(() => setArmed(null), 5_000)
    return () => clearTimeout(timeout)
  }, [armed])

  const handleSearch = async () => {
    if (!account || !query.trim() || searching) return

    setSearching(true)
    setArmed(null)

    try {
      setResult(await window.electronAPI.lookupFriendPlayer(account, query))
    } catch (error) {
      setResult({
        error: (error as Error)?.message ?? 'Search failed.',
        player: null,
        relation: null,
      })
    } finally {
      setSearching(false)
    }
  }

  const handleAction =
    (action: PlayerAction, danger?: boolean) => async () => {
      if (!account || !result?.player || running) return

      if (danger && armed !== action) {
        setArmed(action)
        return
      }

      setArmed(null)
      setRunning(action)

      try {
        const response = await window.electronAPI.friendPlayerAction(
          account,
          result.player.accountId,
          action
        )

        if (response.ok) {
          toast.success(DONE_MESSAGE[action])
        } else {
          toast.error(response.error ?? 'Something went wrong.')
        }

        if (response.relation) {
          setResult((prev) =>
            prev ? { ...prev, relation: response.relation } : prev
          )
        }
      } catch (error) {
        toast.error((error as Error)?.message ?? 'Something went wrong.')
      } finally {
        setRunning(null)
        updateLoading(true)
        window.electronAPI.requestFriendsSummary(account)
      }
    }

  const handleCopy = (value: string) => () => {
    navigator.clipboard
      .writeText(value)
      .then(() => toast.success('Epic ID copied.'))
      .catch(() => {})
  }

  const relation = result?.relation ?? null
  const player = result?.player ?? null
  const since = relation?.created ? formatFriendsFor(relation.created) : null

  return (
    <div className="border max-w-lg p-4 rounded space-y-3 w-full">
      <p className="font-semibold text-sm">Find player</p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          handleSearch()
        }}
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Display name, PSN / Xbox name or Epic ID"
          disabled={!account}
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          className="h-10 shrink-0"
          disabled={!account || !query.trim() || searching}
        >
          {searching ? <UpdateIcon className="animate-spin size-4" /> : 'Search'}
        </Button>
      </form>

      {!account && (
        <p className="text-muted-foreground text-xs">Select an account first.</p>
      )}

      {result?.error && !player && (
        <p className="text-destructive text-sm">{result.error}</p>
      )}

      {player && (
        <div className="bg-muted/25 border p-3 rounded space-y-2.5">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <span className="font-bold text-base">
              {player.displayName ?? '(no Epic name)'}
            </span>
            {relation && (
              <span
                className={cn(
                  'border font-bold leading-none px-2 py-1 rounded text-[0.65rem] uppercase',
                  STATUS_CLASS[relation.status]
                )}
              >
                {STATUS_LABEL[relation.status]}
              </span>
            )}
          </div>

          <div className="flex gap-2 items-center text-xs">
            <span className="text-muted-foreground shrink-0">Epic ID</span>
            <code className="bg-black/40 px-1.5 py-0.5 rounded select-all truncate">
              {player.accountId}
            </code>
            <button
              type="button"
              title="Copy Epic ID"
              className="hover:text-white shrink-0 text-muted-foreground"
              onClick={handleCopy(player.accountId)}
            >
              <CopyIcon className="size-3.5" />
            </button>
          </div>

          {player.platforms.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {player.platforms.map((platform) => (
                <span key={platform.type}>
                  <span className="text-muted-foreground uppercase">
                    {platform.type}
                  </span>{' '}
                  {platform.name}
                </span>
              ))}
            </div>
          )}

          {relation && relation.status !== 'none' && relation.status !== 'self' && (
            <div className="gap-x-4 gap-y-1 grid grid-cols-2 text-xs">
              {relation.created && (
                <span>
                  <span className="text-muted-foreground">
                    {relation.status === 'friend'
                      ? 'Friends since'
                      : relation.status === 'blocked'
                        ? 'Blocked since'
                        : 'Request since'}
                  </span>{' '}
                  {new Date(relation.created).toLocaleDateString()}
                  {since ? ` (${since})` : ''}
                </span>
              )}
              {relation.mutual !== null && (
                <span>
                  <span className="text-muted-foreground">Mutual friends</span>{' '}
                  {relation.mutual}
                </span>
              )}
              {relation.alias && (
                <span>
                  <span className="text-muted-foreground">Nickname</span>{' '}
                  {relation.alias}
                </span>
              )}
              {relation.note && (
                <span className="col-span-2">
                  <span className="text-muted-foreground">Note</span>{' '}
                  {relation.note}
                </span>
              )}
              {relation.favorite && (
                <span className="text-yellow-500">Favourite</span>
              )}
            </div>
          )}

          {result?.error && <p className="text-destructive text-xs">{result.error}</p>}

          {relation && ACTIONS[relation.status].length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {ACTIONS[relation.status].map(({ action, label, danger }) => (
                <Button
                  key={action}
                  size="sm"
                  variant={
                    armed === action
                      ? 'destructive'
                      : danger
                        ? 'secondary'
                        : 'default'
                  }
                  className="gap-1.5"
                  disabled={running !== null}
                  onClick={handleAction(action, danger)}
                >
                  {running === action && (
                    <UpdateIcon className="animate-spin size-4" />
                  )}
                  {armed === action ? `Confirm: ${label.toLowerCase()}` : label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
