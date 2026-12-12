import type { FriendsSummary } from '../../../../types/services/friends'

import {
  CustomSearch,
  CustomTable,
  CustomTablePagination,
  useTableConfig,
} from '../../../../components/ui/extended/form/table'

import { useEffect, useState } from 'react'
import { UpdateIcon } from '@radix-ui/react-icons'
import { toast } from 'sonner'

import { Button } from '../../../../components/ui/button'

import { useIncomingColumns } from '../-columns'

import { useFriendsManagementActions } from '../../../../hooks/management/friends'

import { numberWithCommaSeparator } from '../../../../lib/parsers/numbers'

import { PlayerPanel } from './-player-panel'

export function IncomingSection({
  data,
}: {
  data: FriendsSummary['incoming']
}) {
  const { columns } = useIncomingColumns()
  const { account, isLoading, updateLoading } =
    useFriendsManagementActions()
  const [armed, setArmed] = useState<'accept' | 'decline' | null>(null)
  const [running, setRunning] = useState<'accept' | 'decline' | null>(null)

  useEffect(() => {
    if (!armed) return
    const timeout = setTimeout(() => setArmed(null), 5_000)
    return () => clearTimeout(timeout)
  }, [armed])

  useEffect(() => {
    setArmed(null)
  }, [account?.accountId])

  const handleRespondAll = (action: 'accept' | 'decline') => async () => {
    if (!account || running) return

    if (armed !== action) {
      setArmed(action)
      return
    }

    setArmed(null)
    setRunning(action)

    try {
      const result = await window.electronAPI.respondToIncomingFriends(
        account,
        action
      )
      const verb = action === 'accept' ? 'Accepted' : 'Declined'

      if (result.total === 0 && !result.error) {
        toast.info('No incoming friend requests left.')
      } else if (result.failed === 0) {
        toast.success(`${verb} ${result.succeeded} friend request(s).`)
      } else {
        toast.warning(
          `${verb} ${result.succeeded} of ${result.total}. ${result.failed} failed${result.error ? `: ${result.error}` : ''}`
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

  const buttonsDisabled =
    !account || data.length <= 0 || isLoading || running !== null

  const [openId, setOpenId] = useState<string | null>(null)

  const { perPageList, table } = useTableConfig({
    columns,
    data,
    rowId: 'accountId',
  })

  return (
    <div className="space-y-5">
      <div className="leading-none text-center uppercase">
        Total Incoming
        <div className="flex font-bold gap-1 items-center justify-center text-4xl">
          {numberWithCommaSeparator(data.length)}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-center justify-center max-w-lg w-full">
        <Button
          size="sm"
          variant={armed === 'accept' ? 'default' : 'secondary'}
          className="gap-1.5"
          disabled={buttonsDisabled}
          onClick={handleRespondAll('accept')}
        >
          {running === 'accept' && <UpdateIcon className="animate-spin size-4" />}
          {armed === 'accept'
            ? `Confirm: accept ${data.length}`
            : `Accept all (${data.length})`}
        </Button>
        <Button
          size="sm"
          variant={armed === 'decline' ? 'destructive' : 'secondary'}
          className="gap-1.5"
          disabled={buttonsDisabled}
          onClick={handleRespondAll('decline')}
        >
          {running === 'decline' && (
            <UpdateIcon className="animate-spin size-4" />
          )}
          {armed === 'decline'
            ? `Confirm: decline ${data.length}`
            : `Decline all (${data.length})`}
        </Button>
      </div>

      <div className="flex gap-3 items-center max-w-lg w-full">
        <CustomSearch
          table={table}
          isDisabled={data.length <= 0}
        />
      </div>

      {openId && (
        <PlayerPanel
          key={openId}
          accountId={openId}
          onClose={() => setOpenId(null)}
        />
      )}

      <p className="max-w-lg text-center text-muted-foreground text-xs w-full">
        Click a player to see their info and actions.
      </p>

      <div className="border max-w-lg rounded w-full">
        <CustomTable
          table={table}
          activeRowId={openId}
          onRowClick={(row) =>
            setOpenId((prev) => (prev === row.accountId ? null : row.accountId))
          }
        />
      </div>

      <CustomTablePagination
        table={table}
        perPageList={perPageList}
      />
    </div>
  )
}
