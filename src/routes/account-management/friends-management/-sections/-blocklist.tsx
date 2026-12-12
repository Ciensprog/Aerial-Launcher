import type { FriendsSummary } from '../../../../types/services/friends'

import {
  CustomSearch,
  CustomTable,
  CustomTablePagination,
  useTableConfig,
} from '../../../../components/ui/extended/form/table'

import { useState } from 'react'

import { useBlocklistColumns } from '../-columns'

import { numberWithCommaSeparator } from '../../../../lib/parsers/numbers'

import { BulkActionButton, PlayerPanel } from './-player-panel'

export function BlocklistSection({
  data,
}: {
  data: FriendsSummary['blocklist']
}) {
  const { columns } = useBlocklistColumns()

  const [openId, setOpenId] = useState<string | null>(null)

  const { perPageList, table } = useTableConfig({
    columns,
    data,
    rowId: 'accountId',
  })

  return (
    <div className="space-y-5">
      <div className="leading-none text-center uppercase">
        Total Blocklist
        <div className="flex font-bold gap-1 items-center justify-center text-4xl">
          {numberWithCommaSeparator(data.length)}
        </div>
      </div>

      <BulkActionButton
        action="unblock-all"
        count={data.length}
        label="Unblock all"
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
