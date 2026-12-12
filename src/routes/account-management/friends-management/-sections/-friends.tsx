import type { FriendsSummary } from '../../../../types/services/friends'

import {
  CustomSearch,
  CustomTable,
  CustomTablePagination,
  useTableConfig,
} from '../../../../components/ui/extended/form/table'

import { useState } from 'react'

import { useFriendsColumns } from '../-columns'

import { useFnnyHandleActions } from '../../../information/credits/-hooks'
import { useFriendsManagement } from '../../../../hooks/management/friends'

import { numberWithCommaSeparator } from '../../../../lib/parsers/numbers'

import { BulkActionButton, PlayerPanel } from './-player-panel'

export function FriendsSection({
  data,
}: {
  data: FriendsSummary['friends']
}) {
  const { columns } = useFriendsColumns()
  const { selected } = useFriendsManagement()
  const { handleMnomoeAttrs } = useFnnyHandleActions()

  const [openId, setOpenId] = useState<string | null>(null)

  const { perPageList, table } = useTableConfig({
    columns,
    data,
    rowId: 'accountId',
  })

  return (
    <div className="space-y-5">
      <div className="leading-none text-center uppercase">
        Total Friends
        <div
          className="flex font-bold gap-1 items-center justify-center text-4xl"
          {...(selected && data.length <= 0 ? handleMnomoeAttrs : {})}
        >
          {numberWithCommaSeparator(data.length)}
        </div>
      </div>

      <BulkActionButton
        action="remove-friends"
        count={data.length}
        label="Remove all friends"
      />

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
