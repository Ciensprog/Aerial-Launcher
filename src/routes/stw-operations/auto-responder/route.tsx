import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import { Separator } from '../../../components/ui/separator'
import { Switch } from '../../../components/ui/switch'

export const Route = createFileRoute('/stw-operations/auto-responder')({
  component: AutoResponderPage,
})

function AutoResponderPage() {
  const [status, setStatus] = useState({
    running: false,
    config: {
      dev: false,
      noMods: false,
      dupeLobby: false,
      isolation: false,
      isolationGuid: '',
    },
    hasWorldInfo: false,
    interceptedRequests: 0,
    totalRequests: 0,
    caInstalled: false,
    error: null as string | null,
  })
  const [guidInput, setGuidInput] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.electronAPI.autoResponderGetStatus().then((s) => {
      setStatus(s)
      setGuidInput(s.config.isolationGuid || '')
    })
    return window.electronAPI.onAutoResponderStatus(setStatus)
  }, [])

  const handleToggleProxy = async (checked: boolean) => {
    setBusy(true)
    try {
      if (checked) {
        await window.electronAPI.autoResponderStart()
      } else {
        await window.electronAPI.autoResponderStop()
      }
    } finally {
      setBusy(false)
    }
  }

  const toggleOption = async (
    key: 'dev' | 'noMods' | 'dupeLobby' | 'isolation',
    value: boolean,
  ) => {
    await window.electronAPI.autoResponderUpdateConfig({ [key]: value })
  }

  const handleIsolate = async () => {
    setBusy(true)
    try {
      const result = await window.electronAPI.autoResponderIsolate(guidInput)
     if (!result.error) {
        toast.success('Mission has been isolated')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Auto Responder</span>
            <Switch
              checked={status.running}
              onCheckedChange={handleToggleProxy}
              disabled={busy}
            />
          </CardTitle>
      <CardDescription className="space-y-1">
        <span className="block">
        Dynamically modifies the live <code>world/info</code> response and serves it through the local TLS proxy.
        </span>
       <span className="block">
        Windows asks for administrator permission once per launcher session; after that the proxy can be turned on and off without asking again.
       </span>
       <span className="block font-medium text-amber-500">
        NOTE: Activate the Auto Responder BEFORE opening the game.
       </span>
      </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Modifiers */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="opt-dev">Dev</Label>
                <p className="text-xs text-muted-foreground">
                  Shows all theaters and missions, removing quest, event or level requirements.
                </p>
              </div>
              <Switch
                id="opt-dev"
                checked={status.config.dev}
                onCheckedChange={(v) => toggleOption('dev', v)}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="opt-nomods">No Mods</Label>
                <p className="text-xs text-muted-foreground">
                  Clears all <code>missionAlertGuid</code> values to remove mission modifiers.
                </p>
              </div>
              <Switch
                id="opt-nomods"
                checked={status.config.noMods}
                onCheckedChange={(v) => toggleOption('noMods', v)}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="opt-isolation">Isolation</Label>
                <p className="text-xs text-muted-foreground">
                  Isolates a single mission by its Mission GUID.
                </p>
              </div>
              <Switch
                id="opt-isolation"
                checked={status.config.isolation}
                onCheckedChange={(v) => toggleOption('isolation', v)}
              />
            </div>

            {status.config.isolation && (
              <div className="flex gap-2 pl-2 pt-1">
                <Input
                  value={guidInput}
                  onChange={(e) => setGuidInput(e.target.value)}
                  placeholder="Enter Mission GUID..."
                />
                <Button
                  onClick={handleIsolate}
                  variant="secondary"
                  disabled={busy || !guidInput.trim()}
                >
                  Isolate
                </Button>
              </div>
            )}

            <Separator />

            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="opt-dupe">Dupe Lobby</Label>
                <p className="text-xs text-muted-foreground">
                  Exclusive mode: disables all other options and keeps only Bugged Homebase Storm Shield.
                </p>
              </div>
              <Switch
                id="opt-dupe"
                checked={status.config.dupeLobby}
                onCheckedChange={(v) => toggleOption('dupeLobby', v)}
              />
            </div>
          </div>

          {status.error && (
            <p className="text-sm text-destructive">{status.error}</p>
          )}

          {/* Status Panel */}
          <div className="grid grid-cols-2 gap-3 text-sm border rounded-lg p-4 bg-muted/40">
            <div>
              <span className="text-muted-foreground">Proxy Status:</span>{' '}
              <strong
                className={
                  status.running ? 'text-green-500' : 'text-muted-foreground'
                }
              >
                {status.running ? 'ON' : 'OFF'}
              </strong>
            </div>
            <div>
              <span className="text-muted-foreground">Target Path:</span>{' '}
              <code>world/info</code>
            </div>
            <div>
              <span className="text-muted-foreground">Intercepted:</span>{' '}
              <strong>{status.interceptedRequests}</strong>
            </div>
            <div>
              <span className="text-muted-foreground">Total Requests:</span>{' '}
              <strong>{status.totalRequests}</strong>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}