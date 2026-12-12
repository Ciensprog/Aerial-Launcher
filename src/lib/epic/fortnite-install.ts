import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Where is Fortnite installed?
 *
 * The classic Epic Games Launcher keeps its install list in
 * C:\ProgramData\Epic (LauncherInstalled.dat + Manifests\*.item) and installs
 * to C:\Program Files\Epic Games. The new launcher ("EGL v2", Early Preview
 * since October 2026) keeps it in
 * %LOCALAPPDATA%\com.epicgames.eglv2\installations.jsonl and installs to
 * %USERPROFILE%\Epic Games\<Game>.
 *
 * A candidate only counts when FortniteLauncher.exe really exists inside it,
 * so a wrong or stale entry in any of those lists can never be picked.
 */

export const FORTNITE_BINARIES = path.join(
  'FortniteGame',
  'Binaries',
  'Win64',
)
export const FORTNITE_LAUNCHER_EXE = 'FortniteLauncher.exe'

export type FortniteInstallSource =
  | 'settings'
  | 'eglv2'
  | 'launcher-installed'
  | 'manifest'
  | 'common-folder'

export type FortniteInstall = {
  /** ...\FortniteGame\Binaries\Win64 */
  binariesDir: string
  /** Version string like ++Fortnite+Release-43.10-CL-60118918-Windows, when known */
  version: string | null
  source: FortniteInstallSource
}

type Env = {
  localAppData?: string
  programData?: string
  userProfile?: string
}

function getEnv(env?: Env): Required<Env> {
  return {
    localAppData: env?.localAppData ?? process.env.LOCALAPPDATA ?? '',
    programData:
      env?.programData ?? process.env.ProgramData ?? 'C:\\ProgramData',
    userProfile: env?.userProfile ?? process.env.USERPROFILE ?? '',
  }
}

/**
 * Accepts either the Win64 folder itself, the Fortnite base folder, or
 * anything in between, and returns the Win64 folder when the exe is there.
 */
export function resolveBinariesDir(dir?: string | null): string | null {
  const value = `${dir ?? ''}`.trim().replace(/^"+|"+$/g, '')

  if (!value) {
    return null
  }

  const candidates = [
    value,
    path.join(value, FORTNITE_BINARIES),
    path.join(value, 'Binaries', 'Win64'),
  ]

  for (const candidate of candidates) {
    try {
      if (existsSync(path.join(candidate, FORTNITE_LAUNCHER_EXE))) {
        return path.resolve(candidate)
      }
    } catch {
      //
    }
  }

  return null
}

const VERSION_PATTERN = /^\+\+Fortnite\+Release-\d+\.\d+-CL-(\d+)/i

function validVersion(value?: unknown): string | null {
  return typeof value === 'string' && VERSION_PATTERN.test(value.trim())
    ? value.trim()
    : null
}

export function versionChangelist(version?: string | null): number {
  const match = version?.match(VERSION_PATTERN)

  return match ? Number(match[1]) : 0
}

/**
 * New launcher: JSON Lines, an append-only log. Each install writes a
 * pending line and later a complete one with the same installationId; the
 * last line per installationId wins. Lines with parentInstallationId are
 * DLC / sub-components.
 */
function fromEglv2(env: Required<Env>): Array<FortniteInstall> {
  const file = path.join(
    env.localAppData,
    'com.epicgames.eglv2',
    'installations.jsonl',
  )

  if (!env.localAppData || !existsSync(file)) {
    return []
  }

  const latest = new Map<string, Record<string, unknown>>()

  try {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue

      try {
        const entry = JSON.parse(line) as Record<string, unknown>
        const id = entry.installationId

        if (typeof id === 'string' && id) {
          latest.set(id, entry)
        }
      } catch {
        // Broken line (file being written), skip it
      }
    }
  } catch {
    return []
  }

  const results: Array<FortniteInstall> = []

  for (const entry of latest.values()) {
    if (entry.parentInstallationId) continue
    if (entry.complete === false) continue

    const binariesDir = resolveBinariesDir(
      typeof entry.dir === 'string' ? entry.dir : null,
    )

    if (binariesDir) {
      results.push({
        binariesDir,
        version: validVersion(entry.version),
        source: 'eglv2',
      })
    }
  }

  return results
}

