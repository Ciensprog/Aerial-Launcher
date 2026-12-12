import childProcess from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

import { screen } from 'electron'

import { DataDirectory } from '../startup/data-directory'

/**
 * Explorer Profiles: open several browser profiles at once (e.g. one
 * Microsoft account per profile for Xbox Cloud Gaming), optionally tiled.
 *
 * Two kinds of profiles:
 * - "browser": the profiles that already exist in Chrome / Edge / Brave,
 *   read from each browser's `Local State` file, opened with
 *   --profile-directory.
 * - "aerial": profiles Aerial creates, each one a separate browser data
 *   folder inside Aerial's data folder, opened with --user-data-dir.
 *
 * Nothing here reads or touches cookies, passwords or sessions: the browser
 * is only started with the right profile.
 */

export type BrowserId = 'chrome' | 'edge' | 'brave'

export type ExplorerProfile = {
  /** browser:<browser>:<directory> or aerial:<id> */
  key: string
  kind: 'browser' | 'aerial'
  browser: BrowserId
  name: string
  /** e.g. "Profile 3" (browser profiles only) */
  directory: string | null
  /** e-mail shown by the browser, when signed in */
  email: string | null
  /** data: URL of the profile picture, when there is one */
  picture: string | null
  /** #rrggbb used for the placeholder avatar */
  color: string | null
}

export type ExplorerBrowser = {
  id: BrowserId
  name: string
  installed: boolean
}

export type AerialProfileRecord = {
  id: string
  name: string
  browser: BrowserId
  createdAt: string
}

export type ExplorerProfilesConfig = {
  url: string
  appMode: boolean
  tile: boolean
  /** profile key -> Aerial account id */
  links: Record<string, string>
  aerialProfiles: Array<AerialProfileRecord>
}

export type OpenProfilesResult = {
  opened: number
  failed: Array<{ key: string; error: string }>
}

export const DEFAULT_EXPLORER_URL =
  'https://play.xbox.com/stream/BT5P2X999VH2/fortnite'

const BROWSERS: Record<
  BrowserId,
  { name: string; exe: Array<string>; userData: string }
> = {
  chrome: {
    name: 'Google Chrome',
    exe: [
      '%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe',
      '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe',
      '%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe',
    ],
    userData: '%LOCALAPPDATA%\\Google\\Chrome\\User Data',
  },
  edge: {
    name: 'Microsoft Edge',
    exe: [
      '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe',
      '%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe',
      '%LOCALAPPDATA%\\Microsoft\\Edge\\Application\\msedge.exe',
    ],
    userData: '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data',
  },
  brave: {
    name: 'Brave',
    exe: [
      '%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      '%ProgramFiles(x86)%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    ],
    userData: '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data',
  },
}

const BROWSER_IDS = Object.keys(BROWSERS) as Array<BrowserId>

function expand(value: string) {
  return value.replace(/%([^%]+)%/g, (_, name: string) => {
    const found = Object.keys(process.env).find(
      (key) => key.toLowerCase() === name.toLowerCase(),
    )

    return found ? (process.env[found] ?? '') : ''
  })
}

function findExe(browser: BrowserId): string | null {
  for (const candidate of BROWSERS[browser].exe) {
    const file = expand(candidate)

    if (file && !file.startsWith('\\') && existsSync(file)) {
      return file
    }
  }

  return null
}

function colorToHex(value: unknown): string | null {
  if (typeof value !== 'number') return null

  // Chrome stores ARGB as a signed 32-bit int
  return `#${((value >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`
}

function readPicture(file: string): string | null {
  try {
    if (!existsSync(file)) return null

    const data = readFileSync(file)

    // Avatars are small; skip anything odd
    if (data.length > 512 * 1024) return null

    return `data:image/png;base64,${data.toString('base64')}`
  } catch {
    return null
  }
}

