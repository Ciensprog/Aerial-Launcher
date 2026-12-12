import type { PlayerLookupResult } from '../../../../types/services/friends'

import { UpdateIcon } from '@radix-ui/react-icons'
import { useEffect, useState } from 'react'

import { Button } from '../../../../components/ui/button'
import { Input } from '../../../../components/ui/input'

import { PlayerDetails } from './-player-panel'

import { useFriendsManagementActions } from '../../../../hooks/management/friends'

export function FindPlayer() {
  const { account } = useFriendsManagementActions()
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [result, setResult] = useState<PlayerLookupResult | null>(null)

  useEffect(() => {
    setResult(null)
  }, [account?.accountId])

  const handleSearch = async () => {
    if (!account || !query.trim() || searching) return

    setSearching(true)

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

  const player = result?.player ?? null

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

      <PlayerDetails
        result={result}
        setResult={setResult}
      />
    </div>
  )
}
