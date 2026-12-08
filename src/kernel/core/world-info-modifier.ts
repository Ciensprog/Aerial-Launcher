export interface WorldInfoModifierConfig {
  dev: boolean
  noMods: boolean
  dupeLobby: boolean
  isolation: boolean
  isolationGuid: string
}

const STONEWOOD_THEATER_ID = '33A2311D4AE64B361CCE27BC9F313C8B'

const PHOENIX_ROW_MAP: Record<string, string> = {
  Theater_Phoenix_Group_Zone03: 'Theater_Start_Group_Zone3',
  Theater_Phoenix_Group_Zone05: 'Theater_Start_Group_Zone5',
  Theater_Phoenix_Group_Zone07: 'Theater_Normal_Group_Zone2',
  Theater_Phoenix_Group_Zone09: 'Theater_Normal_Group_Zone4',
  Theater_Phoenix_Group_Zone11: 'Theater_Hard_Group_Zone1',
  Theater_Phoenix_Group_Zone13: 'Theater_Hard_Group_Zone3',
  Theater_Phoenix_Group_Zone15: 'Theater_Hard_Group_Zone5',
  Theater_Phoenix_Group_Zone17: 'Theater_Nightmare_Group_Zone2',
  Theater_Phoenix_Group_Zone19: 'Theater_Nightmare_Group_Zone4',
  Theater_Phoenix_Group_Zone21: 'Theater_Endgame_Group_Zone1',
  Theater_Phoenix_Group_Zone23: 'Theater_Endgame_Group_Zone3',
  Theater_Phoenix_Group_Zone25: 'Theater_Endgame_Group_Zone5',
  Theater_Phoenix_Zone02: 'Theater_Start_Zone2',
  Theater_Phoenix_Zone03: 'Theater_Start_Zone3',
  Theater_Phoenix_Zone05: 'Theater_Start_Zone5',
  Theater_Phoenix_Zone07: 'Theater_Normal_Zone2',
  Theater_Phoenix_Zone09: 'Theater_Normal_Zone4',
  Theater_Phoenix_Zone11: 'Theater_Hard_Zone1',
  Theater_Phoenix_Zone13: 'Theater_Hard_Zone3',
  Theater_Phoenix_Zone15: 'Theater_Hard_Zone5',
  Theater_Phoenix_Zone17: 'Theater_Nightmare_Zone2',
  Theater_Phoenix_Zone19: 'Theater_Nightmare_Zone4',
  Theater_Phoenix_Zone21: 'Theater_Endgame_Zone1',
  Theater_Phoenix_Zone23: 'Theater_Endgame_Zone3',
  Theater_Phoenix_Zone25: 'Theater_Endgame_Zone5',
}

const DEV_REMOVED_KEYS = new Set([
  'requirements',
  'activeQuestDefinitions',
  'eventFlag',
  'requiredEventFlag',
  'eventFlagName',
])

const DEV_RENAMED_KEYS: Record<string, string> = {
  theaterVisibilityRequirements: 'theaterVisibilityVz',
  missionAlertRequirements: 'missionAlertVz',
  missionAlertCategoryRequirements: 'missionAlertCategoryVz',
  bRespectTileRequirements: 'bRespectTileVz',
}

function normalizeRowName(rowName: string): string {
  if (PHOENIX_ROW_MAP[rowName]) {
    return PHOENIX_ROW_MAP[rowName]
  }
  if (rowName.startsWith('Theater_Endless_')) {
    return rowName.replace('Theater_Endless_', 'Theater_')
  }
  return rowName
}

function applyDevTransform(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(applyDevTransform)
  }
  if (obj && typeof obj === 'object') {
    const record = obj as Record<string, unknown>
    const result: Record<string, unknown> = {}

    for (const [key, value] of Object.entries(record)) {
      if (DEV_REMOVED_KEYS.has(key)) {
        continue
      }

      // 1. Sustituir tabla de dificultad por "Vz"
      if (
        key === 'dataTable' &&
        typeof value === 'string' &&
        value.includes('GameDifficultyGrowthBounds')
      ) {
        result[key] = 'Vz'
        continue
      }

      // 2. Normalizar rowName de Frostnite y Ventures
      if (key === 'rowName' && typeof value === 'string') {
        result[key] = normalizeRowName(value)
        continue
      }

      // 3. Convertir objetos de traducción (displayName / description) a string en inglés
      if (
        (key === 'displayName' || key === 'description') &&
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof (value as Record<string, unknown>).en === 'string'
      ) {
        result[key] = (value as Record<string, unknown>).en
        continue
      }

      // 4. Renombrar claves *Requirements -> *Vz
      const newKey = DEV_RENAMED_KEYS[key] ?? key
      result[newKey] = applyDevTransform(value)
    }

    return result
  }
  return obj
}

function applyNoModsTransform(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(applyNoModsTransform)
  }
  if (obj && typeof obj === 'object') {
    const record = obj as Record<string, unknown>
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(record)) {
      if (key === 'missionAlertGuid' && typeof value === 'string') {
        result[key] = ''
      } else {
        result[key] = applyNoModsTransform(value)
      }
    }
    return result
  }
  return obj
}

