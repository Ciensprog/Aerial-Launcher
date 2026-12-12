import type {
  FriendsBulkAction,
  PlayerAction,
  PlayerLookupResult,
  PlayerRelation,
} from '../../../../types/services/friends'

import { CopyIcon, Cross2Icon, UpdateIcon } from '@radix-ui/react-icons'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '../../../../components/ui/button'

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

/**
 * Player info (Epic ID, relation, since, mutuals...) with the actions that
 * fit the current relation. Used by Find player and by clicking a row in
 * the Friends / Incoming / Outgoing / Blocklist tables.
 */
export function PlayerDetails({
  result,
  setResult,
}: {
  result: PlayerLookupResult | null
  setResult: (
    update: (prev: PlayerLookupResult | null) => PlayerLookupResult | null,
  ) => void
}) {
  const { account, updateLoading } = useFriendsManagementActions()
  const [running, setRunning] = useState<PlayerAction | null>(null)
  const [armed, setArmed] = useState<PlayerAction | null>(null)

  useEffect(() => {
    setArmed(null)
  }, [result?.player?.accountId, account?.accountId])

  useEffect(() => {
    if (!armed) return
    const timeout = setTimeout(() => setArmed(null), 5_000)
    return () => clearTimeout(timeout)
  }, [armed])

  const handleAction = (action: PlayerAction, danger?: boolean) => async () => {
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
        action,
      )

      if (response.ok) {
        toast.success(DONE_MESSAGE[action])
      } else {
        toast.error(response.error ?? 'Something went wrong.')
      }

      if (response.relation) {
        setResult((prev) =>
          prev ? { ...prev, relation: response.relation } : prev,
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
    <>
      {player && (
        <div className="bg-muted/25 border p-3 rounded space-y-2.5">
          <div
            className="flex flex-wrap gap-2 items-center justify-between"
            data-player-header
          >
            <span className="font-bold text-base">
              {player.displayName ??
                '(no Epic name: account deleted or banned)'}
            </span>
            {relation && (
              <span
                className={cn(
                  'border font-bold leading-none px-2 py-1 rounded text-[0.65rem] uppercase',
                  STATUS_CLASS[relation.status],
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

          {relation &&
            relation.status !== 'none' &&
            relation.status !== 'self' && (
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
                    <span className="text-muted-foreground">
                      Mutual friends
                    </span>{' '}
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

          {result?.error && (
            <p className="text-destructive text-xs">{result.error}</p>
          )}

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
    </>
  )
}

/**
 * Panel opened by clicking a row: looks the player up by Epic ID (so the
 * relation is read from Epic right now) and shows PlayerDetails.
 */
export function PlayerPanel({
  accountId,
  onClose,
}: {
  accountId: string
  onClose: () => void
}) {
  const { account } = useFriendsManagementActions()
  const [loading, setLoading] = useState(true)
  const [result, setResult] = useState<PlayerLookupResult | null>(null)

  useEffect(() => {
    if (!account) return

    let cancelled = false

    setLoading(true)
    setResult(null)

    window.electronAPI
      .lookupFriendPlayer(account, accountId)
      .then((value) => {
        if (!cancelled) setResult(value)
      })
      .catch((error) => {
        if (!cancelled) {
          setResult({
            error: (error as Error)?.message ?? 'Could not load the player.',
            player: null,
            relation: null,
          })
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [account?.accountId, accountId])

  return (
    <div
      className="[&_[data-player-header]]:pr-6 max-w-lg relative w-full"
      data-player-panel
    >
      <button
        type="button"
        title="Close"
        className="absolute hover:text-white right-3 text-muted-foreground top-3.5 z-10"
        onClick={onClose}
      >
        <Cross2Icon className="size-4" />
      </button>
      {loading ? (
        <div className="bg-muted/25 border flex gap-2 items-center p-3 rounded text-muted-foreground text-sm">
          <UpdateIcon className="animate-spin size-4" />
          Loading player...
        </div>
      ) : result?.error && !result.player ? (
        <p className="border p-3 rounded text-destructive text-sm">
          {result.error}
        </p>
      ) : (
        <PlayerDetails result={result} setResult={setResult} />
      )}
    </div>
  )
}

const BULK_DONE: Record<FriendsBulkAction, string> = {
  'remove-friends': 'Removed',
  'cancel-outgoing': 'Cancelled',
  'unblock-all': 'Unblocked',
}

const BULK_EMPTY: Record<FriendsBulkAction, string> = {
  'remove-friends': 'No friends left to remove.',
  'cancel-outgoing': 'No outgoing friend requests left.',
  'unblock-all': 'Nobody left in the blocklist.',
}

/**
 * "Remove all friends" / "Cancel all" / "Unblock all": two clicks to
 * confirm; the main process re-reads the list before acting.
 */
export function BulkActionButton({
  action,
  count,
  label,
}: {
  action: FriendsBulkAction
  count: number
  label: string
}) {
  const { account, isLoading, updateLoading } = useFriendsManagementActions()
  const [armed, setArmed] = useState(false)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timeout = setTimeout(() => setArmed(false), 5_000)
    return () => clearTimeout(timeout)
  }, [armed])

  useEffect(() => {
    setArmed(false)
  }, [account?.accountId])

  const handleClick = async () => {
    if (!account || running) return

    if (!armed) {
      setArmed(true)
      return
    }

    setArmed(false)
    setRunning(true)

    try {
      const result = await window.electronAPI.friendsBulkAction(account, action)

      if (result.total === 0 && !result.error) {
        toast.info(BULK_EMPTY[action])
      } else if (result.failed === 0) {
        toast.success(`${BULK_DONE[action]} ${result.succeeded}.`)
      } else {
        toast.warning(
          `${BULK_DONE[action]} ${result.succeeded} of ${result.total}. ${result.failed} failed${result.error ? `: ${result.error}` : ''}`,
        )
      }
    } catch (error) {
      toast.error((error as Error)?.message ?? 'Something went wrong.')
    } finally {
      setRunning(false)
      updateLoading(true)
      window.electronAPI.requestFriendsSummary(account)
    }
  }

  return (
    <div className="flex justify-center max-w-lg w-full">
      <Button
        size="sm"
        variant={armed ? 'destructive' : 'secondary'}
        className="gap-1.5"
        disabled={!account || count <= 0 || isLoading || running}
        onClick={handleClick}
      >
        {running && <UpdateIcon className="animate-spin size-4" />}
        {armed
          ? `Confirm: ${label.toLowerCase()} (${count})`
          : `${label} (${count})`}
      </Button>
    </div>
  )
}
