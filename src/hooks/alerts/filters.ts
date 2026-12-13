import { useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'

import {
  FilterKeys,
  useAlertsOverviewFiltersStore,
} from '../../state/alerts/filters'

import { useAlertsOverviewPaginationInit } from './overview'

export function useAlertsOverviewFiltersData() {
  const {
    inputSearch,
    missionTypes,
    rarities,
    rewards,
    zones,
    group,
    changeInputSearch,
  } = useAlertsOverviewFiltersStore(
    useShallow((state) => ({
      inputSearch: state.inputSearch,
      zones: state.zones,
      missionTypes: state.missionTypes,
      rarities: state.rarities,
      rewards: state.rewards,
      group: state.group,

      changeInputSearch: state.changeInputSearch,
    }))
  )

  return {
    inputSearch,
    missionTypes,
    rarities,
    rewards,
    zones,
    group,

    changeInputSearch,
  }
}

export function useAlertsOverviewFiltersActions() {
  // Select the store actions only and build the wrappers outside the
  // selector: creating them inside useShallow made a new snapshot on every
  // read and React looped ("Maximum update depth exceeded") as soon as the
  // Filters sheet mounted AlertFilters / ResetFiltersButton.
  const { initPagination } = useAlertsOverviewPaginationInit()
  const storeResetFilters = useAlertsOverviewFiltersStore(
    (state) => state.resetFilters
  )
  const storeToggleFilterKeys = useAlertsOverviewFiltersStore(
    (state) => state.toggleFilterKeys
  )
  const toggleGroup = useAlertsOverviewFiltersStore(
    (state) => state.toggleGroup
  )

  const resetFilters = useCallback(() => {
    initPagination([])
    storeResetFilters()
  }, [initPagination, storeResetFilters])

  const toggleFilterKeys = useCallback(
    (keys: FilterKeys) => (ids: Array<string>) => {
      initPagination([])
      storeToggleFilterKeys(keys)(ids)
    },
    [initPagination, storeToggleFilterKeys]
  )

  return {
    resetFilters,
    toggleFilterKeys,
    toggleGroup,
  }
}
