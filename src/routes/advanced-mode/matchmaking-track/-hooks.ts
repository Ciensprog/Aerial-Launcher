import type { XPBoostsSearchUserResponse } from '../../../types/xpboosts'

import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'

import {
  ComboboxOption,
  ComboboxProps,
} from '../../../components/ui/extended/combobox/hooks'

import { useMatchmakingPlayersPath } from '../../../hooks/advanced-mode/matchmaking'
import { useGetSelectedAccount } from '../../../hooks/accounts'

import { toast } from '../../../lib/notifications'

export function useCurrentActions({
  searchedUser,

  handleManualChangeSearchDisplayName,
}: {
  searchedUser: XPBoostsSearchUserResponse | null

  handleManualChangeSearchDisplayName: (value: string) => void
}) {
  const { t } = useTranslation(['advanced-mode'], {
    keyPrefix: 'matchmaking-track',
  })

  const [isLoading, setIsLoading] = useState(false)

  const { selected } = useGetSelectedAccount()
  const { players } = useMatchmakingPlayersPath()

  const options: Array<ComboboxOption> = players.map((player) => {
    const label =
      player.displayName ??
      player.externalAuths?.xbl?.externalDisplayName ??
      player.externalAuths?.psn?.externalDisplayName ??
      player.id

    return {
      keywords: [label, player.id],
      label,
      value: player.id,
    }
  })

  useEffect(() => {
    const listener = window.electronAPI.notificationMatchmakingSaveFile(
      async (response) => {
        setIsLoading(false)

        toast(
          response
            ? t('notifications.file.updated')
            : t('notifications.player.not-playing')
        )
      }
    )

    return () => {
      listener.removeListener()
    }
  }, [])

  const customFilter: ComboboxProps['customFilter'] = (
    _value,
    search,
    keywords
  ) => {
    const _search = search.toLowerCase().trim()
    const _keys =
      keywords &&
      keywords.some((keyword) =>
        keyword.toLowerCase().trim().includes(_search)
      )

    return _keys ? 1 : 0
  }

  const autoCompletePlayer = (value: string) => {
    const currentPlayer = players.find((item) => item.id === value)

    handleManualChangeSearchDisplayName(currentPlayer?.displayName ?? '')
  }

  const handleSave = (accountId: string) => () => {
    if (!selected || !searchedUser?.data || isLoading) {
      return
    }

    setIsLoading(true)

    window.electronAPI.saveMatchmakingFile(selected, accountId)
  }

  return {
    isLoading,
    options,
    players,

    autoCompletePlayer,
    customFilter,
    handleSave,
  }
}
