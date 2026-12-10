import type { ForgeConfig } from '@electron-forge/shared-types'

import fs from 'node:fs/promises'
import path from 'node:path'

import { MakerSquirrel } from '@electron-forge/maker-squirrel'
import { FusesPlugin } from '@electron-forge/plugin-fuses'
import { VitePlugin } from '@electron-forge/plugin-vite'
import { FuseV1Options, FuseVersion } from '@electron/fuses'

import packageJson from './package.json'
import { nativeModules } from './vite.base.config'

const KEEP_CHROMIUM_LOCALES = new Set(
  ['en-US', 'es', 'es-419', 'it', 'ja', 'pl', 'pt-BR', 'ru', 'zh-CN'].map(
    (locale) => `${locale}.pak`
  )
)

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    icon: 'icon-transparent.ico',
    // Main/preload bundle their dependencies (vite.base.config.ts) and the
    // renderer is bundled too, so ship only the build output plus the
    // runtime files of the native module: its JS loader and .node binary,
    // not its sources or build leftovers (.obj/.pdb).
    ignore: (file) => {
      if (!file) return false
      if (file === '/package.json' || file.startsWith('/.vite')) return false
      if (file === '/node_modules') return false
      for (const name of nativeModules) {
        const root = `/node_modules/${name}`
        if (file === root) return false
        if (file.startsWith(`${root}/`)) {
          const rest = file.slice(root.length)
          const keep =
            rest === '/package.json' ||
            rest === '/lib' ||
            rest.startsWith('/lib/') ||
            rest === '/build' ||
            rest === '/build/Release' ||
            (rest.startsWith('/build/Release/') && rest.endsWith('.node'))
          return !keep
        }
      }
      return true
    },
    // STW Shop reads assets/data/stw-items.json and indexes assets/images
    // at runtime (see kernel/core/shop-assets.ts)
    extraResource: ['assets'],
    // Chromium ships ~55 locale packs (~50 MB) that only translate its own
    // built-in strings. Keep the ones matching the app's languages
    // (src/locales); Chromium falls back to en-US for the rest.
    afterExtract: [
      async ({ buildPath }) => {
        const dir = path.join(buildPath, 'locales')
        const files = await fs.readdir(dir)
        await Promise.all(
          files
            .filter((file) => !KEEP_CHROMIUM_LOCALES.has(file))
            .map((file) => fs.rm(path.join(dir, file)))
        )
      },
    ],
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      iconUrl: `https://raw.githubusercontent.com/${packageJson.author.name}/Aerial-Launcher/main/icon-transparent.ico`,
      setupIcon: 'icon-transparent.ico',
    }),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/kernel/main.ts',
          config: 'vite.main.config.ts',
        },
        {
          entry: 'src/kernel/preload.ts',
          config: 'vite.preload.config.ts',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
  publishers: [
    {
      name: '@electron-forge/publisher-github',
      config: {
        draft: true,
        generateReleaseNotes: true,
        prerelease: false,
        repository: {
          owner: packageJson.author.name,
          name: packageJson.name,
        },
      },
    },
  ],
}

export default config