function readBrowserProfiles(browser: BrowserId): Array<ExplorerProfile> {
  const userData = expand(BROWSERS[browser].userData)
  const localState = path.join(userData, 'Local State')

  try {
    if (!existsSync(localState)) return []

    const data = JSON.parse(readFileSync(localState, 'utf8')) as {
      profile?: {
        info_cache?: Record<
          string,
          {
            name?: string
            user_name?: string
            gaia_picture_file_name?: string
            is_ephemeral?: boolean
            profile_highlight_color?: number
            default_avatar_fill_color?: number
          }
        >
        profiles_order?: Array<string>
      }
    }
    const cache = data.profile?.info_cache ?? {}
    const order = data.profile?.profiles_order ?? []
    const directories = [
      ...order.filter((item) => cache[item]),
      ...Object.keys(cache).filter((item) => !order.includes(item)),
    ]

    return directories
      .filter((directory) => !cache[directory]?.is_ephemeral)
      .filter((directory) => existsSync(path.join(userData, directory)))
      .map((directory) => {
        const info = cache[directory] ?? {}

        return {
          key: `browser:${browser}:${directory}`,
          kind: 'browser' as const,
          browser,
          name: info.name?.trim() || directory,
          directory,
          email: info.user_name?.trim() || null,
          picture: info.gaia_picture_file_name
            ? readPicture(
                path.join(userData, directory, info.gaia_picture_file_name),
              )
            : null,
          color:
            colorToHex(info.profile_highlight_color) ??
            colorToHex(info.default_avatar_fill_color),
        }
      })
  } catch {
    return []
  }
}

export class ExplorerProfiles {
  private static get configPath() {
    return path.join(DataDirectory.getDataDirectoryPath(), 'explorer-profiles.json')
  }

  static get aerialProfilesDirectory() {
    return path.join(DataDirectory.getDataDirectoryPath(), 'explorer-profiles')
  }

  static async getConfig(): Promise<ExplorerProfilesConfig> {
    const defaults: ExplorerProfilesConfig = {
      url: DEFAULT_EXPLORER_URL,
      // Normal windows: tabs, address bar and extension icons visible
      appMode: false,
      tile: true,
      links: {},
      aerialProfiles: [],
    }

    try {
      const file = JSON.parse(
        await readFile(ExplorerProfiles.configPath, 'utf8'),
      ) as Partial<ExplorerProfilesConfig>

      return {
        url:
          typeof file.url === 'string' && file.url.trim()
            ? file.url.trim()
            : defaults.url,
        appMode: file.appMode ?? defaults.appMode,
        tile: file.tile ?? defaults.tile,
        links:
          file.links && typeof file.links === 'object' ? file.links : {},
        aerialProfiles: Array.isArray(file.aerialProfiles)
          ? file.aerialProfiles.filter(
              (item) =>
                item &&
                typeof item.id === 'string' &&
                /^[a-z0-9-]+$/i.test(item.id) &&
                BROWSER_IDS.includes(item.browser),
            )
          : [],
      }
    } catch {
      return defaults
    }
  }

  static async saveConfig(
    patch: Partial<
      Pick<ExplorerProfilesConfig, 'url' | 'appMode' | 'tile' | 'links'>
    >,
  ) {
    const current = await ExplorerProfiles.getConfig()
    const next: ExplorerProfilesConfig = { ...current }

    if (typeof patch.url === 'string') {
      next.url = patch.url.trim() || DEFAULT_EXPLORER_URL
    }
    if (typeof patch.appMode === 'boolean') next.appMode = patch.appMode
    if (typeof patch.tile === 'boolean') next.tile = patch.tile
    if (patch.links && typeof patch.links === 'object') {
      next.links = Object.fromEntries(
        Object.entries(patch.links).filter(
          ([key, value]) => typeof key === 'string' && typeof value === 'string' && value,
        ),
      )
    }

    await ExplorerProfiles.writeConfig(next)

    return next
  }

  private static async writeConfig(config: ExplorerProfilesConfig) {
    await writeFile(
      ExplorerProfiles.configPath,
      JSON.stringify(config, null, 2),
      'utf8',
    )
  }

  static async list(): Promise<{
    browsers: Array<ExplorerBrowser>
    profiles: Array<ExplorerProfile>
    config: ExplorerProfilesConfig
  }> {
    const config = await ExplorerProfiles.getConfig()
    const browsers = BROWSER_IDS.map((id) => ({
      id,
      name: BROWSERS[id].name,
      installed: findExe(id) !== null,
    }))
    const profiles: Array<ExplorerProfile> = [
      ...config.aerialProfiles.map((item) => ({
        key: `aerial:${item.id}`,
        kind: 'aerial' as const,
        browser: item.browser,
        name: item.name,
        directory: null,
        email: null,
        picture: null,
        color: null,
      })),
      ...browsers
        .filter((browser) => browser.installed)
        .flatMap((browser) => readBrowserProfiles(browser.id)),
    ]

    return { browsers, profiles, config }
  }

