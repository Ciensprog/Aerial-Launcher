import type { AccountData } from '../../types/accounts'

import { globalShortcut, Notification } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

import { AccountsManager } from '../startup/accounts'
import { CustomStatus } from '../startup/custom-status'
import { DataDirectory } from '../startup/data-directory'
import { ClaimRewards } from './claim-rewards'
import { MainWindow } from '../startup/windows/main'
import { FortniteLauncher } from './launcher'
import { Party } from './party'

export type KeyboardBindingActionType =
  | 'kick-claim'
  | 'kick'
  | 'claim'
  | 'leave'
  | 'leave-claim'
  | 'invite'
  | 'status'
  | 'status-off'
  | 'launch'

export type KeyboardBinding = {
  id: string
  /**
   * Electron accelerator, e.g. "CommandOrControl+Shift+K"
   */
  accelerator: string
  enabled: boolean
  action: KeyboardBindingActionType
  accountId: string
  /**
   * invite: the player to invite
   */
  targetId?: string
  targetName?: string
  /**
   * status: text to show
   */
  statusText?: string
}

export type KeyboardBindingsConfig = {
  notify: boolean
  bindings: Array<KeyboardBinding>
}

export type KeyboardBindingsState = KeyboardBindingsConfig & {
  /**
   * id -> why the shortcut could not be registered
   */
  errors: Record<string, string>
  lastFired: { id: string; at: number; ok: boolean; message: string } | null
}

const actionLabels: Record<KeyboardBindingActionType, string> = {
  'kick-claim': 'Kick party + claim',
  kick: 'Kick party',
  claim: 'Claim rewards',
  leave: 'Leave party',
  'leave-claim': 'Leave party + claim',
  invite: 'Invite player',
  status: 'Set custom status',
  'status-off': 'Stop custom status',
  launch: 'Launch game',
}

const actionTypes = Object.keys(actionLabels) as Array<KeyboardBindingActionType>

function fileName() {
  return path.join(
    DataDirectory.getDataDirectoryPath(),
    'keyboard-bindings.json',
  )
}

function sanitizeBinding(value: unknown): KeyboardBinding | null {
  const item = value as Partial<KeyboardBinding> | null

  if (!item || typeof item !== 'object') {
    return null
  }

  const action = actionTypes.includes(item.action as KeyboardBindingActionType)
    ? (item.action as KeyboardBindingActionType)
    : null

  if (!action) {
    return null
  }

  return {
    id:
      typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
    accelerator:
      typeof item.accelerator === 'string' ? item.accelerator.trim() : '',
    enabled: item.enabled !== false,
    action,
    accountId: typeof item.accountId === 'string' ? item.accountId : '',
    targetId: typeof item.targetId === 'string' ? item.targetId : undefined,
    targetName:
      typeof item.targetName === 'string' ? item.targetName : undefined,
    statusText:
      typeof item.statusText === 'string'
        ? item.statusText.slice(0, 256)
        : undefined,
  }
}

export class KeyboardBindings {
  private static _config: KeyboardBindingsConfig = {
    notify: true,
    bindings: [],
  }
  private static _loaded = false
  private static _registered = new Set<string>()
  private static _errors: Record<string, string> = {}
  private static _running = new Set<string>()
  private static _lastFired: KeyboardBindingsState['lastFired'] = null

  static load() {
    if (KeyboardBindings._loaded) {
      return KeyboardBindings.getState()
    }

    KeyboardBindings._loaded = true

    try {
      if (existsSync(fileName())) {
        const raw = JSON.parse(readFileSync(fileName(), 'utf-8'))

        KeyboardBindings._config = {
          notify: raw?.notify !== false,
          bindings: Array.isArray(raw?.bindings)
            ? raw.bindings
                .map(sanitizeBinding)
                .filter((item: KeyboardBinding | null) => item !== null)
            : [],
        }
      }
    } catch {
      //
    }

    KeyboardBindings.registerAll()

    return KeyboardBindings.getState()
  }

  static getState(): KeyboardBindingsState {
    return {
      ...KeyboardBindings._config,
      errors: { ...KeyboardBindings._errors },
      lastFired: KeyboardBindings._lastFired,
    }
  }

  static save(config: KeyboardBindingsConfig): KeyboardBindingsState {
    KeyboardBindings.load()

    KeyboardBindings._config = {
      notify: config?.notify !== false,
      bindings: Array.isArray(config?.bindings)
        ? config.bindings
            .map(sanitizeBinding)
            .filter((item): item is KeyboardBinding => item !== null)
        : [],
    }

    try {
      writeFileSync(
        fileName(),
        JSON.stringify(KeyboardBindings._config, null, 2),
        'utf-8',
      )
    } catch {
      //
    }

    KeyboardBindings.registerAll()

    return KeyboardBindings.getState()
  }