function fromLauncherInstalled(env: Required<Env>): Array<FortniteInstall> {
  const file = path.join(
    env.programData,
    'Epic',
    'UnrealEngineLauncher',
    'LauncherInstalled.dat',
  )

  try {
    if (!existsSync(file)) return []

    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      InstallationList?: Array<{
        AppName?: string
        AppVersion?: string
        InstallLocation?: string
        NamespaceId?: string
      }>
    }

    return (data.InstallationList ?? [])
      .filter(
        (item) =>
          item.AppName?.toLowerCase() === 'fortnite' ||
          item.NamespaceId?.toLowerCase() === 'fn',
      )
      .map((item) => ({
        binariesDir: resolveBinariesDir(item.InstallLocation),
        version: validVersion(item.AppVersion),
      }))
      .filter((item): item is { binariesDir: string; version: string | null } =>
        Boolean(item.binariesDir),
      )
      .map((item) => ({ ...item, source: 'launcher-installed' as const }))
  } catch {
    return []
  }
}

function fromManifests(env: Required<Env>): Array<FortniteInstall> {
  const directory = path.join(
    env.programData,
    'Epic',
    'EpicGamesLauncher',
    'Data',
    'Manifests',
  )
  const results: Array<FortniteInstall> = []

  try {
    if (!existsSync(directory)) return []

    for (const filename of readdirSync(directory)) {
      if (!filename.endsWith('.item')) continue

      try {
        const item = JSON.parse(
          readFileSync(path.join(directory, filename), 'utf8'),
        ) as {
          AppName?: string
          DisplayName?: string
          InstallLocation?: string
          AppVersionString?: string
        }

        if (
          item.AppName?.toLowerCase() !== 'fortnite' &&
          item.DisplayName?.trim().toLowerCase() !== 'fortnite'
        ) {
          continue
        }

        const binariesDir = resolveBinariesDir(item.InstallLocation)

        if (binariesDir) {
          results.push({
            binariesDir,
            version: validVersion(item.AppVersionString),
            source: 'manifest',
          })
        }
      } catch {
        //
      }
    }
  } catch {
    //
  }

  return results
}

function fromCommonFolders(env: Required<Env>): Array<FortniteInstall> {
  const bases: Array<string> = []

  if (env.userProfile) {
    bases.push(path.join(env.userProfile, 'Epic Games', 'Fortnite'))
  }

  for (const drive of 'CDEFGHIJ') {
    bases.push(`${drive}:\\Program Files\\Epic Games\\Fortnite`)
    bases.push(`${drive}:\\Epic Games\\Fortnite`)
  }

  return bases
    .map((base) => resolveBinariesDir(base))
    .filter((dir): dir is string => Boolean(dir))
    .map((binariesDir) => ({
      binariesDir,
      version: null,
      source: 'common-folder' as const,
    }))
}

/**
 * Every Fortnite install that really exists on disk, best first: the ones
 * with the newest known version, then new launcher, classic lists, and
 * finally the usual folders.
 */
export function findFortniteInstalls(env?: Env): Array<FortniteInstall> {
  const values = getEnv(env)
  const all = [
    ...fromEglv2(values),
    ...fromLauncherInstalled(values),
    ...fromManifests(values),
    ...fromCommonFolders(values),
  ]
  const unique = new Map<string, FortniteInstall>()

  for (const item of all) {
    const key = item.binariesDir.toLowerCase()
    const current = unique.get(key)

    if (!current) {
      unique.set(key, item)
    } else if (!current.version && item.version) {
      unique.set(key, { ...current, version: item.version })
    }
  }

  // Stable sort: newest version first, unknown versions keep their order
  return [...unique.values()].sort(
    (a, b) => versionChangelist(b.version) - versionChangelist(a.version),
  )
}

/**
 * The folder to launch from. The path from Settings always wins when the
 * exe is there, so launches that work today stay exactly the same.
 */
export function resolveFortniteBinaries(
  settingsPath?: string | null,
  env?: Env,
): FortniteInstall | null {
  const fromSettings = resolveBinariesDir(settingsPath)

  if (fromSettings) {
    return { binariesDir: fromSettings, version: null, source: 'settings' }
  }

  return findFortniteInstalls(env)[0] ?? null
}

/**
 * Newest Fortnite version string found in any install list, only when its
 * install really exists.
 */
export function findInstalledFortniteVersion(env?: Env): string | null {
  return (
    findFortniteInstalls(env).find((item) => item.version)?.version ?? null
  )
}
