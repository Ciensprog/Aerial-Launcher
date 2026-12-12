import type { ColumnDef } from '@tanstack/react-table'
import type { FriendsSummary } from '../../../types/services/friends'

/**
 * Friends Management: per-row actions are still off. The only actions are
 * "Accept all" / "Decline all" on the Incoming tab (see -incoming.tsx),
 * which call Epic for every request.
 *
 * The old remove/block/unblock/accept actions and the row selection were
 * unfinished: they never reached Epic, only changed the list on screen,
 * and "remove" switched to a "remove everything" mode whenever the number
 * of selected rows matched the friends total (even from the Incoming or
 * Outgoing tabs). They come back once each action calls Epic per friend.
 */

type Row = {
  accountId: string
  displayName?: string
  alias?: string
}

function nameColumn<Data extends Row>(): ColumnDef<Data> {
  return {
    accessorKey: 'accountId',
    accessorFn: (row) =>
      `${row.accountId}${row.displayName ?? ''}${row.alias ?? ''}`,
    header: () => {
      return <div className="pl-4 w-20">Name</div>
    },
    cell: ({ row }) => {
      const alias = row.original.alias ?? ''
      const name = row.original.displayName ?? row.original.accountId

      return (
        <div className="flex flex-col pl-4 py-1">
          <span className="truncate">{alias.length > 0 ? alias : name}</span>
          {alias.length > 0 && (
            <span className="text-muted-foreground text-xs truncate">
              {name}
            </span>
          )}
        </div>
      )
    },
  }
}

/**
 * "2y 3m", "5m 12d", "8d", "today"
 */
export function formatFriendsFor(created: string, now = Date.now()) {
  const start = new Date(created)

  if (Number.isNaN(start.getTime())) {
    return null
  }

  const end = new Date(now)
  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth())

  if (end.getDate() < start.getDate()) {
    months -= 1
  }

  const anchor = new Date(start)
  anchor.setMonth(start.getMonth() + months)
  const days = Math.max(
    0,
    Math.floor((end.getTime() - anchor.getTime()) / 86_400_000)
  )
  const years = Math.floor(months / 12)
  const restMonths = months % 12

  if (years > 0) {
    return restMonths > 0 ? `${years}y ${restMonths}m` : `${years}y`
  }

  if (months > 0) {
    return days > 0 ? `${months}m ${days}d` : `${months}m`
  }

  return days > 0 ? `${days}d` : 'today'
}

function friendsSinceColumn<
  Data extends { created: string },
>(): ColumnDef<Data> {
  return {
    id: 'created',
    accessorFn: (row) => new Date(row.created).getTime() || 0,
    enableGlobalFilter: false,
    header: ({ column }) => {
      const sorted = column.getIsSorted()

      return (
        <button
          type="button"
          className="flex gap-1 items-center ml-auto pr-4 whitespace-nowrap"
          onClick={() => column.toggleSorting(sorted === 'asc')}
          title="Sort by how long you have been friends"
        >
          Friends since
          <span className="text-muted-foreground text-xs w-3">
            {sorted === 'asc' ? '\u25B2' : sorted === 'desc' ? '\u25BC' : ''}
          </span>
        </button>
      )
    },
    cell: ({ row }) => {
      const created = row.original.created
      const date = new Date(created)
      const duration = formatFriendsFor(created)

      if (!duration) {
        return <div className="pr-4 text-muted-foreground text-right">-</div>
      }

      return (
        <div
          className="flex flex-col items-end pr-4 py-1"
          title={date.toLocaleString()}
        >
          <span>{duration}</span>
          <span className="text-muted-foreground text-xs">
            {date.toLocaleDateString()}
          </span>
        </div>
      )
    },
  }
}

export function useFriendsColumns() {
  const columns: Array<ColumnDef<FriendsSummary['friends'][number]>> = [
    nameColumn(),
    friendsSinceColumn(),
  ]

  return { columns }
}

export function useIncomingColumns() {
  const columns: Array<ColumnDef<FriendsSummary['incoming'][number]>> = [
    nameColumn(),
  ]

  return { columns }
}

export function useOutgoingColumns() {
  const columns: Array<ColumnDef<FriendsSummary['outgoing'][number]>> = [
    nameColumn(),
  ]

  return { columns }
}

export function useBlocklistColumns() {
  const columns: Array<ColumnDef<FriendsSummary['blocklist'][number]>> = [
    nameColumn(),
  ]

  return { columns }
}
