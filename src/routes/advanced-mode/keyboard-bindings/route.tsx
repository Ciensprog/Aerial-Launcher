import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { AccountData } from '../../../types/accounts'
import type {
  KeyboardBinding,
  KeyboardBindingActionType,
  KeyboardBindingsState,
} from '../../../kernel/core/keyboard-bindings'

import { CheckIcon, UpdateIcon } from '@radix-ui/react-icons'
import { createRoute } from '@tanstack/react-router'
import { ChevronDown, Keyboard, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Route as RootRoute } from '../../__root'

import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'
import { Button } from '../../../components/ui/button'
import { Checkbox } from '../../../components/ui/checkbox'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../components/ui/popover'
import { Switch } from '../../../components/ui/switch'

import { useGetAccounts } from '../../../hooks/accounts'

import { toast } from '../../../lib/notifications'
import { cn, parseCustomDisplayName } from '../../../lib/utils'

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/advanced-mode/keyboard-bindings',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('advanced-mode.title')}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>
                {t('advanced-mode.options.keyboard-bindings')}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <KeyboardBindingsPage />
      </>
    )
  },
})

const actions: Array<{
  value: KeyboardBindingActionType
  label: string
  hint: string
}> = [
  {
    value: 'kick-claim',
    label: 'Kick party + claim',
    hint: 'Kicks everyone from the party of each chosen account and claims the rewards.',
  },
  {
    value: 'kick',
    label: 'Kick party',
    hint: 'Kicks everyone from the party of each chosen account.',
  },
  {
    value: 'claim',
    label: 'Claim rewards',
    hint: 'Claims the mission rewards of the chosen accounts.',
  },
  {
    value: 'leave',
    label: 'Leave party',
    hint: 'The chosen accounts leave their party.',
  },
  {
    value: 'leave-claim',
    label: 'Leave party + claim',
    hint: 'The chosen accounts leave their party and claim the rewards.',
  },
  {
    value: 'invite',
    label: 'Invite player',
    hint: 'The chosen accounts invite this player to their party.',
  },
  {
    value: 'status',
    label: 'Set custom status',
    hint: 'Shows this text as the custom status of the chosen accounts.',
  },
  {
    value: 'status-off',
    label: 'Stop custom status',
    hint: 'Stops the custom status of the chosen accounts.',
  },
  {
    value: 'status-toggle',
    label: 'Custom status on/off',
    hint: 'One key: turns the custom status on with this text, or off if it is already on.',
  },
  {
    value: 'auto-kick-toggle',
    label: 'Auto-kick on/off',
    hint: 'Turns Auto-kick on or off for these accounts (they must be added in Automation).',
  },
  {
    value: 'taxi-toggle',
    label: 'Taxi on/off',
    hint: 'Turns the Taxi Service on or off for these accounts. Their taxi settings are kept.',
  },
  {
    value: 'launch',
    label: 'Launch game',
    hint: 'Launches Fortnite with the first chosen account.',
  },
]

const modifierKeys = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'])

/**
 * KeyboardEvent -> Electron accelerator ("Ctrl+Shift+K"), or null while
 * only modifiers are pressed
 */
function toAccelerator(event: ReactKeyboardEvent): string | null {
  if (modifierKeys.has(event.key)) {
    return null
  }

  const code = event.code
  let key: string | null

  if (/^Key[A-Z]$/.test(code)) {
    key = code.slice(3)
  } else if (/^Digit\d$/.test(code)) {
    key = code.slice(5)
  } else if (/^Numpad\d$/.test(code)) {
    key = `num${code.slice(6)}`
  } else if (/^F\d{1,2}$/.test(code)) {
    key = code
  } else {
    const named: Record<string, string> = {
      Space: 'Space',
      Tab: 'Tab',
      Enter: 'Enter',
      Backspace: 'Backspace',
      Delete: 'Delete',
      Insert: 'Insert',
      Home: 'Home',
      End: 'End',
      PageUp: 'PageUp',
      PageDown: 'PageDown',
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      Minus: '-',
      Equal: '=',
      Comma: ',',
      Period: '.',
      Slash: '/',
      Semicolon: ';',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']',
      Backslash: '\\',
      Backquote: '`',
      NumpadAdd: 'numadd',
      NumpadSubtract: 'numsub',
      NumpadMultiply: 'nummult',
      NumpadDivide: 'numdiv',
      NumpadDecimal: 'numdec',
    }

    key = named[code] ?? null
  }

  if (!key) {
    return null
  }

  const parts: Array<string> = []

  if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  if (event.metaKey) parts.push('Super')

  parts.push(key)

  return parts.join('+')
}