function applyDupeLobby(data: any): any {
  let stonewoodOutpostTileIndex: number | null = null
  let stonewoodId = STONEWOOD_THEATER_ID

  if (Array.isArray(data.theaters)) {
    for (const theater of data.theaters) {
      const isMainStonewood =
        theater.uniqueId === STONEWOOD_THEATER_ID ||
        (theater.displayName?.en === 'Stonewood' &&
          Array.isArray(theater.tiles) &&
          theater.tiles.length > 10)

      if (isMainStonewood) {
        stonewoodId = theater.uniqueId
        theater.bHideLikeTestTheater = false

        if (Array.isArray(theater.tiles)) {
          theater.tiles.forEach((tile: any, idx: number) => {
            if (tile.tileType === 'Outpost') {
              tile.tileType = 'AlwaysActive'
              stonewoodOutpostTileIndex = idx
            } else if (
              tile.tileType === 'AlwaysActive' ||
              tile.tileType === 'CriticalMission'
            ) {
              tile.tileType = 'NonMission'
            }
          })
        }
      } else {
        theater.bHideLikeTestTheater = true
        if (Array.isArray(theater.tiles)) {
          for (const tile of theater.tiles) {
            if (
              tile.tileType === 'AlwaysActive' ||
              tile.tileType === 'CriticalMission' ||
              tile.tileType === 'Outpost'
            ) {
              tile.tileType = 'NonMission'
            }
          }
        }
      }
    }
  }

  if (Array.isArray(data.missions)) {
    for (const group of data.missions) {
      if (group.theaterId === stonewoodId && Array.isArray(group.availableMissions)) {
        group.availableMissions = group.availableMissions.filter((m: any) => {
          if (stonewoodOutpostTileIndex !== null) {
            return m.tileIndex === stonewoodOutpostTileIndex
          }
          return String(m.missionGenerator || '').toLowerCase().includes('outpost')
        })
      } else {
        group.availableMissions = []
      }
    }
  }

  if (Array.isArray(data.missionAlerts)) {
    for (const alertGroup of data.missionAlerts) {
      alertGroup.availableMissionAlerts = []
    }
  }

  return data
}

function applyIsolation(data: any, targetGuid: string): any {
  const cleanGuid = targetGuid.trim()
  if (!cleanGuid) {
    throw new Error('Please enter a Mission GUID to isolate.')
  }

  let foundTheaterId: string | null = null
  let foundTileIndex: number | null = null

  if (Array.isArray(data.missions)) {
    for (const group of data.missions) {
      if (!Array.isArray(group.availableMissions)) continue
      const match = group.availableMissions.find((m: any) => m.missionGuid === cleanGuid)
      if (match) {
        foundTheaterId = group.theaterId
        foundTileIndex = match.tileIndex
        group.availableMissions = [match]
      } else {
        group.availableMissions = []
      }
    }
  }

  if (!foundTheaterId || foundTileIndex === null) {
    throw new Error(`Mission GUID "${cleanGuid}" not found in current world-info.`)
  }

  if (Array.isArray(data.missionAlerts)) {
    for (const alertGroup of data.missionAlerts) {
      if (
        alertGroup.theaterId === foundTheaterId &&
        Array.isArray(alertGroup.availableMissionAlerts)
      ) {
        alertGroup.availableMissionAlerts = alertGroup.availableMissionAlerts.filter(
          (a: any) => a.tileIndex === foundTileIndex,
        )
      } else {
        alertGroup.availableMissionAlerts = []
      }
    }
  }

  if (Array.isArray(data.theaters)) {
    for (const theater of data.theaters) {
      if (theater.uniqueId === foundTheaterId) {
        theater.bHideLikeTestTheater = false
        const baseName =
          typeof theater.displayName === 'string'
            ? theater.displayName
            : theater.displayName?.en || 'Theater'

        if (theater.displayName && typeof theater.displayName === 'object') {
          for (const lang of Object.keys(theater.displayName)) {
            theater.displayName[lang] = `Isolation - ${baseName} ${foundTileIndex}`
          }
        } else {
          theater.displayName = `Isolation - ${baseName} ${foundTileIndex}`
        }

        if (Array.isArray(theater.tiles)) {
          for (const tile of theater.tiles) {
            if (tile.tileType === 'CriticalMission' || tile.tileType === 'Outpost') {
              tile.tileType = 'NonMission'
            }
            if (Array.isArray(tile.linkedQuests)) {
              tile.linkedQuests = []
            }
          }
        }
      } else {
        theater.bHideLikeTestTheater = true
      }
    }
  }

  return data
}

export function buildModifiedWorldInfo(
  rawWorldInfo: unknown,
  config: WorldInfoModifierConfig,
): unknown {
  let data = structuredClone(rawWorldInfo) as any

  if (config.dupeLobby) {
    return applyDupeLobby(data)
  }

  if (config.isolation && config.isolationGuid.trim()) {
    data = applyIsolation(data, config.isolationGuid)
  }

  if (config.dev) {
    data = applyDevTransform(data)
  }

  if (config.noMods) {
    data = applyNoModsTransform(data)
  }

  return data
}