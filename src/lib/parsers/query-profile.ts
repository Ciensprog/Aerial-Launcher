import type { MCPQueryProfileChanges } from '../../types/services/mcp'

import { FounderEdition } from '../../config/constants/fortnite/founder'
import { isMCPQueryProfileChangesQuest } from '../check-objects'

export function extractBoostedXP(value?: MCPQueryProfileChanges) {
  const items = Object.values(value?.profile?.items ?? {})

  return (
    items.find((item) => item.templateId === 'Token:xpboost')?.quantity ??
    0
  )
}

export function extractXPBoosts(value?: MCPQueryProfileChanges) {
  const items = Object.entries(value?.profile?.items ?? {})
  const data = {
    personal: 0,
    teammate: 0,
  }

  items.forEach(([, item]) => {
    if (item.templateId === 'ConsumableAccountItem:smallxpboost') {
      data.personal = item.quantity
    } else if (
      item.templateId === 'ConsumableAccountItem:smallxpboost_gift'
    ) {
      data.teammate = item.quantity
    }
  })

  return data
}

export function extractFounderStatus(value?: MCPQueryProfileChanges) {
  const items = Object.values(value?.profile?.items ?? {})
  const isFounder = items.find(
    (item) => item.templateId === 'Token:receivemtxcurrency'
  )

  const founderType = {
    [FounderEdition.STANDARD]: false,
    [FounderEdition.DELUXE]: false,
    [FounderEdition.SUPER_DELUXE]: false,
    [FounderEdition.LIMITED]: false,
    [FounderEdition.ULTIMATE]: false,
  }

  items.forEach((item) => {
    if (
      isMCPQueryProfileChangesQuest(item) &&
      founderType[item.templateId as FounderEdition] !== undefined
    ) {
      founderType[item.templateId as FounderEdition] = true
    }
  })

  if (founderType[FounderEdition.ULTIMATE]) {
    return 'ultimate'
  }

  if (founderType[FounderEdition.LIMITED]) {
    return 'limited'
  }

  if (founderType[FounderEdition.SUPER_DELUXE]) {
    return 'super-deluxe'
  }

  if (founderType[FounderEdition.DELUXE]) {
    return 'deluxe'
  }

  if (founderType[FounderEdition.STANDARD]) {
    return 'standard'
  }

  return isFounder ? 'founder' : 'non-founder'
}

export function extractCommanderLevel(value?: MCPQueryProfileChanges) {
  const result = {
    baseLevel: 0,
    postLevel: 0,
    total: 0,
  }

  if (value) {
    const baseLevel = value.profile.stats.attributes.level ?? 0
    const postLevel =
      value.profile.stats.attributes.rewards_claimed_post_max_level ?? 0

    result.baseLevel = baseLevel
    result.postLevel = postLevel
    result.total = baseLevel + postLevel
  }

  return result
}

/**
 * Commander progress used by Auto-Kick: the game updates it when a mission
 * ends (win or loss). Past level 310 `level` stays put but `xp` and
 * `rewards_claimed_post_max_level`/`xp_overflow` keep moving, so all of them are combined.
 */
export function extractCommanderProgress(value?: MCPQueryProfileChanges | null) {
  const attributes = value?.profile?.stats?.attributes

  const level = Number(attributes?.level ?? 0)
  const xp = Number(attributes?.xp ?? 0)
  const xpOverflow = Number(attributes?.xp_overflow ?? 0)
  const postMaxLevel = Number(attributes?.rewards_claimed_post_max_level ?? 0)
  const rawMatchesPlayed: unknown = attributes?.matches_played
  const matchesPlayed =
    rawMatchesPlayed === undefined || rawMatchesPlayed === null
      ? null
      : Number(rawMatchesPlayed)
  const hasMatchesPlayed =
    matchesPlayed !== null && Number.isFinite(matchesPlayed)

  return {
    level,
    xp,
    xpOverflow,
    postMaxLevel,
    matchesPlayed: hasMatchesPlayed ? matchesPlayed : null,
    // Verified in game: `xp` moves when a mission ends; at level 310 `xp`
    // stops and `xp_overflow` moves instead. `level` is included because
    // `xp` resets on level up.
    signature: `${level}:${xp}:${xpOverflow}`,
    /**
     * What Auto-Kick compares. `xp` also moves mid-mission (every in-game
     * day shows an XP summary), so `matches_played` is preferred: it only
     * changes when a match ends. Falls back to the XP signature if the
     * profile does not have it.
     */
    kickSource: hasMatchesPlayed ? ('matches_played' as const) : ('xp' as const),
    kickSignal: hasMatchesPlayed
      ? `mp:${matchesPlayed}`
      : `xp:${level}:${xp}:${xpOverflow}`,
    available: attributes !== undefined && attributes !== null,
  }
}
