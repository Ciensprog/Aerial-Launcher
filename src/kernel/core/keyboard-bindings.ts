import type { AccountData } from '../../types/accounts'

import { globalShortcut, Notification } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { AccountsManager } from '../startup/accounts'
import { Automation } from '../startup/automation'
import { CustomStatus } from '../startup/custom-status'
import { DataDirectory } from '../startup/data-directory'
import { TaxiService } from '../startup/taxi-service'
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
  | 'status-toggle'
  | 'auto-kick-toggle'
  | 'taxi-toggle'
  | 'launch'

export type KeyboardBinding = {
  id: string
  /**
   * Electron accelerator, e.g. "CommandOrControl+Shift+K"
   */
  accelerator: string
  enabled: boolean
  action: KeyboardBindingActionType
  /**
   * Accounts that run the action (launch uses only the first one)
   */
  accountIds: Array<string>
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

type TaxiActions = {
  high: boolean
  denyFriendsRequests: boolean
  activeStatus: string
  busyStatus: string
}

export type KeyboardBindingsConfig = {
  notify: boolean
  sound: boolean
  bindings: Array<KeyboardBinding>
}

export type KeyboardBindingFiredData = {
  id: string
  ok: boolean
  message: string
  sound: boolean
  /**
   * auto-kick-toggle: new kick value per account, for the Automation page
   */
  autoKick?: Record<string, boolean>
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
  'status-toggle': 'Custom status on/off',
  'auto-kick-toggle': 'Auto-kick on/off',
  'taxi-toggle': 'Taxi on/off',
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
    accountIds: Array.isArray(item.accountIds)
      ? item.accountIds.filter(
          (id): id is string => typeof id === 'string' && id !== '',
        )
      : typeof (item as { accountId?: unknown }).accountId === 'string'
        ? [(item as { accountId: string }).accountId]
        : [],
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
    sound: true,
    bindings: [],
  }
  /**
   * Taxi settings of the accounts a shortcut turned off, put back when the
   * same shortcut turns them on again
   */
  private static _savedTaxi: Record<string, TaxiActions> = {}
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

        KeyboardBindings._savedTaxi =
          raw?.savedTaxi && typeof raw.savedTaxi === 'object'
            ? raw.savedTaxi
            : {}
        KeyboardBindings._config = {
          notify: raw?.notify !== false,
          sound: raw?.sound !== false,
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
      sound: config?.sound !== false,
      bindings: Array.isArray(config?.bindings)
        ? config.bindings
            .map(sanitizeBinding)
            .filter((item): item is KeyboardBinding => item !== null)
        : [],
    }

    KeyboardBindings.writeFile()
    KeyboardBindings.registerAll()

    return KeyboardBindings.getState()
  }

  private static writeFile() {
    try {
      writeFileSync(
        fileName(),
        JSON.stringify(
          {
            ...KeyboardBindings._config,
            savedTaxi: KeyboardBindings._savedTaxi,
          },
          null,
          2,
        ),
        'utf-8',
      )
    } catch {
      //
    }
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

    const label = actionLabels[binding.action]
    const accounts = binding.accountIds
      .map((accountId) => AccountsManager.getAccountById(accountId))
      .filter((account): account is AccountData => Boolean(account))

    if (accounts.length === 0) {
      KeyboardBindings.report(binding, false, `${label}: account not found`)

      return
    }

    KeyboardBindings._running.add(id)

    try {
      const result = await KeyboardBindings.run(binding, accounts)

      KeyboardBindings.report(binding, true, result.message, result.extra)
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
    selected: Array<AccountData>,
  ): Promise<{
    message: string
    extra?: Partial<KeyboardBindingFiredData>
  }> {
    const allAccounts = [...AccountsManager.getAccounts().values()]
    const label = actionLabels[binding.action]
    const nameOf = (account: AccountData) =>
      account.customDisplayName || account.displayName
    const names =
      selected.length > 2
        ? `${nameOf(selected[0])} +${selected.length - 1}`
        : selected.map(nameOf).join(', ')
    const done = (text = label) => ({ message: `${text} (${names})` })

    switch (binding.action) {
      case 'kick-claim':
      case 'kick':
        for (const account of selected) {
          await Party.kickPartyMembers(
            account,
            allAccounts,
            binding.action === 'kick-claim',
            { force: true, useGlobalNotification: true },
          )
        }

        return done()

      case 'claim':
        await ClaimRewards.start(selected, true)

        return done()

      case 'leave':
      case 'leave-claim':
        await Party.leaveParty(
          selected,
          allAccounts,
          binding.action === 'leave-claim',
        )

        return done()

      case 'invite':
        if (!binding.targetId) {
          throw new Error('no player chosen')
        }

        for (const account of selected) {
          await Party.invite(account, [binding.targetId])
        }

        return done(`${label}: ${binding.targetName ?? binding.targetId}`)

      case 'status':
        await KeyboardBindings.setStatus(selected, binding.statusText ?? '')

        return done(`${label}: "${binding.statusText ?? ''}"`)

      case 'status-off':
        for (const account of selected) {
          await CustomStatus.removeAccount(account.accountId)
        }

        return done()

      case 'status-toggle': {
        const snapshot = await CustomStatus.ensureLoaded()
        const turnOff = Boolean(snapshot.accounts[selected[0].accountId])

        if (turnOff) {
          for (const account of selected) {
            await CustomStatus.removeAccount(account.accountId)
          }

          return done('Custom status OFF')
        }

        await KeyboardBindings.setStatus(selected, binding.statusText ?? '')

        return done(`Custom status ON: "${binding.statusText ?? ''}"`)
      }

      case 'auto-kick-toggle': {
        const inAutomation = selected.filter((account) =>
          Automation.getAccountById(account.accountId),
        )

        if (inAutomation.length === 0) {
          throw new Error('add the account in Automation first')
        }

        const value = !Automation.getAccountById(inAutomation[0].accountId)
          ?.actions.kick
        const autoKick: Record<string, boolean> = {}

        for (const account of inAutomation) {
          await Automation.updateAction(account.accountId, {
            type: 'kick',
            value,
          })
          autoKick[account.accountId] = value
        }

        const missing = selected.length - inAutomation.length

        return {
          message: `Auto-kick ${value ? 'ON' : 'OFF'} (${names})${
            missing > 0 ? `, ${missing} not in Automation` : ''
          }`,
          extra: { autoKick },
        }
      }

      case 'taxi-toggle': {
        const turnOff = Boolean(
          TaxiService.getAccountById(selected[0].accountId),
        )

        if (turnOff) {
          for (const account of selected) {
            const current = TaxiService.getAccountById(account.accountId)

            if (current) {
              KeyboardBindings._savedTaxi[account.accountId] = {
                ...current.actions,
              }
              await TaxiService.removeAccount(account.accountId)
            }
          }

          KeyboardBindings.writeFile()

          return done('Taxi OFF')
        }

        for (const account of selected) {
          if (TaxiService.getAccountById(account.accountId)) {
            continue
          }

          await TaxiService.addAccount(account.accountId)

          const saved = KeyboardBindings._savedTaxi[account.accountId]

          if (saved) {
            for (const type of Object.keys(saved) as Array<
              keyof TaxiActions
            >) {
              await TaxiService.updateAction(account.accountId, {
                type,
                value: saved[type],
              })
            }
          }

          const current = TaxiService.getAccountById(account.accountId)

          // Show it on the Taxi Service page
          MainWindow.instance?.webContents.send(
            ElectronAPIEventKeys.TaxiServiceServiceResponseData,
            {
              [account.accountId]: {
                accountId: account.accountId,
                actions: current?.actions ?? saved,
              },
            },
            false,
          )
        }

        return done('Taxi ON')
      }

      case 'launch':
        await FortniteLauncher.start(selected[0])

        return { message: `${label} (${nameOf(selected[0])})` }
    }

    return done()
  }

  private static async setStatus(
    accounts: Array<AccountData>,
    text: string,
  ) {
    const snapshot = await CustomStatus.ensureLoaded()

    for (const account of accounts) {
      if (snapshot.accounts[account.accountId]) {
        await CustomStatus.updateConfig(account.accountId, {
          statusText: text,
        })
      } else {
        await CustomStatus.addAccount(account.accountId, text)
      }
    }
  }

  private static report(
    binding: KeyboardBinding,
    ok: boolean,
    message: string,
    extra?: Partial<KeyboardBindingFiredData>,
  ) {
    KeyboardBindings._lastFired = {
      id: binding.id,
      at: Date.now(),
      ok,
      message,
    }

    try {
      const data: KeyboardBindingFiredData = {
        ...extra,
        id: binding.id,
        ok,
        message,
        sound: KeyboardBindings._config.sound,
      }

      MainWindow.instance?.webContents.send('keyboard-bindings:fired', data)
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
