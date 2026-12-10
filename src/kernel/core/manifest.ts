import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { SettingsManager } from '../startup/settings'

type ManifestData = {
  AppVersionString: string
  DisplayName: string
  LaunchCommand: string
  UserAgent: string
}

const EPIC_DATA_DIRECTORY = 'C:\\ProgramData\\Epic'

/**
 * Per-game manifests (`*.item`). Recent Epic Games Launcher versions may
 * leave this folder empty (only `Pending`), so it is not the only source.
 */
const MANIFESTS_DIRECTORY = path.join(
  EPIC_DATA_DIRECTORY,
  'EpicGamesLauncher',
  'Data',
  'Manifests',
)

/**
 * List of installed games kept by the Epic Games Launcher, e.g.
 * { "InstallationList": [{ "AppName": "Fortnite", "AppVersion":
 *   "++Fortnite+Release-33.10-CL-60067245-Windows", ... }] }
 */
const LAUNCHER_INSTALLED_FILE = path.join(
  EPIC_DATA_DIRECTORY,
  'UnrealEngineLauncher',
  'LauncherInstalled.dat',
)

function toManifestData({
  appVersionString,
  displayName,
  launchCommand,
}: {
  appVersionString?: string
  displayName?: string
  launchCommand?: string
}): ManifestData {
  const version = appVersionString?.trim() ?? ''

  return {
    AppVersionString: version,
    DisplayName: displayName?.trim().toLowerCase() ?? '',
    LaunchCommand: launchCommand?.trim() ?? '',
    UserAgent: version ? `Fortnite/${version}` : '',
  }
}

function fromManifestsDirectory(): ManifestData | null {
  try {
    if (!existsSync(MANIFESTS_DIRECTORY)) {
      return null
    }

    for (const filename of readdirSync(MANIFESTS_DIRECTORY)) {
      if (!filename.endsWith('.item')) {
        continue
      }

      try {
        const file = JSON.parse(
          readFileSync(path.join(MANIFESTS_DIRECTORY, filename)).toString(),
        ) as {
          AppVersionString?: string
          LaunchCommand?: string
          DisplayName?: string
        }
        const data = toManifestData({
          appVersionString: file.AppVersionString,
          displayName: file.DisplayName,
          launchCommand: file.LaunchCommand,
        })

        if (data.DisplayName === 'fortnite' && data.AppVersionString) {
          return data
        }
      } catch {
        // Unreadable manifest, try the next one
      }
    }
  } catch {
    //
  }

  return null
}

function fromLauncherInstalled(): ManifestData | null {
  try {
    if (!existsSync(LAUNCHER_INSTALLED_FILE)) {
      return null
    }

    const file = JSON.parse(
      readFileSync(LAUNCHER_INSTALLED_FILE).toString(),
    ) as {
      InstallationList?: Array<{
        AppName?: string
        AppVersion?: string
        NamespaceId?: string
      }>
    }
    const fortnite = file.InstallationList?.find(
      (item) =>
        item.AppName?.toLowerCase() === 'fortnite' ||
        item.NamespaceId?.toLowerCase() === 'fn',
    )

    if (fortnite?.AppVersion) {
      return toManifestData({
        appVersionString: fortnite.AppVersion,
        displayName: 'fortnite',
      })
    }
  } catch {
    //
  }

  return null
}

export class Manifest {
  static getData(): ManifestData | null {
    return fromManifestsDirectory() ?? fromLauncherInstalled()
  }

  static async getUserAgent() {
    const userAgent = Manifest.getData()?.UserAgent
    const settings = await SettingsManager.getData()

    return userAgent || settings.userAgent
  }
}