  /**
   * Pause every shortcut while the user records a new key combination,
   * so pressing an existing one does not run its action.
   */
  static setPaused(paused: boolean) {
    if (paused) {
      KeyboardBindings.unregisterAll()
    } else {
      KeyboardBindings.registerAll()
    }
  }

  static unregisterAll() {
    KeyboardBindings._registered.forEach((accelerator) => {
      try {
        globalShortcut.unregister(accelerator)
      } catch {
        //
      }
    })
    KeyboardBindings._registered.clear()
  }

  static registerAll() {
    KeyboardBindings.unregisterAll()
    KeyboardBindings._errors = {}

    const used = new Map<string, string>()

    KeyboardBindings._config.bindings.forEach((binding) => {
      if (!binding.enabled || !binding.accelerator) {
        return
      }

      const key = binding.accelerator.toLowerCase()

      if (used.has(key)) {
        KeyboardBindings._errors[binding.id] =
          'The same keys are used by another binding'

        return
      }

      try {
        const ok = globalShortcut.register(binding.accelerator, () => {
          void KeyboardBindings.fire(binding.id)
        })

        if (ok) {
          used.set(key, binding.id)
          KeyboardBindings._registered.add(binding.accelerator)
        } else {
          KeyboardBindings._errors[binding.id] =
            'These keys are already used by another program'
        }
      } catch {
        KeyboardBindings._errors[binding.id] = 'Invalid key combination'
      }
    })
  }

  static async fire(id: string) {
    const binding = KeyboardBindings._config.bindings.find(
      (item) => item.id === id,
    )

    if (!binding || KeyboardBindings._running.has(id)) {
      return
    }

    const account = AccountsManager.getAccountById(binding.accountId)
    const label = actionLabels[binding.action]

    if (!account) {
      KeyboardBindings.report(binding, false, `${label}: account not found`)

      return
    }

    KeyboardBindings._running.add(id)

    try {
      const message = await KeyboardBindings.run(binding, account)

      KeyboardBindings.report(binding, true, message)
    } catch (error) {
      KeyboardBindings.report(
        binding,
        false,
        `${label}: ${(error as Error)?.message ?? 'error'}`,
      )
    } finally {
      KeyboardBindings._running.delete(id)
    }
  }

  private static async run(
    binding: KeyboardBinding,
    account: AccountData,
  ): Promise<string> {
    const accounts = [...AccountsManager.getAccounts().values()]
    const name = account.customDisplayName || account.displayName
    const label = actionLabels[binding.action]

    switch (binding.action) {
      case 'kick-claim':
      case 'kick':
        await Party.kickPartyMembers(
          account,
          accounts,
          binding.action === 'kick-claim',
          { force: true, useGlobalNotification: true },
        )
        break

      case 'claim':
        await ClaimRewards.start([account], true)
        break

      case 'leave':
      case 'leave-claim':
        await Party.leaveParty(
          [account],
          accounts,
          binding.action === 'leave-claim',
        )
        break

      case 'invite':
        if (!binding.targetId) {
          throw new Error('no player chosen')
        }

        await Party.invite(account, [binding.targetId])

        return `${label}: ${binding.targetName ?? binding.targetId} (from ${name})`

      case 'status': {
        const snapshot = await CustomStatus.ensureLoaded()
        const text = binding.statusText ?? ''

        if (snapshot.accounts[account.accountId]) {
          await CustomStatus.updateConfig(account.accountId, {
            statusText: text,
          })
        } else {
          await CustomStatus.addAccount(account.accountId, text)
        }

        return `${label}: "${text}" (${name})`
      }

      case 'status-off':
        await CustomStatus.removeAccount(account.accountId)
        break

      case 'launch':
        await FortniteLauncher.start(account)
        break
    }

    return `${label} (${name})`
  }

  private static report(
    binding: KeyboardBinding,
    ok: boolean,
    message: string,
  ) {
    KeyboardBindings._lastFired = {
      id: binding.id,
      at: Date.now(),
      ok,
      message,
    }

    try {
      MainWindow.instance?.webContents.send('keyboard-bindings:fired', {
        id: binding.id,
        ok,
        message,
      })
    } catch {
      //
    }

    if (KeyboardBindings._config.notify && Notification.isSupported()) {
      try {
        new Notification({
          title: ok ? 'Aerial' : 'Aerial: failed',
          body: message,
          silent: true,
        }).show()
      } catch {
        //
      }
    }
  }
}