  static async createAerialProfile(name: string, browser: BrowserId) {
    const config = await ExplorerProfiles.getConfig()
    const cleanName = `${name ?? ''}`.trim().slice(0, 40)

    if (!cleanName) {
      return { ok: false, error: 'Write a name for the profile.' }
    }
    if (!BROWSER_IDS.includes(browser) || !findExe(browser)) {
      return { ok: false, error: 'That browser is not installed.' }
    }

    const record: AerialProfileRecord = {
      id: crypto.randomUUID(),
      name: cleanName,
      browser,
      createdAt: new Date().toISOString(),
    }

    mkdirSync(path.join(ExplorerProfiles.aerialProfilesDirectory, record.id), {
      recursive: true,
    })
    config.aerialProfiles.push(record)
    await ExplorerProfiles.writeConfig(config)

    return { ok: true, error: null }
  }

  static async deleteAerialProfile(id: string) {
    const config = await ExplorerProfiles.getConfig()
    const record = config.aerialProfiles.find((item) => item.id === id)

    if (!record) {
      return { ok: false, error: 'Profile not found.' }
    }

    const directory = path.join(ExplorerProfiles.aerialProfilesDirectory, record.id)

    try {
      // Only ever inside Aerial's own explorer-profiles folder
      if (
        path
          .resolve(directory)
          .startsWith(path.resolve(ExplorerProfiles.aerialProfilesDirectory) + path.sep)
      ) {
        rmSync(directory, { recursive: true, force: true })
      }
    } catch (error) {
      return {
        ok: false,
        error: `Close that browser window first (${(error as Error).message})`,
      }
    }

    config.aerialProfiles = config.aerialProfiles.filter((item) => item.id !== id)
    delete config.links[`aerial:${id}`]
    await ExplorerProfiles.writeConfig(config)

    return { ok: true, error: null }
  }

  /**
   * Window rectangles for `total` windows on the primary display, in a grid
   * as square as possible (2 -> 2x1, 4 -> 2x2, 6 -> 3x2, 9 -> 3x3...).
   */
  static tileRects(total: number) {
    const display = screen.getPrimaryDisplay()
    const area = display.workArea
    const columns = Math.ceil(Math.sqrt(total))
    const rows = Math.ceil(total / columns)
    const width = Math.floor(area.width / columns)
    const height = Math.floor(area.height / rows)

    return Array.from({ length: total }, (_, index) => ({
      x: area.x + (index % columns) * width,
      y: area.y + Math.floor(index / columns) * height,
      width,
      height,
    }))
  }

  static async open(keys: Array<string>): Promise<OpenProfilesResult> {
    const { profiles, config } = await ExplorerProfiles.list()
    const selected = keys
      .map((key) => profiles.find((item) => item.key === key))
      .filter((item): item is ExplorerProfile => Boolean(item))
    const result: OpenProfilesResult = { opened: 0, failed: [] }
    const rects = config.tile ? ExplorerProfiles.tileRects(selected.length) : []
    const url = /^https?:\/\//i.test(config.url) ? config.url : DEFAULT_EXPLORER_URL

    for (const [index, profile] of selected.entries()) {
      const exe = findExe(profile.browser)

      if (!exe) {
        result.failed.push({ key: profile.key, error: 'Browser not installed' })
        continue
      }

      const args: Array<string> = []

      if (profile.kind === 'browser' && profile.directory) {
        args.push(`--profile-directory=${profile.directory}`)
      } else {
        const id = profile.key.slice('aerial:'.length)
        const directory = path.join(ExplorerProfiles.aerialProfilesDirectory, id)

        mkdirSync(directory, { recursive: true })
        args.push(
          `--user-data-dir=${directory}`,
          '--no-first-run',
          '--no-default-browser-check',
        )
      }

      const rect = rects[index]

      if (rect) {
        args.push(
          `--window-position=${rect.x},${rect.y}`,
          `--window-size=${rect.width},${rect.height}`,
        )
      }

      args.push('--new-window')
      args.push(config.appMode ? `--app=${url}` : url)

      try {
        const child = childProcess.spawn(exe, args, {
          detached: true,
          stdio: 'ignore',
        })

        child.on('error', (error) => {
          console.error(`[ExplorerProfiles] ${profile.key}:`, error)
        })
        child.unref()
        result.opened += 1
      } catch (error) {
        result.failed.push({
          key: profile.key,
          error: (error as Error).message ?? 'Could not start the browser',
        })
      }

      // Give the browser a moment between windows so it keeps the order
      // (and the positions) of each one
      if (index < selected.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 600))
      }
    }

    console.log(
      `[ExplorerProfiles] opened ${result.opened}/${selected.length}${config.tile ? ' (tiled)' : ''}`,
    )

    return result
  }
}
