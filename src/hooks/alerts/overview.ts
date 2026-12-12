import { useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { useAlertsOverviewPaginationStore } from '../../state/alerts/overview'

export function useAlertsOverviewPaginationInit() {
  const { initPagination } = useAlertsOverviewPaginationStore(
    useShallow((state) => ({
      initPagination: state.initPagination,
    }))
  )

  return {
    initPagination,
  }
}

export function useAlertsOverviewPaginationData({ id }: { id: string }) {
  // Select plain values only: building setPage inside the selector made a
  // new function on every read, so useShallow never saw a stable snapshot
  // and React looped ("Maximum update depth exceeded" in ZoneSection).
  const page = useAlertsOverviewPaginationStore(
    (state) => state.data[id]?.page ?? 1,
  )
  const changePage = useAlertsOverviewPaginationStore(
    (state) => state.changePage,
  )

  const setPage = useCallback(
    (page: number) =>
      changePage({
        [id]: {
          page,
        },
      }),
    [changePage, id],
  )

  return {
    page,
    setPage,
  }
}
