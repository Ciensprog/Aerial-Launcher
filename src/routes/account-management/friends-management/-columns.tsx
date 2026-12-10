import type { ColumnDef } from '@tanstack/react-table'
import type { FriendsSummary } from '../../../types/services/friends'

/**
 * Friends Management is read-only for now.
 *
 * The remove/block/unblock/accept actions and the row selection were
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

export function useFriendsColumns() {
  const columns: Array<ColumnDef<FriendsSummary['friends'][number]>> = [
    nameColumn(),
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