function needsModifier(accelerator: string) {
  const parts = accelerator.split('+')
  const key = parts[parts.length - 1] ?? ''

  return parts.length === 1 && !/^F\d{1,2}$/.test(key)
}

function prettyAccelerator(accelerator: string) {
  return accelerator
    .split('+')
    .map((part) => (part === 'Super' ? 'Win' : part))
    .join(' + ')
}

function KeyboardBindingsPage() {
  const { accountsArray } = useGetAccounts()
  const [state, setState] = useState<KeyboardBindingsState | null>(null)
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const [deleteArmed, setDeleteArmed] = useState<string | null>(null)

  useEffect(() => {
    window.electronAPI.keyboardBindingsGet().then(setState)

    // Refresh "Last run" as soon as a shortcut runs
    const listener = window.electronAPI.onKeyboardBindingFired(async () => {
      const next = await window.electronAPI.keyboardBindingsGet()

      setState((prev) =>
        prev ? { ...prev, lastFired: next.lastFired } : next,
      )
    })

    return () => {
      listener.removeListener()
      // Never leave the shortcuts paused when leaving the page
      window.electronAPI.keyboardBindingsPause(false)
    }
  }, [])

  useEffect(() => {
    if (!deleteArmed) return
    const timeout = setTimeout(() => setDeleteArmed(null), 4_000)
    return () => clearTimeout(timeout)
  }, [deleteArmed])

  const save = async (
    bindings: Array<KeyboardBinding>,
    settings: Partial<{ notify: boolean; sound: boolean }> = {},
  ) => {
    const notify = settings.notify ?? state?.notify ?? true
    const sound = settings.sound ?? state?.sound ?? true

    setState((prev) => (prev ? { ...prev, bindings, notify, sound } : prev))

    try {
      setState(
        await window.electronAPI.keyboardBindingsSave({
          notify,
          sound,
          bindings,
        }),
      )
    } catch {
      toast('Could not save the keyboard bindings')
    }
  }

  const update = (id: string, patch: Partial<KeyboardBinding>) => {
    if (!state) return

    save(
      state.bindings.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    )
  }

  const addBinding = () => {
    if (!state) return

    const binding: KeyboardBinding = {
      id: crypto.randomUUID(),
      accelerator: '',
      enabled: true,
      action: 'kick-claim',
      accountIds: accountsArray[0] ? [accountsArray[0].accountId] : [],
    }

    save([...state.bindings, binding])
    startRecording(binding.id)
  }

  const removeBinding = (id: string) => {
    if (!state) return

    if (deleteArmed !== id) {
      setDeleteArmed(id)
      return
    }

    setDeleteArmed(null)
    save(state.bindings.filter((item) => item.id !== id))
  }

  const startRecording = (id: string) => {
    setRecordingId(id)
    window.electronAPI.keyboardBindingsPause(true)
  }

  const stopRecording = () => {
    setRecordingId(null)
    window.electronAPI.keyboardBindingsPause(false)
  }

  const onRecordKey = (id: string) => (event: ReactKeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      stopRecording()
      return
    }

    const accelerator = toAccelerator(event)

    if (!accelerator) {
      return
    }

    if (needsModifier(accelerator)) {
      toast(
        'Use Ctrl, Alt, Shift or Win with that key (only F1-F24 work alone), or it would stop working in game',
      )
      return
    }

    setRecordingId(null)
    update(id, { accelerator })
  }

  if (!state) {
    return (
      <div className="flex justify-center pt-10">
        <UpdateIcon className="animate-spin size-5" />
      </div>
    )
  }

  return (
    <div className="flex flex-grow mb-10">
      <div className="flex justify-center w-full">
        <Card className="max-w-3xl w-full">
          <CardHeader className="border-b">
            <CardTitle className="flex gap-2 items-center text-lg">
              <Keyboard className="size-5" />
              Keyboard Binding
            </CardTitle>
            <CardDescription>
              Link a key combination to a launcher action. The shortcuts work
              everywhere, also while you are in game with Aerial in the
              background.
            </CardDescription>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm">
              <label className="flex gap-2 items-center">
                <Switch
                  checked={state.sound}
                  onCheckedChange={(sound) => save(state.bindings, { sound })}
                />
                Play a sound (heard in game)
              </label>
              <label className="flex gap-2 items-center">
                <Switch
                  checked={state.notify}
                  onCheckedChange={(notify) =>
                    save(state.bindings, { notify })
                  }
                />
                Windows notification
              </label>
            </div>
          </CardHeader>

          <CardContent className="pt-6 space-y-3">
            {state.bindings.length === 0 && (
              <p className="text-muted-foreground text-sm">
                No shortcuts yet. Add one, press the keys you want and choose
                what it does.
              </p>
            )}

            {state.bindings.map((binding) => (
              <BindingRow
                key={binding.id}
                binding={binding}
                accounts={accountsArray.map((account) => ({
                  value: account.accountId,
                  label: parseCustomDisplayName(account),
                  data: account,
                }))}
                error={state.errors[binding.id]}
                lastFired={
                  state.lastFired?.id === binding.id ? state.lastFired : null
                }
                isRecording={recordingId === binding.id}
                isDeleteArmed={deleteArmed === binding.id}
                onStartRecording={() => startRecording(binding.id)}
                onStopRecording={stopRecording}
                onRecordKey={onRecordKey(binding.id)}
                onUpdate={(patch) => update(binding.id, patch)}
                onRemove={() => removeBinding(binding.id)}
              />
            ))}

            <Button
              type="button"
              variant="secondary"
              className="gap-1.5"
              onClick={addBinding}
              disabled={accountsArray.length === 0}
            >
              <Plus className="size-4" />
              Add shortcut
            </Button>

            <p className="text-muted-foreground text-xs">
              While you record a combination the other shortcuts are paused.
              A combination used here stops doing anything else on the PC
              while Aerial is open.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function BindingRow({
  accounts,
  binding,
  error,
  isDeleteArmed,
  isRecording,
  lastFired,
  onRecordKey,
  onRemove,
  onStartRecording,
  onStopRecording,
  onUpdate,
}: {
  accounts: Array<{ value: string; label: string; data: AccountData }>
  binding: KeyboardBinding
  error?: string
  isDeleteArmed: boolean
  isRecording: boolean
  lastFired: KeyboardBindingsState['lastFired']
  onRecordKey: (event: ReactKeyboardEvent) => void
  onRemove: () => void
  onStartRecording: () => void
  onStopRecording: () => void
  onUpdate: (patch: Partial<KeyboardBinding>) => void
}) {
  const recorderRef = useRef<HTMLButtonElement>(null)
  const [statusDraft, setStatusDraft] = useState(binding.statusText ?? '')
  const [playerDraft, setPlayerDraft] = useState(binding.targetName ?? '')
  const [searching, setSearching] = useState(false)
  const action = actions.find((item) => item.value === binding.action)

  useEffect(() => {
    if (isRecording) {
      recorderRef.current?.focus()
    }
  }, [isRecording])

  const findPlayer = async () => {
    const account = accounts.find(
      (item) => item.value === binding.accountIds[0],
    )
    const query = playerDraft.trim()

    if (!query || !account) return

    setSearching(true)

    try {
      const result = await window.electronAPI.lookupFriendPlayer(
        account.data,
        query,
      )

      if (result.player) {
        const name = result.player.displayName ?? query

        setPlayerDraft(name)
        onUpdate({ targetId: result.player.accountId, targetName: name })
        toast(`Player found: ${name}`)
      } else {
        toast(result.error ?? 'Player not found')
      }
    } catch {
      toast('Could not search the player')
    } finally {
      setSearching(false)
    }
  }

  return (
    <div
      className={cn(
        'border p-3 rounded-lg space-y-2',
        !binding.enabled && 'opacity-60',
        error && 'border-red-500/50',
      )}
    >
      <div className="flex flex-wrap gap-2 items-center">
        <button
          ref={recorderRef}
          type="button"
          className={cn(
            'border font-mono h-9 min-w-40 px-3 rounded-md text-sm',
            isRecording
              ? 'animate-pulse border-primary text-primary'
              : binding.accelerator
                ? 'bg-muted/30'
                : 'text-muted-foreground',
          )}
          onClick={isRecording ? onStopRecording : onStartRecording}
          onKeyDown={isRecording ? onRecordKey : undefined}
          onBlur={isRecording ? onStopRecording : undefined}
          title="Click and press the keys (Esc to cancel)"
        >
          {isRecording
            ? 'Press the keys...'
            : binding.accelerator
              ? prettyAccelerator(binding.accelerator)
              : 'Set keys'}
        </button>

        <span className="flex-1" />

        <Switch
          checked={binding.enabled}
          onCheckedChange={(enabled) => onUpdate({ enabled })}
          title={binding.enabled ? 'On' : 'Off'}
        />
        <Button
          type="button"
          size="sm"
          variant={isDeleteArmed ? 'destructive' : 'ghost'}
          className={cn('h-9', !isDeleteArmed && 'px-2')}
          onClick={onRemove}
          title="Delete this shortcut"
          aria-label="Delete this shortcut"
        >
          {isDeleteArmed ? 'Confirm' : <Trash2 className="size-4" />}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <select
          className="bg-background border border-input flex-1 h-9 min-w-40 px-2 rounded-md text-sm"
          value={binding.action}
          onChange={(event) =>
            onUpdate({
              action: event.target.value as KeyboardBindingActionType,
            })
          }
        >
          {actions.map((item) => (
            <option
              key={item.value}
              value={item.value}
            >
              {item.label}
            </option>
          ))}
        </select>

        <AccountsPicker
          accounts={accounts}
          value={binding.accountIds}
          single={binding.action === 'launch'}
          onChange={(accountIds) => onUpdate({ accountIds })}
        />

      </div>

      {binding.action === 'invite' && (
        <form
          className="flex flex-wrap gap-2 items-center"
          onSubmit={(event) => {
            event.preventDefault()
            findPlayer()
          }}
        >
          <Input
            className="flex-1 h-9 min-w-40"
            value={playerDraft}
            onChange={(event) => setPlayerDraft(event.target.value)}
            placeholder="Player name or Epic ID"
          />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            className="h-9"
            disabled={searching || !playerDraft.trim()}
          >
            {searching ? <UpdateIcon className="animate-spin size-4" /> : 'Find'}
          </Button>
          {binding.targetId && (
            <span
              className="flex gap-1 items-center text-green-500 text-xs"
              title={binding.targetId}
            >
              <CheckIcon className="size-4" />
              {binding.targetName}
            </span>
          )}
        </form>
      )}

      {(binding.action === 'status' ||
        binding.action === 'status-toggle') && (
        <Input
          className="h-9"
          value={statusDraft}
          maxLength={256}
          onChange={(event) => setStatusDraft(event.target.value)}
          onBlur={() => {
            if (statusDraft !== (binding.statusText ?? '')) {
              onUpdate({ statusText: statusDraft })
            }
          }}
          placeholder="Status text, e.g. Carrying 160 - free taxi"
        />
      )}

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span className="text-muted-foreground">{action?.hint}</span>
        {error && <span className="text-red-400">{error}</span>}
        {lastFired && (
          <span className={lastFired.ok ? 'text-green-500' : 'text-red-400'}>
            Last run{' '}
            {new Date(lastFired.at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
            : {lastFired.message}
          </span>
        )}
      </div>
    </div>
  )
}

function AccountsPicker({
  accounts,
  onChange,
  single,
  value,
}: {
  accounts: Array<{ value: string; label: string }>
  onChange: (value: Array<string>) => void
  single: boolean
  value: Array<string>
}) {
  const chosen = accounts.filter((item) => value.includes(item.value))
  const label =
    chosen.length === 0
      ? '(choose accounts)'
      : chosen.length === accounts.length && accounts.length > 1
        ? `All accounts (${accounts.length})`
        : chosen.length > 2
          ? `${chosen[0].label} +${chosen.length - 1}`
          : chosen.map((item) => item.label).join(', ')

  const toggle = (accountId: string) => {
    if (single) {
      onChange([accountId])
      return
    }

    onChange(
      value.includes(accountId)
        ? value.filter((id) => id !== accountId)
        : [...value, accountId],
    )
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'bg-background border border-input flex flex-1 gap-1 h-9 items-center justify-between min-w-40 px-2 rounded-md text-left text-sm',
            chosen.length === 0 && 'text-muted-foreground',
          )}
          title="Accounts that run the action"
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="opacity-60 shrink-0 size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-80 overflow-y-auto p-1 w-64"
      >
        {!single && accounts.length > 1 && (
          <div className="flex gap-1 pb-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="flex-1 h-7 text-xs"
              onClick={() => onChange(accounts.map((item) => item.value))}
            >
              All
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="flex-1 h-7 text-xs"
              onClick={() => onChange([])}
            >
              None
            </Button>
          </div>
        )}
        {accounts.map((item) => (
          <label
            key={item.value}
            className="cursor-pointer flex gap-2 hover:bg-muted/50 items-center px-2 py-1.5 rounded text-sm"
          >
            <Checkbox
              checked={
                single
                  ? value[0] === item.value
                  : value.includes(item.value)
              }
              onCheckedChange={() => toggle(item.value)}
            />
            <span className="truncate">{item.label}</span>
          </label>
        ))}
      </PopoverContent>
    </Popover>
  )
}
